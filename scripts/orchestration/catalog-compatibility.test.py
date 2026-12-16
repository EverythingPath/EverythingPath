"""Public, offline CLI regressions. Use no catalog checkout, private data or package store."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1]/'catalog-compatibility.py'

# Stand-ins for the private CLI and package scripts enforce the handoff order.
INPUTS = """
import json, os, subprocess, sys
from pathlib import Path
assert 'EP_CATALOG_TOKEN' not in os.environ
lock = Path('inputs.lock.json')
data = json.loads(lock.read_text())
step = sys.argv[1]
if step in ('inspect', 'pin-app'):
    app = sys.argv[sys.argv.index('--app') + 1]
    rev = sys.argv[sys.argv.index('--revision') + 1]
    tree = subprocess.check_output(['git', '-C', app, 'show', rev + ':export']).decode()
    candidate = dict(commit=rev, files=1, tree=tree)
    if step == 'inspect':
        print(json.dumps(dict(pinned=data['application'], candidate=candidate)))
    else:
        assert Path('receipt').read_text() == data['application']['commit']
        Path('receipt').write_text(rev)
        data['application'] = candidate
        lock.write_text(json.dumps(data))
elif step == 'install':
    assert not Path('receipt').exists()
    Path('receipt').write_text(data['application']['commit'])
elif step == 'check':
    assert Path('receipt').read_text() == data['application']['commit']
else:
    raise ValueError
"""
PNPM = """#!/usr/bin/env python3
import json, os, subprocess, sys
from pathlib import Path
args = sys.argv[1:]
assert 'EP_CATALOG_TOKEN' not in os.environ
if args[0] == 'install':
    assert {'--offline', '--frozen-lockfile', '--ignore-scripts'} <= set(args)
    Path('node_modules').mkdir()
elif 'catalog:status' in args:
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD']).decode().strip()
    engine = json.loads(Path('packages.lock.json').read_text())['engine']['commit']
    identity = 'sha256:'+'1'*64
    print(json.dumps(dict(app=dict(head=head, dirty=False), engine=dict(verified=True, commit=engine),
                     calculation=dict(measured=identity, current=identity),
                     issues=['Contract A has no compatible lock. Build the standalone pair for B.'])))
    sys.exit(1)
elif args[1] == 'typecheck':
    assert Path('node_modules').is_dir()
    if Path('mode').read_text() == 'noop':
        sys.exit(0)
    if Path('mode').read_text() == 'type-error':
        print('private-value error TS2554: private-value')
        sys.exit(2)
    Path('checked').touch()
    print(*[str(p.resolve()) for p in Path('tests').rglob('*.test.ts')], sep='\\n')
elif args[1] == 'test':
    assert Path('checked').exists()
    mode = Path('mode').read_text()
    status = 'pending' if mode == 'skip' else 'passed'
    suites = [dict(name=str(Path(p).resolve()), status='passed', assertionResults=[dict(status=status)])
              for p in args if p.endswith('.test.ts')]
    if mode == 'omit':
        suites.pop()
    if mode == 'mutate':
        Path('receipt').write_text('changed')
    Path(args[args.index('--outputFile')+1]).write_text(json.dumps(dict(success=True, testResults=suites)))
else:
    sys.exit(1)
