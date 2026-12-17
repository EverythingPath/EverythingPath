"""Check the committed application export against trusted, local catalog readers."""
import argparse
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SHA = r'[0-9a-f]{40}'
INPUTS = [sys.executable, '-I', '-B', 'scripts/inputs.py']
REQUIRED = {
    'tests/catalog/activation-contract.test.ts',
    'tests/catalog/preview.test.ts',
    'tests/catalog/released-feats-348.integration.test.ts',
    'tests/catalog/released-spells-516.integration.test.ts',
}
cancelled = False


def cancel(signum, frame):
    # Don't raise between spawning and recording a child, or during directory removal.
    global cancelled
    cancelled = True


def run(root, *args, codes=(0,)):
    if cancelled:
        raise KeyboardInterrupt
    with subprocess.Popen(args, cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, text=True, errors='replace',
                          start_new_session=os.name == 'posix') as child:
        while not cancelled:
            try:
                stdout, stderr = child.communicate(timeout=0.25)
                break
            except subprocess.TimeoutExpired:
                continue
        if cancelled:
            # A pnpm launcher may exit ahead of workers that still write to the snapshot.
            if os.name == 'posix':
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            else:
                child.kill()
            raise KeyboardInterrupt
        result = subprocess.CompletedProcess(args, child.returncode, stdout, stderr)
    if result.returncode not in codes:
        raise subprocess.CalledProcessError(result.returncode, args, result.stdout, result.stderr)
    return result


def git(root, *args):
    return run(root, 'git', *args).stdout.strip()


def revision(root, value):
    if git(root, 'rev-parse', '--show-toplevel') != str(root):
        raise ValueError
    head = git(root, 'rev-parse', '--verify', 'HEAD')
    commit = head if value == 'HEAD' else value
    if not re.fullmatch(SHA, commit) or git(root, 'cat-file', '-t', commit) != 'commit':
        raise ValueError
    dirty = bool(git(root, '-c', 'core.fsmonitor=false', 'status', '--porcelain', '--untracked-files=normal'))
    return {'head': head, 'dirty': dirty, 'commit': commit}


def borrow_objects(source, dest):
    # A private index, refs and config. Borrow only objects, never register a worktree.
    objects = git(source, 'rev-parse', '--path-format=absolute', '--git-path', 'objects')
    if '\n' in objects:
        raise ValueError
    git(dest.parent, 'init', '-q', '--template=', str(dest))
    (dest/'.git/objects/info/alternates').write_text(objects + '\n')


def snapshot(dest, commit):
    git(dest, 'checkout', '-q', '--detach', commit)
    for entry in git(dest, 'ls-files', '-s', '-z').split('\0'):
        if not entry or entry.startswith(('100644 ', '100755 ')):
            continue
        name = entry.split('\t', 1)[1]
        link = dest/name
        # The catalog links fixture examples into its immutable source store.
        if not link.is_symlink() or link.readlink().is_absolute():
            raise ValueError
        if name == '.claude/skills' and link.readlink() == Path('../.agents/skills'):
            continue
        if (not name.startswith('tests/fixtures/') or name.startswith('tests/fixtures/pinned/')
                or not link.resolve().is_relative_to(dest/'tests/fixtures/pinned')):
            raise ValueError


def inspect(app, catalog, commit):
    data = json.loads(run(catalog, *INPUTS, 'inspect', '--app', app, '--revision', commit).stdout)
    for entry in (data['pinned'], data['candidate']):
        if (set(entry) != {'commit', 'tree', 'files'} or not re.fullmatch(SHA, entry['commit'])
                or not re.fullmatch('[a-f0-9]{64}', entry['tree'])
                or type(entry['files']) is not int or entry['files'] < 1):
            raise ValueError
    if data['candidate']['commit'] != commit or data['pinned'] != lock(catalog)['application']:
        raise ValueError
    return data


def lock(catalog):
    return json.loads((catalog/'inputs.lock.json').read_text())


def app_status(app, catalog, report):
    run(app, sys.executable, '-I', '-B', 'scripts/source-packages.py')
    # The catalog's frozen install also supplies tsx and Zod to the app status CLI.
    (app/'node_modules').symlink_to(catalog/'node_modules', target_is_directory=True)
    if not report['changed'] and not (app/'scripts/catalog-install/status.ts').exists():
        # Older pinned baselines predate the release readiness command.
        run(app, sys.executable, '-I', '-B', 'scripts/source-packages.py', '--check')
        report['readiness'] = ['status unavailable on this revision']
        return
    result = run(app, 'pnpm', '-s', 'catalog:status', '--contract', codes=(0, 1))
    status = json.loads(result.stdout)
    if (status['app'] != {'head': report['app']['commit'], 'dirty': False}
            or status['engine']['verified'] is not True
            or status['engine']['commit'] != report['engine']
            or not re.fullmatch('sha256:[0-9a-f]{64}', status['calculation']['measured'])):
        raise ValueError
    # These are release decisions. Every other status failure blocks the check.
    readiness = {
        'Contract A has no compatible lock. Build the standalone pair for B.': 'standalone lock',
        'Review the measured calculation and dependency list before rotation.': 'calculation drift',
        'The candidate drops the recorded production identity. Rebuild from a compatible base.':
            'production window',
    }
    if not isinstance(status['issues'], list) or result.returncode != int(bool(status['issues'])):
        raise ValueError
    report['readiness'] = [readiness[issue] for issue in status['issues']]
    if ('calculation drift' in report['readiness']) != (
            status['calculation']['current'] != status['calculation']['measured']):
        raise ValueError


