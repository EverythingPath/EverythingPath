"""Run affected Vitest files locally. Never used as evidence for a gate."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
GRAPH = ('src', 'convex', 'scripts', 'tests', 'e2e')
# Browser wrapper configuration and archived cutover evidence are outside
# Vitest's e2e/support tests. Recognize names only, never read private data.
BROWSER_ONLY = re.compile(
    r'e2e/\.private/(?:resources(?:-1-cohort)?\.json|test-secrets\.env|'
    r'(?:dev-cutover|legacy-retirement|prod-cutover|prod-gap-check)-\d{4}-\d{2}-\d{2}/'
    r'.+\.(?:env|html|json|jsonl|log|md|py|pyc|ts\.private|zip))')
TEST = re.compile(r'(?:src/.*\.test\.tsx?|(?:convex|tests|e2e/support)/.*\.test\.ts)', re.S)
SELECT = ['pnpm', '-s', 'test:affected', '--base']
TEST_COMMAND = ['pnpm', '-s', 'test', '--reporter=default',
                '--reporter=./tests/duration-budget-reporter.ts', '--reporter=json']


def say(message):
    print(f'verify:local: {message}', flush=True)


def app_environment():
    env = os.environ.copy()
    env.pop('EP_CATALOG_DIR', None)
    # Keep agent session handles out of both the tests and their cache key.
    for name in ('CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_MESSAGING_SOCKET',
                 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_TASK_LIST_ID', 'CLAUDE_PID'):
        env.pop(name, None)
    if env.get('npm_lifecycle_event') == 'verify:local':
        # pnpm includes wrapper arguments like --force and --require-catalog
        # here. Child scripts get their own command. We key on that below.
        env.pop('npm_lifecycle_script', None)
    return env


def git(*args):
    return subprocess.check_output(['git', *args]).decode()


def paths(*args):
    return set(git(*args).split('\0')) - {''}


def digest(value):
    return sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def file_hash(path):
    with open(path, 'rb') as source:
        h = sha256()
        for block in iter(lambda: source.read(1024 * 1024), b''):
            h.update(block)
        return h.hexdigest()


def snapshot(base):
    # Include actual bytes, even in a dirty checkout or with Git index flags.
    head = git('rev-parse', 'HEAD', 'HEAD^{tree}').splitlines()
    files = paths('ls-files', '-z', '--cached', '--others', '--exclude-standard')
    ignored = paths('ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', *GRAPH)
    packages = json.loads(Path('packages.lock.json').read_bytes())
    extra = {name for name in ignored if not BROWSER_ONLY.fullmatch(name) or Path(name).is_symlink()}
    # postinstall restores engine. Only shared hosts install tools (--host).
    content = {}
    for package in ('engine', 'tools'):
        for name, expected in packages[package]['files'].items():
            path = ROOT/name
            if package == 'tools' and not path.exists() and not path.is_symlink():
                continue
            if (path.resolve() != path or not path.is_relative_to(ROOT) or
                    not path.is_file() or file_hash(path) != expected):
                flag = ' --host' if package == 'tools' else ''
                raise SystemExit(f'verify:local: missing or modified {package} sources. Check pnpm packages:check{flag}.')
            extra.discard(name)
            content[name] = (path.stat().st_mode & 0o111, expected)
    # A skip-worktree or assume-unchanged entry can hide a changed import.
    extra.update(line[2:] for line in paths('ls-files', '-v', '-z') if not line.startswith('H '))
    files.update(str(p) for p in Path('.').glob('.env*') if p.is_file())
    for name in sorted(files):
        path = Path(name)
        if path.is_symlink():
            content[name] = ('link', os.readlink(path))
            if not path.resolve().is_relative_to(ROOT):
                extra.add(name)
        elif path.is_file():
            content[name] = (path.stat().st_mode & 0o111, file_hash(name))
    changed = (paths('diff', '--name-only', '--no-renames', '-z', base + '...HEAD', '--') |
               paths('diff', '--name-only', '--no-renames', '-z', 'HEAD', '--') |
               paths('ls-files', '-z', '--others', '--exclude-standard'))
    clean = not git('status', '--porcelain=v1', '-z', '--untracked-files=all')
    tests = sorted(name for name in content if TEST.fullmatch(name))
    return digest([head, content, sorted(changed), sorted(extra)]), clean and not extra, changed, extra, tests


def fallback(changed, extra):
    if extra:
        return 'ignored inputs outside the import graph'
    if changed.intersection({'packages.lock.json', 'pnpm-lock.yaml', 'package.json', 'catalog.lock.json'}):
        return 'package, engine or catalog inputs changed'
    # The selector reads newline-delimited Git output, which quotes some names.
    if any(re.search(r'[^ -~]|["\\]', name) for name in changed):
        return 'paths requiring Git quoting'
    if any(name.split('/')[0] not in GRAPH and re.search(r'\.[cm]?[jt]sx?$', name)
           for name in changed):
        return 'code outside the import graph'
    return None


def select(base, full, changed, extra, tests):
    if full:
        say('full suite requested')
        return 'full', []
    result = subprocess.run([*SELECT, base], stdout=subprocess.PIPE, env=app_environment())
    if result.returncode not in (0, 3):
        raise subprocess.CalledProcessError(result.returncode, result.args)
    reason = 'incomplete selection' if result.returncode == 3 else fallback(changed, extra)
    if reason:
        say(f'{reason}, falling back to the full suite')
        return 'fallback', []
    selected = result.stdout.decode().splitlines()
    if not set(selected).issubset(tests) or len(set(selected)) != len(selected):
        raise SystemExit('verify:local: invalid or missing test path from test:affected')
    if not selected and any(re.search(r'\.[cm]?[jt]sx?$', name) for name in changed):
        say('no coverage for changed code, falling back to the full suite')
        return 'fallback', []
    say(f'selected {len(selected)} affected test files')
    return 'affected', sorted(selected)


def run_tests(filters, expected):
    # Keep both configured reporters. Vitest's success alone doesn't prove
    # every filter matched a file, or that a matching file ran any tests.
    with tempfile.TemporaryDirectory(prefix='verify-local-') as tmp:
        report = Path(tmp)/'vitest.json'
        subprocess.run([*TEST_COMMAND, f'--outputFile.json={report}', *filters],
                       check=True, env=app_environment())
        data = json.loads(report.read_bytes())
        passed = {os.path.relpath(row['name']) for row in data['testResults']
                  if any(test['status'] == 'passed' for test in row['assertionResults'])}
        if data['success'] is not True or not passed or not set(expected).issubset(passed):
            raise SystemExit('verify:local: Vitest did not pass tests in every expected file')
        say(f'Vitest passed in {len(passed)} test file(s)')


def compatibility(required):
    catalog = os.environ.get('EP_CATALOG_DIR')
    if not catalog or os.environ.get('GITHUB_ACTIONS'):
        reason = 'GitHub Actions' if os.environ.get('GITHUB_ACTIONS') else 'EP_CATALOG_DIR is unset'
        say(f'private catalog compatibility skipped ({reason})')
        if required:
            raise SystemExit('verify:local: private catalog compatibility required')
        return
    say('checking private catalog compatibility against committed app HEAD')
    subprocess.run(['pnpm', '-s', 'catalog:compatibility', '--catalog', catalog], check=True)


def dependencies(*, check_only=False):
    # Hash installed code as well as the lock. pnpm shims embed the checkout
    # path. Its install timestamps and Vite's output caches aren't inputs.
    modules = ROOT/'node_modules'
    if (modules.is_symlink() or not (modules/'.pnpm/lock.yaml').is_file() or
            file_hash('pnpm-lock.yaml') != file_hash(modules/'.pnpm/lock.yaml')):
        return None, None
    records = {}
    stamps = {}
    for folder, dirs, names in os.walk('node_modules', onerror=raise_error):
        if folder == 'node_modules':
            dirs[:] = [d for d in dirs if d not in ('.vite', '.vite-temp', '.cache')]
            names = [n for n in names if n not in ('.modules.yaml', '.pnpm-workspace-state-v1.json')]
        for name in dirs + names:
            path = os.path.join(folder, name)
            info = os.lstat(path)
            # Only compare these within this invocation. Even restoring mtime
            # after an edit changes ctime. Between worktrees compare bytes.
            stamps[path] = (info.st_dev, info.st_ino, info.st_ctime_ns, info.st_size)
            if check_only:
                continue
            if stat.S_ISLNK(info.st_mode):
                target = os.readlink(path)
                resolved = Path(os.path.abspath(os.path.join(folder, target)))
                if os.path.isabs(target) or not resolved.is_relative_to(modules):
                    return None, None
                records[path] = ('link', target)
            elif stat.S_ISREG(info.st_mode):
                if folder.endswith('/.bin'):
                    value = sha256(Path(path).read_bytes().replace(bytes(ROOT), b'<root>')).hexdigest()
                else:
                    value = file_hash(path)
                records[path] = (info.st_mode & 0o111, value)
            elif not stat.S_ISDIR(info.st_mode):
                return None, None
    return digest(records), digest(stamps)


def raise_error(error):
    raise error


def runtime():
    # Invocation identifiers, scratch paths and pnpm's absolute checkout
    # paths vary between agents. Keep CI, worker counts, locale, TZ, Node
    # flags and unknown environment inputs in the fingerprint.
    transient = {'_', 'SHLVL', 'OLDPWD', 'TMPDIR', 'TMP', 'TEMP', 'BOUNDED_RESERVATION',
                 'INVOCATION_ID', 'CODEX_SESSION_ID', 'CODEX_THREAD_ID', 'CODEX_TOOL_CALL_ID',
                 'T3CODE_THREAD_ID'}
    env = {k: v.replace(str(ROOT), '<root>') for k, v in app_environment().items() if k not in transient}
    binaries = {name: file_hash(shutil.which(name)) for name in ('node', 'pnpm', 'git', 'python3')}
    return digest([env, binaries, sys.version, os.uname(), os.path.dirname(tempfile.gettempdir())])


def cache_slot(key):
    # Direct-mapped slots bound storage even across many branches. Never
    # follow a symlink, trust another user or put evidence in the checkout.
    home = Path(os.environ.get('XDG_CACHE_HOME') or Path.home()/'.cache')
    directory = home/'everythingpath-verify-local'
    common = Path(git('rev-parse', '--git-common-dir').strip()).resolve()
    if (not directory.is_absolute() or directory.resolve() != directory or
            directory.is_relative_to(ROOT) or directory.is_relative_to(common)):
        return None
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    for path in [home, directory]:
        info = path.lstat()
        if (not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or
                info.st_mode & (0o022 if path == home else 0o077)):
            return None
    return directory/key[:2]


def cached(slot, key):
    try:
        info = slot.lstat()
    except FileNotFoundError:
        return False
    return (stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and
            info.st_nlink == 1 and not info.st_mode & 0o077 and info.st_size == len(key) and
            slot.read_bytes() == key.encode())


def record_pass(slot, key):
    # Exclusive creation and exact reads make partial writes cache misses.
    try:
        fd = os.open(slot, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return
    with os.fdopen(fd, 'w') as stream:
        stream.write(key)


def verify(args):
    base = git('rev-parse', '--verify', '--end-of-options', args.base + '^{commit}').strip()
    initial = snapshot(base)
    source, clean, changed, extra, tests = initial
    deps, stamps = dependencies() if clean else (None, None)
    environment = runtime() if deps else None
    mode, filters = select(base, args.full, changed, extra, tests)
    expected = filters if mode == 'affected' else tests
    if initial != snapshot(base):
        raise SystemExit('verify:local: inputs changed during selection, run again')
    if mode == 'affected' and not filters:
        say('no affected test files, Vitest skipped')
        return
    key = digest([source, SELECT, base, mode, TEST_COMMAND, expected, deps, environment])
    slot = cache_slot(key) if deps else None
    if not slot:
        say('reuse disabled for dirty checkout, unverified dependencies or unsafe cache')
    elif not args.force and cached(slot, key):
        if stamps != dependencies(check_only=True)[1] or environment != runtime():
            raise SystemExit('verify:local: inputs changed during selection, run again')
        say(f'reused successful {mode} Vitest run ({len(expected)} files)')
        return
    else:
        say('forced fresh Vitest run' if args.force else 'no matching success, running Vitest')
        # A forced failure (including an interruption) invalidates an old pass.
        slot.unlink(missing_ok=True)
    run_tests(filters, expected)
    if (initial != snapshot(base) or
            slot and (stamps != dependencies(check_only=True)[1] or environment != runtime())):
        raise SystemExit('verify:local: inputs changed during Vitest, run again')
    if slot:
        record_pass(slot, key)


if __name__ == '__main__':
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--base', required=True, help='comparison Git ref')
    parser.add_argument('--full', action='store_true', help='select the entire Vitest suite')
    parser.add_argument('--force', '--no-reuse', action='store_true', help='rerun even a matching pass')
    parser.add_argument('--require-catalog', action='store_true', help='fail if compatibility is skipped')
    args = parser.parse_args()
    try:
        verify(args)
        compatibility(args.require_catalog)
    except subprocess.CalledProcessError as error:
        command = error.cmd[2] if error.cmd[0] == 'pnpm' else error.cmd[1]
        say(f'{command} failed ({error.returncode})')
        sys.exit(error.returncode if error.returncode > 0 else 128 - error.returncode)
    except (OSError, ValueError, KeyError) as error:
        sys.exit(f'verify:local: {error}')
