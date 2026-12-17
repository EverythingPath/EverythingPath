"""Exercise the local verifier with real Git trees and instrumented pnpm commands."""
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1]/'verify-local.py'
FIRST = 'src/a path; echo unsafe.test.ts'
SECOND = 'tests/second.test.ts'
ENGINE = 'src/lib/installed.ts'
TOOL = 'scripts/orchestration/admission.sh'
PNPM = """#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
control = Path(os.environ['CONTROL'])
options = json.loads(control.read_text())
with control.with_suffix('.calls').open('a') as log:
    print(json.dumps(sys.argv[1:]), file=log)
_, silent, command, *args = sys.argv
assert silent == '-s'
if command == 'test:affected':
    for path in options['selected']:
        print(path)
    if options.get('change_selection'):
        Path('tests/second.test.ts').write_text('changed')
    sys.exit(options.get('status', 0))
if command == 'catalog:compatibility':
    sys.exit(options.get('catalog', 0))
assert command == 'test'
assert 'CLAUDE_CODE_MESSAGING_TOKEN' not in os.environ
if options.get('change_test'):
    Path(options['change_test']).write_text('changed')
report = next(a.split('=', 1)[1] for a in args if a.startswith('--outputFile.json='))
rows = [dict(name=str(Path(p).resolve()), assertionResults=[dict(status='passed')])
        for p in options['passed']]
Path(report).write_text(json.dumps(dict(success=True, testResults=rows)))
sys.exit(options.get('failure', 0))
"""