def check_tests(catalog, report):
    tests = REQUIRED | set(git(catalog, 'ls-files', 'tests/catalog/*.integration.test.ts').splitlines())
    if any(not (catalog/name).is_file() or (catalog/name).is_symlink() for name in tests):
        raise ValueError
    output = catalog.parent/'results.json'
    result = run(catalog, 'pnpm', '-s', 'test', *sorted(tests), '--reporter=json',
                 '--outputFile', output, codes=(0, 1))
    data = json.loads(output.read_text())
    suites = data['testResults']
    if len(suites) != len(tests) or {catalog/s['name'] for s in suites} != {catalog/p for p in tests}:
        raise ValueError
    if result.returncode or data['success'] is not True or any(
        s['status'] != 'passed' or not s['assertionResults']
        or any(test['status'] != 'passed' for test in s['assertionResults']) for s in suites
    ):
        raise ValueError
    report['testFiles'] = len(tests)
    report['tests'] = sum(len(s['assertionResults']) for s in suites)


def check(tmp, source, report, app_revision, catalog_revision, force):
    app, catalog = tmp/'app', tmp/'catalog'
    report['app'] = revision(ROOT, app_revision)
    report['catalog'] = revision(source, catalog_revision)
    commit = report['app']['commit']
    report['stage'] = 'snapshot'
    borrow_objects(source, catalog)
    snapshot(catalog, report['catalog']['commit'])
    borrow_objects(ROOT, app)
    report['stage'] = 'inspect'
    engine = json.loads(git(app, 'show', commit + ':packages.lock.json'))['engine']['commit']
    if not re.fullmatch(SHA, engine) or git(app, 'cat-file', '-t', engine) != 'commit':
        raise ValueError
    report['engine'] = engine
    exports = inspect(app, catalog, commit)
    report['pinned'] = exports['pinned']
    report['candidate'] = exports['candidate']
    report['changed'] = exports['pinned']['tree'] != exports['candidate']['tree']
    if not report['changed'] and not force:
        return 'unchanged'

    report['stage'] = 'snapshot'
    snapshot(app, commit)
    report['stage'] = 'inputs'
    expected = {**lock(catalog), 'application': exports['candidate']}
    run(catalog, *INPUTS, 'install', '--app', app)
    run(catalog, *INPUTS, 'pin-app', '--app', app, '--revision', commit)
    if lock(catalog) != expected:
        raise ValueError
    report['stage'] = 'dependencies'
    run(catalog, 'pnpm', 'install', '--frozen-lockfile', '--offline', '--ignore-scripts',
        '--ignore-workspace', '--package-import-method=copy')
    report['stage'] = 'status'
    app_status(app, catalog, report)
    report['stage'] = 'typecheck'
    files = run(catalog, 'pnpm', '-s', 'typecheck', '--listFiles').stdout.splitlines()
    if not {catalog/name for name in REQUIRED}.issubset({catalog/path for path in files}):
        raise ValueError
    report['stage'] = 'tests'
    check_tests(catalog, report)
    report['stage'] = 'verify'
    run(catalog, *INPUTS, 'check')
    if lock(catalog) != expected:
        raise ValueError
    return 'compatible'


def isolate(tmp, source):
    home = Path.home()
    path = os.pathsep.join(p for p in os.get_exec_path() if Path(p).is_absolute()
                           and not any(Path(p).resolve().is_relative_to(repo) for repo in (ROOT, source)))
    cache = Path(os.getenv('XDG_CACHE_HOME') or home/'.cache')
    data = Path(os.getenv('XDG_DATA_HOME') or home/'.local/share')
    env = {k: os.environ[k] for k in ('VITEST_MAX_WORKERS', 'npm_config_store_dir') if k in os.environ}
    env.setdefault('VITEST_MAX_WORKERS', '2')
    env.update(PATH=path, HOME=str(tmp), TMPDIR=str(tmp), CI='true', GIT_OPTIONAL_LOCKS='0',
               GIT_NO_REPLACE_OBJECTS='1', GIT_NO_LAZY_FETCH='1', GIT_ALLOW_PROTOCOL='',
               GIT_CONFIG_NOSYSTEM='1', COREPACK_ENABLE_NETWORK='0', npm_config_offline='true',
               PNPM_HOME=os.getenv('PNPM_HOME', str(data/'pnpm')),
               COREPACK_HOME=os.getenv('COREPACK_HOME', str(cache/'node/corepack')),
               EP_SOURCE_CACHE=str(Path(os.getenv('EP_SOURCE_CACHE') or home/'.cache/everythingpath/sources').resolve()))
    os.environ.clear()
    os.environ.update(env)