"""


def git(repo, *args):
    return subprocess.check_output(['git', '-C', repo, *args], text=True).strip()


def commit(repo):
    git(repo, 'add', '.')
    git(repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        'commit', '-qm', 'fixture')
    return git(repo, 'rev-parse', 'HEAD')


class Compatibility(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        self.app, self.catalog, self.scratch = base/'app', base/'catalog', base/'tmp'
        self.scratch.mkdir()
        self.env = dict(PATH=str(base)+os.pathsep+os.environ['PATH'], HOME=str(base),
                        TMPDIR=str(self.scratch), EP_CATALOG_DIR=str(self.catalog),
                        EP_CATALOG_TOKEN='private-value')
        (base/'pnpm').write_text(PNPM)
        (base/'pnpm').chmod(0o700)
        for repo in (self.app, self.catalog):
            (repo/'scripts').mkdir(parents=True)
            git(repo, 'init', '-q', '--template=')
        shutil.copy(SCRIPT, self.app/'scripts')
        (self.app/'scripts/source-packages.py').touch()
        (self.app/'scripts/catalog-install').mkdir()
        (self.app/'scripts/catalog-install/status.ts').touch()
        engine = commit(self.app)
        (self.app/'packages.lock.json').write_text(json.dumps({'engine': {'commit': engine}}))
        (self.app/'export').write_text('a'*64)
        self.pinned = commit(self.app)
        (self.app/'export').write_text('b'*64)
        commit(self.app)
        (self.catalog/'scripts/inputs.py').write_text(INPUTS)
        (self.catalog/'inputs.lock.json').write_text(json.dumps({
            'application': dict(commit=self.pinned, tree='a'*64, files=1)}))
        (self.catalog/'mode').write_text('ok')
        tests = self.catalog/'tests/catalog'
        tests.mkdir(parents=True)
        for name in ('activation-contract', 'preview', 'released-feats-348.integration',
                     'released-spells-516.integration'):
            (tests/(name+'.test.ts')).touch()
        self.reader = commit(self.catalog)

    def invoke(self, *args, failure=None):
        def state(root):
            return (git(root, 'show-ref'), git(root, 'worktree', 'list', '--porcelain'),
                    {p.relative_to(root): p.read_bytes() for p in root.rglob('*')
                     if p.is_file() and ('.git' not in p.parts or p.name == 'index')})

        before = [state(repo) for repo in (self.app, self.catalog)]
        result = subprocess.run([sys.executable, '-I', '-B', self.app/'scripts'/SCRIPT.name, *args],
                                env=self.env, text=True, capture_output=True)
        self.assertEqual(list(self.scratch.iterdir()), [])
        self.assertEqual(before, [state(repo) for repo in (self.app, self.catalog)])
        self.assertNotIn('private-value', result.stdout+result.stderr)
        self.assertEqual(result.returncode, int(bool(failure)), result.stdout+result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report.get('stage'), failure)
        return report

    def test_commits_only_and_deterministic_results(self):
        (self.app/'export').write_text('a'*64)
        git(self.app, 'add', 'export')
        (self.catalog/'scripts/inputs.py').write_text('raise SystemExit(2)')
        (self.catalog/'receipt').write_text('active')
        report = self.invoke()
        self.assertEqual(report, self.invoke('--catalog', self.catalog))
        self.assertTrue(report['app']['dirty'] and report['catalog']['dirty'])
        self.assertEqual(report['result'], 'compatible')
        self.assertEqual(report['readiness'], ['standalone lock'])
        self.assertEqual(report['candidate']['tree'], 'b'*64)
        self.assertEqual(report['tests'], 4)

    def test_equal_export_and_forced_baseline(self):
        (self.app/'export').write_text('a'*64)
        (self.app/'notes').touch()
        commit(self.app)
        self.assertEqual(self.invoke()['result'], 'unchanged')
        self.assertEqual(self.invoke('--force')['result'], 'compatible')
        self.invoke('--revision', 'f'*40, failure='checkout')
        (self.app/'packages.lock.json').write_text(json.dumps({'engine': {'commit': 'f'*40}}))
        commit(self.app)
        self.invoke(failure='inspect')

    def test_validation_must_finish(self):
        for mode, stage in [('type-error', 'typecheck'), ('noop', 'typecheck'), ('skip', 'tests'),
                            ('omit', 'tests'), ('mutate', 'verify')]:
            with self.subTest(mode=mode):
                (self.catalog/'mode').write_text(mode)
                commit(self.catalog)
                report = self.invoke(failure=stage)
                if mode == 'type-error':
                    self.assertEqual(report['diagnostics'], ['TS2554'])
        self.assertEqual(self.invoke('--catalog-revision', self.reader)['result'], 'compatible')

    def test_escape_rejected_before_install(self):
        (self.catalog/'receipt').symlink_to(self.app/'export')
        commit(self.catalog)
        self.invoke(failure='snapshot')


if __name__ == '__main__':
    unittest.main()