class LocalVerification(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.app = self.root/'app'
        self.app.mkdir()
        self.cache = self.root/'cache'
        self.control = self.root/'control'
        self.log = self.root/'control.calls'
        self.catalog = str(self.root/'private catalog; whoami')
        self.env = dict(os.environ, PATH=f"{self.root}:{os.environ['PATH']}",
                        CONTROL=str(self.control), XDG_CACHE_HOME=str(self.cache),
                        EP_CATALOG_DIR=self.catalog, PRIVATE_TOKEN='credential-marker')
        self.env.pop('GITHUB_ACTIONS', None)
        pnpm = self.root/'pnpm'
        pnpm.write_text(PNPM)
        pnpm.chmod(0o700)
        self.git('init', '-q')
        self.write('scripts/verify-local.py', SCRIPT.read_text())
        self.write('.git/info/exclude', f'/node_modules\n/{ENGINE}\n/{TOOL}\n.env.local\n/src/ignored.ts\n/e2e/.private/\n')
        self.write('packages.lock.json', json.dumps({
            'engine': {'files': {ENGINE: sha256(b'engine').hexdigest()}},
            'tools': {'files': {TOOL: sha256(b'tool').hexdigest()}},
        }))
        self.write('pnpm-lock.yaml', 'locked')
        self.install()
        self.write(FIRST, 'first')
        self.write(SECOND, 'second')
        self.commit()
        self.base = self.git('rev-parse', 'HEAD')
        self.options = dict(selected=[FIRST], passed=[FIRST])

    def git(self, *args):
        return subprocess.check_output(['git', *args], cwd=self.app, text=True).strip()

    def commit(self):
        self.git('add', '.')
        self.git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                 'commit', '-qm', 'fixture')

    def write(self, name, text):
        path = self.app/name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def install(self):
        self.write(ENGINE, 'engine')
        self.write('node_modules/.pnpm/lock.yaml', 'locked')
        self.write('node_modules/vitest/index.js', 'vitest')
        self.write('node_modules/.bin/vitest', str(self.app)+'/node_modules/vitest/index.js')

    def verify(self, *args, status=0):
        self.control.write_text(json.dumps(self.options))
        self.log.write_text('')
        result = subprocess.run([sys.executable, '-B', 'scripts/verify-local.py', '--base', self.base, *args],
                                env=self.env, cwd=self.app, text=True, capture_output=True)
        self.calls = [json.loads(line) for line in self.log.read_text().splitlines()]
        self.tests = [call for call in self.calls if call[1] == 'test']
        self.assertEqual(result.returncode, status, result.stdout + result.stderr)
        return result.stdout + result.stderr

    def test_cross_worktree_reuse_and_private_recheck(self):
        self.verify()
        self.assertEqual(self.tests[0][-1], FIRST)
        self.assertEqual(self.calls[-1], ['-s', 'catalog:compatibility', '--catalog', self.catalog])
        second = self.root/'another checkout'
        self.git('worktree', 'add', '-q', '--detach', str(second))
        self.app = second
        self.install()
        self.options['catalog'] = 7
        self.assertIn('reused', self.verify(status=7))
        self.assertEqual([cmd[1] for cmd in self.calls], ['test:affected', 'catalog:compatibility'])
        self.options['catalog'] = 0
        self.assertIn('reused', self.verify())
        evidence, = [p for p in self.cache.rglob('*') if p.is_file()]
        self.assertRegex(evidence.read_text(), '^[a-f0-9]{64}$')
        self.assertEqual(evidence.stat().st_mode & 0o777, 0o600)
        self.assertEqual(evidence.parent.stat().st_mode & 0o777, 0o700)
        evidence.write_text('broken')
        self.verify()
        self.assertTrue(self.tests)
        self.assertFalse(self.git('status', '--porcelain'))

    def test_input_invalidation(self):
        self.verify()
        self.assertIn('reused', self.verify())
        self.options.update(selected=[SECOND], passed=[SECOND])
        self.verify()
        self.assertTrue(self.tests)
        self.env['VITEST_MAX_WORKERS'] = '17'
        self.verify()
        self.assertTrue(self.tests)
        for name in ['.env.local', 'node_modules/vitest/index.js']:
            self.write(name, 'new input')
            self.verify()
            self.assertTrue(self.tests)
        self.write('pnpm-lock.yaml', 'updated')
        self.write('node_modules/.pnpm/lock.yaml', 'updated')
        self.commit()
        self.options['passed'] = [FIRST, SECOND]
        self.assertIn('falling back', self.verify())
        self.assertNotIn(SECOND, self.tests[0])
        self.assertIn('reused', self.verify())
        self.write(SECOND, 'new tree')
        self.commit()
        self.verify()
        self.assertTrue(self.tests)

    def test_pnpm_wrapper_flags_do_not_change_vitest_inputs(self):
        wrapper = 'python3 -B scripts/verify-local.py --base HEAD'
        self.env.update(npm_lifecycle_event='verify:local', npm_lifecycle_script=wrapper+' --force')
        self.verify('--force')
        self.env['npm_lifecycle_script'] = wrapper
        self.assertIn('reused', self.verify())
        self.env['npm_lifecycle_script'] = wrapper+' --require-catalog'
        self.assertIn('reused', self.verify('--require-catalog'))
        self.assertEqual(self.calls[-1][1], 'catalog:compatibility')

    def test_claude_sessions_share_only_identical_test_inputs(self):
        variables = ('CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_MESSAGING_SOCKET',
                     'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_TASK_LIST_ID', 'CLAUDE_PID')
        self.env.update(dict.fromkeys(variables, 'first-session'))
        self.verify()
        self.env.update(dict.fromkeys(variables, 'second-session'))
        self.assertIn('reused', self.verify())
        self.assertEqual([cmd[1] for cmd in self.calls], ['test:affected', 'catalog:compatibility'])
        self.env['CLAUDE_TEST_INPUT'] = 'different'
        self.verify()
        self.assertTrue(self.tests)

    def test_dirty_and_installed_inputs(self):
        self.verify()
        self.write('untracked', 'content')
        for _ in range(2):
            self.assertIn('reuse disabled', self.verify())
            self.assertTrue(self.tests)
        (self.app/'untracked').unlink()
        self.write(ENGINE, 'tampered')
        self.assertIn('modified engine', self.verify(status=1))
        self.assertFalse(self.tests)
        self.install()
        self.write('src/ignored.ts', 'invisible')
        self.options['passed'] = [FIRST, SECOND]
        self.assertIn('falling back', self.verify())
        self.assertTrue(self.tests)

    def test_input_changes_during_execution(self):
        self.options['change_selection'] = True
        self.assertIn('changed during selection', self.verify(status=1))
        self.assertFalse(self.tests)
        self.write(SECOND, 'second')
        self.options['change_selection'] = False
        for name in [SECOND, 'node_modules/vitest/index.js']:
            self.options['change_test'] = name
            self.assertIn('changed during Vitest', self.verify(status=1))
            self.write(SECOND, 'second')
            self.install()
        self.options.pop('change_test')
        self.verify()
        self.assertTrue(self.tests)

    def test_installed_host_tools_and_browser_evidence(self):
        self.verify()
        self.write(TOOL, 'tool')
        self.verify()
        self.assertEqual(self.tests[0][-1], FIRST)
        for name in ['resources.json', 'test-secrets.env', 'prod-cutover-2026-09-24/run/log.json']:
            self.write('e2e/.private/' + name, 'browser only')
        self.assertIn('reused', self.verify())
        self.write(TOOL, 'tampered')
        self.assertIn('modified tools', self.verify(status=1))
        self.assertFalse(self.tests)
        self.write(TOOL, 'tool')
        self.options['passed'] = [FIRST, SECOND]
        for name in ['unknown.json', 'prod-cutover-2026-09-24/hidden.ts']:
            path = 'e2e/.private/' + name
            self.write(path, 'unknown')
            output = self.verify()
            self.assertIn('falling back', output)
            self.assertIn('reuse disabled', output)
            (self.app/path).unlink()

    def test_failures_never_reused(self):
        self.verify()
        self.options['failure'] = 6
        self.verify('--force', status=6)
        self.verify(status=6)
        self.options['failure'] = 0
        for passed in [[], [SECOND]]:
            self.options['passed'] = passed
            self.assertIn('every expected file', self.verify(status=1))
        self.options['passed'] = [FIRST]
        self.verify()
        self.assertTrue(self.tests)
        self.verify('--no-reuse')
        self.assertTrue(self.tests)

    def test_selector_contract_and_full_option(self):
        self.options['status'] = 8
        self.verify(status=8)
        self.assertFalse(self.tests)
        self.options.update(status=3, passed=[FIRST, SECOND])
        self.assertIn('falling back', self.verify())
        self.assertNotIn(FIRST, self.tests[0])
        self.verify('--full')
        self.assertEqual(self.calls[0][1], 'test')
        self.options.update(status=0, selected=['--passWithNoTests'])
        self.verify(status=1)
        self.assertFalse(self.tests)
        self.options['selected'] = []
        self.assertIn('no affected test files', self.verify())
        self.assertEqual(self.calls[-1][1], 'catalog:compatibility')
        self.assertFalse(self.tests)
        self.write('packages.lock.json', (self.app/'packages.lock.json').read_text()+'\n')
        self.assertIn('falling back', self.verify())
        self.assertTrue(self.tests)

    def test_private_validation_unavailable(self):
        self.env['GITHUB_ACTIONS'] = 'true'
        self.assertIn('skipped', self.verify('--require-catalog', status=1))
        self.assertFalse(any(c[1] == 'catalog:compatibility' for c in self.calls))
        self.env.pop('GITHUB_ACTIONS')
        self.env.pop('EP_CATALOG_DIR')
        self.assertIn('EP_CATALOG_DIR is unset', self.verify())
        self.verify('--require-catalog', status=1)

    def test_real_selector_and_vitest(self):
        # Use the app's actual pnpm scripts in a tiny disposable repository.
        # A second failing test proves the path filter stayed intact.
        root = SCRIPT.parents[1]
        shutil.rmtree(self.app/'node_modules')
        (self.app/'node_modules').symlink_to(root/'node_modules')
        for name in ['package.json', 'tsconfig.json', 'scripts/affected-tests.ts',
                     'scripts/lib/git-blobs.ts', 'scripts/orchestration/light_lane.py',
                     'tests/duration-budget-reporter.ts']:
            self.write(name, (root/name).read_text())
        shutil.copytree(root/'scripts/affected-tests', self.app/'scripts/affected-tests')
        self.write(SECOND, "import {it} from 'vitest'; it('unrelated', () => {throw Error()})")
        self.write(FIRST, "import {it} from 'vitest'; it('selected', () => {})")
        self.commit()
        self.write(FIRST, (self.app/FIRST).read_text() + '\n')
        env = os.environ.copy()
        env.pop('EP_CATALOG_DIR', None)
        result = subprocess.run(['pnpm', '-s', 'verify:local', '--base', 'HEAD'],
                                cwd=self.app, env=env, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Vitest passed in 1 test file', result.stdout)


if __name__ == '__main__':
    unittest.main()