HINTS = {
    'checkout': 'Use trusted checkout roots, full local commit IDs and a separate TMPDIR.',
    'snapshot': 'Check Git objects and unsafe links in the committed trees.',
    'inspect': 'Check private inspect support, the pinned export and both app and engine histories.',
    'inputs': 'Verify the locked source bundle in EP_SOURCE_CACHE and the isolated input setup.',
    'dependencies': 'Prepare the matching Corepack and pnpm store for a frozen offline install.',
    'status': 'Check the candidate engine and catalog:status --contract in isolation.',
    'typecheck': 'Reproduce private pnpm -s typecheck with this export in a disposable checkout.',
    'tests': 'Check private contract and integration tests for failures, missing files or skipped cases.',
    'verify': 'Recheck the isolated input lock and inputs after validation.',
    'cleanup': 'Check permissions on the private temporary directory.',
}


def validate(catalog, scratch, app_revision, catalog_revision, force):
    report = {'stage': 'checkout', 'qualification': 'not checked'}
    evidence = None
    try:
        source = Path(catalog).resolve(strict=True)
        scratch = Path(scratch).resolve(strict=True)
        if any(scratch.is_relative_to(repo) for repo in (source, ROOT)):
            raise ValueError
        with tempfile.TemporaryDirectory(dir=scratch, prefix='catalog-compatibility-') as name:
            tmp = Path(name)
            isolate(tmp, source)
            result = check(tmp, source, report, app_revision, catalog_revision, force)
            report['stage'] = 'cleanup'
        if cancelled:
            raise KeyboardInterrupt
        del report['stage']
        report['result'] = result
    except (Exception, KeyboardInterrupt) as error:
        # Child output can contain private paths, URLs, source text and fixture contents.
        report.update(result='failed', hint=HINTS[report['stage']])
        if report['stage'] == 'typecheck' and isinstance(error, subprocess.CalledProcessError):
            report['diagnostics'] = sorted(set(re.findall(r'error (TS\d+):', error.output + error.stderr)))
            if report['diagnostics'] and error.returncode in (1, 2):
                # Compare complete compiler output privately, including locations and continuations.
                evidence = (error.returncode, error.output.replace(name, '<tmp>'),
                            error.stderr.replace(name, '<tmp>'))
    return report, evidence


def compare(catalog, scratch, commit, candidate, evidence):
    baseline, other = validate(catalog, scratch, commit, candidate['catalog']['commit'], force=True)
    comparison = {key: baseline[key] for key in ('result', 'stage', 'diagnostics') if key in baseline}
    comparison.update(commit=commit, assessment='inconclusive')
    if 'candidate' in baseline:
        comparison['sameExport'] = baseline['candidate']['tree'] == candidate['candidate']['tree']
    if baseline['result'] == 'compatible':
        comparison['assessment'] = 'base-compatible'
    elif comparison.get('sameExport') and other == evidence:
        comparison['assessment'] = 'preexisting'
    return comparison


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--catalog', default=os.getenv('EP_CATALOG_DIR'),
                        help='trusted private checkout root (default EP_CATALOG_DIR)')
    parser.add_argument('--revision', default='HEAD', help='full app commit SHA (default HEAD)')
    parser.add_argument('--catalog-revision', default='HEAD', help='full catalog commit SHA (default HEAD)')
    parser.add_argument('--force', action='store_true', help='validate even if both exports match')
    parser.add_argument('--compare-base', help='on compiler diagnostics, also validate this full app commit SHA')
    args = parser.parse_args()
    if not args.catalog:
        parser.error('Supply --catalog or EP_CATALOG_DIR for a trusted private checkout.')
    if args.compare_base is not None and not re.fullmatch(SHA, args.compare_base):
        parser.error('--compare-base requires a full lowercase app commit SHA.')
    if any(os.getenv(k) for k in ('GITHUB_ACTIONS', 'GITLAB_CI', 'NETLIFY', 'VERCEL', 'CI_PULL_REQUEST')):
        parser.error('Run only on trusted local revisions outside hosted CI.')
    scratch = os.getenv('TMPDIR') or '/tmp'
    report, evidence = validate(args.catalog, scratch, args.revision, args.catalog_revision, args.force)
    if args.compare_base and evidence and not cancelled:
        report['comparison'] = compare(args.catalog, scratch, args.compare_base, report, evidence)
    print(json.dumps(report, sort_keys=True))
    return int(report['result'] == 'failed')


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, cancel)
    signal.signal(signal.SIGINT, cancel)
    sys.exit(main())
