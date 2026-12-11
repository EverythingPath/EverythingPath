"""Operational contract fixtures. No fixture is live T3/resource qualification."""
import hashlib
import importlib.util
import contextlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from workflow_evidence import create_json, digest, receipt_ok


def remote_fixtures():
    spec = importlib.util.spec_from_file_location('remote_check_fixtures', HERE / 'remote-checks.test.py')
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def module(name):
    spec = importlib.util.spec_from_file_location(name, HERE / (('gate_operator' if name == 'gate-operator' else name) + '.py'))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


@contextlib.contextmanager
def recorder_session():
    # The recorder owns its capped child. Tests model a public caller, outside
    # this suite's outer reservation/classification rather than nesting them.
    saved = {key:value for key,value in os.environ.items() if key.startswith(('CAPPED_', 'BOUNDED_', 'ADMISSION_'))}
    for key in saved:
        os.environ.pop(key)
    try:
        yield
    finally:
        for key in list(os.environ):
            if key.startswith(('CAPPED_', 'BOUNDED_', 'ADMISSION_')):
                os.environ.pop(key)
        os.environ.update(saved)


class CanonicalReceiptTest(unittest.TestCase):
    def test_receipts_cannot_turn_failed_outcomes_into_success(self):
        invocation = dict(id='run-1', unit='ep-fresh-run-1', log='/owned/run.log')
        for outcome in ('failed', 'oom', 'killed', 'lockRefused', 'submitFailed'):
            self.assertFalse(receipt_ok(dict(**invocation, outcome=outcome, exitCode=0), invocation))
        self.assertFalse(receipt_ok(dict(**invocation, outcome='ok', exitCode=True), invocation))
        self.assertTrue(receipt_ok(dict(**invocation, outcome='ok', exitCode=0), invocation))
        with self.assertRaisesRegex(RuntimeError, 'identity'):
            receipt_ok(dict(**invocation, outcome='ok', exitCode=0), {**invocation, 'id': 'other'})

    def test_completed_evidence_is_create_only(self):
        with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as root:
            path = Path(root) / 'receipt.json'
            create_json(path, dict(result='failed'))
            before = path.read_bytes()
            with self.assertRaises(FileExistsError):
                create_json(path, dict(result='ok'))
            self.assertEqual(path.read_bytes(), before)


class ValidationReuseTest(unittest.TestCase):
    def setUp(self):
        self.session = recorder_session()
        self.session.__enter__()
        self.addCleanup(self.session.__exit__, None, None, None)
        self.scratch = tempfile.TemporaryDirectory(dir=os.environ['TMPDIR'])
        self.root = Path(self.scratch.name)
        self.repo = self.root / 'main'
        self.repo.mkdir()
        self.orch = self.root / 'orch'
        self.orch.mkdir()
        self.bin = self.root / 'bin'
        self.bin.mkdir()
        self.prior_path = os.environ['PATH']
        os.environ['PATH'] = str(self.bin) + ':' + self.prior_path
        for tool in ('node', 'pnpm'):
            path = self.bin / tool
            path.write_text('#!/bin/sh\necho fixture-tool-1\n')
            path.chmod(0o755)
        (self.orch / 'capped.sh').write_text('#!/bin/sh\nexec "$@"\n')
        (self.orch / 'capped.sh').chmod(0o755)
        self.git('init', '-q', '-b', 'work')
        self.git('config', 'user.name', 'Fixture')
        self.git('config', 'user.email', 'fixture@example.test')
        for name in ('package.json', 'pnpm-lock.yaml', 'check-config.json'):
            (self.repo / name).write_text('{}\n')
        (self.repo / '.gitignore').write_text('node_modules/\n')
        (self.repo / 'node_modules/.pnpm').mkdir(parents=True)
        (self.repo / 'node_modules/.pnpm/lock.yaml').write_text('installed-fixture\n')
        self.commit('base')
        self.base = self.git('rev-parse', 'HEAD')
        (self.repo / 'source').write_text('one\n')
        self.commit('first')
        (self.repo / 'source').write_text('two\n')
        self.commit('second')
        self.plan = self.orch / 'plan.json'
        self.plan.write_text(json.dumps(dict(version=1, main=str(self.repo), orch=str(self.orch),
            worktree=str(self.repo), base=self.base, fullQueueRequired=True,
            checks=dict(types=dict(argv=['pnpm', '-s', 'typecheck'], inputs=['check-config.json'], impact='Type contracts')))))
        self.validation = module('validation')

    def tearDown(self):
        os.environ['PATH'] = self.prior_path
        self.scratch.cleanup()

    def git(self, *args):
        return subprocess.check_output(['git', '-C', self.repo, *args], text=True).strip()

    def commit(self, message):
        self.git('add', '.')
        self.git('commit', '-qm', message)

    def run_check(self):
        target = self.orch / 'check-1'
        self.validation.run(str(self.plan), 'types', str(target))
        return target / 'receipt.json'

    def test_the_scripted_match_check_is_a_canonical_check_and_its_writer_is_not(self):
        check = ['pnpm', '-s', 'catalog:attribution-227-matches', '--check']
        self.assertEqual(self.validation.check_command(dict(argv=check)), check)
        for argv in (['pnpm', '-s', 'catalog:attribution-227-matches', '--write'], ['pnpm', '-s', 'catalog:attribution-227-matches']):
            with self.assertRaisesRegex(Exception, 'Use a canonical planned local check'):
                self.validation.check_command(dict(argv=argv))

    def test_same_tree_squash_reuses_actual_check_without_running_again(self):
        receipt = self.run_check()
        tested = self.git('rev-parse', 'HEAD')
        self.git('reset', '--soft', self.base)
        self.git('commit', '-qm', 'squashed')
        result = self.validation.verify(str(self.plan), 'types', str(receipt))
        self.assertEqual(result['result'], 'reused')
        self.assertEqual(result['testedCommit'], tested)
        self.assertNotEqual(result['targetCommit'], tested)

    def test_unused_session_PATH_is_portable_but_effective_tool_changes_refuse(self):
        original = os.environ['PATH']
        os.environ['PATH'] = str(self.root / 'session-one') + ':' + original
        receipt = self.run_check()
        try:
            os.environ['PATH'] = str(self.root / 'session-two') + ':' + original
            self.assertEqual(self.validation.verify(str(self.plan), 'types', str(receipt))['result'], 'reused')
            shadow = self.root / 'shadow';shadow.mkdir()
            tool = shadow / 'node';tool.write_text('#!/bin/sh\necho changed-effective-node\n');tool.chmod(0o755)
            os.environ['PATH'] = str(shadow) + ':' + original
            with self.assertRaisesRegex(RuntimeError, 'invalidated:.*tools'):
                self.validation.verify(str(self.plan), 'types', str(receipt))
        finally:
            os.environ['PATH'] = original

    def test_unapproved_wrapper_overrides_refuse_recording_and_reuse(self):
        receipt = self.run_check()
        original = receipt.read_bytes()
        shared = self.validation.shared_context(json.loads(self.plan.read_text()))
        for key,value in (('CAPPED_KIND','test'), ('BOUNDED_WORKERS','1'),
                          ('BOUNDED_CPU','200%'), ('BOUNDED_STATE_DIR',str(self.root)),
                          ('BOUNDED_RESERVATION','unproven'), ('ADMISSION_INTERVAL','0.2')):
            with self.subTest(override=key):
                os.environ[key]=value
                try:
                    target = self.orch / ('refused-'+key)
                    with self.assertRaisesRegex(RuntimeError, 'wrapper override'):
                        self.validation.run(str(self.plan), 'types', str(target))
                    self.assertFalse(target.exists(), 'Rejected override launched a check')
                    with self.assertRaisesRegex(RuntimeError, 'wrapper override'):
                        self.validation.verify(str(self.plan), 'types', str(receipt), shared=shared)
                finally:
                    os.environ.pop(key)
        self.assertEqual(receipt.read_bytes(), original)

    def test_canonical_worker_and_cpu_settings_bind_their_effective_defaults(self):
        receipt = self.run_check()
        os.environ.update(BOUNDED_WORKERS='2', BOUNDED_CPU='600%')
        self.assertEqual(self.validation.verify(str(self.plan), 'types', str(receipt))['result'], 'reused')
        self.assertEqual(json.loads(receipt.read_text())['context']['wrapperControls'],
                         dict(policy='canonical-only-v1',workers=2,cpu='600%'))

    def test_content_environment_dependency_and_output_tamper_invalidate(self):
        receipt = self.run_check()
        before = receipt.read_bytes()
        config = self.repo / 'check-config.json'
        config.write_text('{"changed":true}\n')
        self.commit('config change')
        with self.assertRaisesRegex(RuntimeError, 'invalidated'):
            self.validation.verify(str(self.plan), 'types', str(receipt))
        self.git('reset', '--hard', 'HEAD^')
        installed = self.repo / 'node_modules/.pnpm/lock.yaml'
        installed.write_text('other installation\n')
        with self.assertRaisesRegex(RuntimeError, 'dependencies'):
            self.validation.verify(str(self.plan), 'types', str(receipt))
        installed.write_text('installed-fixture\n')
        os.environ['VITEST_POOL'] = 'fixture-changed'
        try:
            with self.assertRaisesRegex(RuntimeError, 'environment'):
                self.validation.verify(str(self.plan), 'types', str(receipt))
        finally:
            os.environ.pop('VITEST_POOL')
        (receipt.parent / 'output.log').write_text('rewritten green\n')
        with self.assertRaisesRegex(RuntimeError, 'changed'):
            self.validation.verify(str(self.plan), 'types', str(receipt))
        self.assertEqual(receipt.read_bytes(), before)

    def test_failed_check_cannot_be_reused_or_reexecuted_in_same_attempt(self):
        (self.bin / 'pnpm').write_text('#!/bin/sh\n[ "$1" = --version ] && echo fixture-1 && exit 0\nexit 7\n')
        target = self.orch / 'check-1'
        with self.assertRaisesRegex(RuntimeError, 'Validation failed'):
            self.validation.run(str(self.plan), 'types', str(target))
        receipt = target / 'receipt.json'
        self.assertEqual(json.loads(receipt.read_text())['exitCode'], 7)
        with self.assertRaisesRegex(RuntimeError, 'Failed validation'):
            self.validation.verify(str(self.plan), 'types', str(receipt))
        with self.assertRaises(FileExistsError):
            self.validation.run(str(self.plan), 'types', str(target))

    def test_original_attempt_and_location_are_required_for_reuse(self):
        import shutil
        receipt = self.run_check()
        copied = self.orch / 'copied'
        shutil.copytree(receipt.parent, copied)
        with self.assertRaisesRegex(RuntimeError, 'attempt|location|Moved'):
            self.validation.verify(str(self.plan), 'types', str(copied / 'receipt.json'))
        (receipt.parent / 'attempt.json').unlink()
        with self.assertRaisesRegex(RuntimeError, 'Missing/nonregular'):
            self.validation.verify(str(self.plan), 'types', str(receipt))

    def test_receipt_cannot_rewrite_context_or_fabricate_execution(self):
        from workflow_evidence import reference
        receipt = self.run_check()
        value = json.loads(receipt.read_text())
        original = receipt.read_bytes()
        value['context']['impact'] = 'fabricated context'
        receipt.write_text(json.dumps(value))
        with self.assertRaisesRegex(RuntimeError, 'original attempt'):
            self.validation.verify(str(self.plan), 'types', str(receipt))
        receipt.write_bytes(original)
        execution = receipt.parent / 'execution.json'
        result = json.loads(execution.read_text());result['launched'] = False
        execution.write_text(json.dumps(result))
        value = json.loads(receipt.read_text());value['execution'] = reference(execution)
        receipt.write_text(json.dumps(value))
        with self.assertRaisesRegex(RuntimeError, 'recorded command execution'):
            self.validation.verify(str(self.plan), 'types', str(receipt))


class GateTransitionTest(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory(dir=os.environ['TMPDIR'])
        self.root = Path(self.scratch.name)
        self.main = self.root / 'main'
        self.main.mkdir()
        self.orch = self.root / 'orch'
        (self.orch / 'logs').mkdir(parents=True)
        self.worker = self.root / 'worker'
        self.run = self.orch / 'attempt'
        self.run.mkdir()
        self.old_config = os.environ.get('GATE_CONFIG')
        self.git(self.main, 'init', '-q', '-b', 'feature')
        self.git(self.main, 'config', 'user.name', 'Fixture')
        self.git(self.main, 'config', 'user.email', 'fixture@example.test')
        scripts = self.main / 'scripts/orchestration'
        scripts.mkdir(parents=True)
        for name in ('land-queue.sh', 'cur-land.sh', 'codegen.sh', 'e2e-branch.sh', 'triage-failures.sh', 'land.sh', 'bounded-outcome.sh'):
            path = scripts / name
            path.write_text('#!/bin/sh\nexit 0\n')
            path.chmod(0o755)
        (scripts / 'gate-run.py').write_text('# fixture script operator; gate_core binds its blob at BASE\n')
        admission = scripts / 'admission.sh'
        admission.write_text('#!/bin/sh\nadmission_dir=$BOUNDED_STATE_DIR/admission\ncase "${1:-}:${2:-}" in status:*) echo "active: none; queued: none";; gib:budget) echo 18;; gib:gate-2) echo 11.5;; gib:*) echo 1;; esac\n')
        admission.chmod(0o755)
        (scripts / 'declarations.d.ts').write_text('export interface Fixture {}\n')
        (scripts / 'host-audits.json').write_text(json.dumps(remote_fixtures().AUDIT_LIST, indent=2) + '\n')
        (self.main / 'package.json').write_text(json.dumps(dict(scripts=dict(typecheck='node -e \"process.exit(0)\"')))+'\n')
        (self.main / 'pnpm-lock.yaml').write_text('fixture-lock\n')
        (self.main / '.gitignore').write_text('node_modules/\n')
        self.git(self.main, 'add', '.')
        self.git(self.main, 'commit', '-qm', 'base')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.git(self.main, 'worktree', 'add', '-qb', 'implementation', str(self.worker))
        for index in range(2):
            (self.worker / 'value').write_text(str(index) + '\n')
            self.git(self.worker, 'add', '.')
            self.git(self.worker, 'commit', '-qm', 'author step')
        self.reviewed = self.git(self.worker, 'rev-parse', 'HEAD')
        self.tree = self.git(self.worker, 'rev-parse', 'HEAD^{tree}')
        self.archive = 'refs/archive/fixture/reviewed'
        self.message = self.orch / 'message.txt'
        self.message.write_text('Fixture consolidated commit\n')
        self.config = self.orch / 'config.json'
        self.config.write_text('{}')
        self.v = dict(MAIN=str(self.main), ORCH=str(self.orch), WT=str(self.worker), BR='implementation',
            FEATURE='feature', BASE=self.base, REVIEWED=self.reviewed, TREE=self.tree,
            E=str(self.run), SNAP=str(self.run / 'queue-snapshot'), ARCHIVE=self.archive,
            CONFIG=str(self.config), LABEL='fixture', S=str(self.worker / 'scripts/orchestration'))
        self.operator = module('gate-operator')
        self.core = module('gate_core')

    def tearDown(self):
        if self.old_config is None:
            os.environ.pop('GATE_CONFIG', None)
        else:
            os.environ['GATE_CONFIG'] = self.old_config
        self.scratch.cleanup()

    def git(self, root, *args):
        return subprocess.check_output(['git', '-C', root, *args], text=True).strip()

    def prepare_commit(self):
        return self.operator.prepare_commit(self.v, dict(preparation=dict(mode='squash',
            archive=self.archive, message=dict(path=str(self.message), sha256=digest(self.message)))))

    def authorize_fixture(self, prepared=True):
        from workflow_evidence import reference
        # The script operator (gate-run.py committed at BASE) and a separate actual author task.
        script = 'scripts/orchestration/gate-run.py'
        blob = self.git(self.main, 'rev-parse', self.base + ':' + script)
        operator = self.orch / 'operator.json'
        operator.write_text(json.dumps(dict(kind='script', path=str(self.main / script), commit=self.base, blob=blob,
            taskId='script:' + script + '@' + blob, runId='gate-run:fixture:1')))
        author = self.orch / 'author.json'
        author.write_text(json.dumps(dict(taskId='fixture-author', childRunId='fixture-author-run',
            providerInstanceId='codex', model='gpt-6.1-sol', options=dict(reasoningEffort='high', serviceTier='default'))))
        control = self.orch / 'control.json'
        control.write_text(json.dumps(dict(state='active', taskId='script:' + script + '@' + blob, runId='gate-run:fixture:1',
            reviewed=self.reviewed, tree=self.tree, base=self.base)))
        reviews = {}
        for axis in ('standards', 'spec'):
            task = self.orch / (axis + '.json')
            target = dict(providerInstanceId='claudeAgent', model='claude-opus-5-5', options=dict(effort='xhigh', fastMode=False))
            task.write_text(json.dumps(dict(taskId='fixture-' + axis, childRunId='fixture-' + axis + '-run',
                latestTerminalRunId='fixture-' + axis + '-run', status='completed', latestTerminalStatus='completed',
                hasPendingChildRuns=False, **target)))
            report = self.orch / (axis + '.md')
            report.write_text('Synthetic infrastructure fixture, not authentic review qualification.\n')
            reviews[axis] = dict(commit=self.reviewed, tree=self.tree, taskId='fixture-' + axis, runId='fixture-' + axis + '-run',
                target=target, task=reference(task), report=reference(report), disposition='accepted', unresolved=[])
        policy = self.orch / 'resource-policy.md'
        policy.write_text('Synthetic fixture policy\n')
        plan = self.orch / 'validation-plan.json'
        plan.write_text(json.dumps(dict(version=1, main=str(self.main), orch=str(self.orch), worktree=str(self.worker), base=self.base, fullQueueRequired=True, checks={})))
        config = dict(version=1, kind='code', main=str(self.main), orch=str(self.orch), worktree=str(self.worker),
            branch='implementation', feature='feature', base=self.base, reviewed=self.reviewed, tree=self.tree,
            attempt=str(self.run), label='fixture', operator=reference(operator), author=reference(author), control=str(control), reviews=reviews,
            validation=dict(plan=reference(plan), receipts={}),
            resourcePolicy=reference(policy), storageBaseline=reference(policy),
            phases=['prepare', 'submit', 'observe', 'collect', 'complete', 'checked-land'],
            preparation=dict(mode='squash', archive=self.archive, message=reference(self.message)))
        self.config.write_text(json.dumps(config))
        os.environ['GATE_CONFIG'] = str(self.config)
        if not prepared:
            return
        Path(self.v['SNAP']).mkdir()
        (Path(self.v['SNAP']) / 'queue.log').touch()
        create_json(self.run / 'snapshot.json', dict(files={}, external=[], tools={},
            environment={key: os.environ.get(key) for key in ('PATH', 'LANG', 'LC_ALL', 'TZ')}))
        from workflow_evidence import landing_lock_reference
        create_json(self.run / 'prepared.json', dict(config=reference(self.config), landingLock=landing_lock_reference(self.run),
            bindings=[reference(self.run / 'mapping.json'), reference(self.run / 'snapshot.json')]))

    def record_owned_fixture(self, invocation):
        from workflow_evidence import reference
        create_json(self.run / 'submission-claim.json', dict(attempt=str(self.run), label='fixture',
            main=str(self.main), orch=str(self.orch), candidate=invocation['candidate']))
        create_json(self.run / 'owned-invocation.json', dict(**invocation, claim=reference(self.run / 'submission-claim.json')))

    def test_admission_idle_reads_the_ledger_as_the_drivers_intent_sees_it(self):
        from unittest.mock import patch
        # gate-run.py hands its intent to prepare and resume as GATE_ADMISSION_INTENT; commands behind it are idle.
        script = Path(self.v['S']) / 'admission.sh'
        script.write_text('#!/bin/sh\nadmission_dir=$BOUNDED_STATE_DIR/admission\ncase "${1:-}:${2:-}" in '
                          'status:*) echo "$*" >> "$BOUNDED_STATE_DIR/status-args"; '
                          'if [ "${2:-}" = --for ]; then echo "memory: 0/18 GiB reserved; active: none; queued: none; behind $3: c (curator-test 9G, 3s, wt: pnpm test)"; '
                          'else echo "memory: 0/18 GiB reserved; active: none; queued: driver-x (gate-2 waiting for its locks, 9s, gate/prep, gate-run x), c (curator-test 9G, 3s, wt: pnpm test)"; fi;; '
                          'gib:budget) echo 18;; gib:gate-2) echo 11.5;; gib:*) echo 1;; esac\n')
        with patch.dict(os.environ, {'GATE_ADMISSION_INTENT': 'driver-x'}):
            self.assertIn('behind driver-x: c (', self.operator.admission_idle(self.v)['status'])
        with patch.dict(os.environ):
            os.environ.pop('GATE_ADMISSION_INTENT', None)
            with self.assertRaisesRegex(RuntimeError, 'Admission not idle'):
                self.operator.admission_idle(self.v)
        self.assertEqual((self.orch / 'status-args').read_text().splitlines(), ['status --for driver-x', 'status'])

    def test_exact_mapping_keeps_history_and_resumes_without_another_squash(self):
        mapping = self.prepare_commit()
        self.assertEqual(mapping['TREE'], self.tree)
        self.assertEqual(self.git(self.worker, 'rev-parse', self.archive), self.reviewed)
        self.assertEqual(self.git(self.worker, 'rev-list', '--count', self.base + '..HEAD'), '1')
        self.assertEqual(self.git(self.worker, 'diff', self.reviewed, 'HEAD', '--'), '')
        self.assertEqual(len(mapping['history']), 2)
        original = self.run / 'mapping.json'
        old_bytes = original.read_bytes()
        new_attempt = self.orch / 'resumed'
        new_attempt.mkdir()
        resumed = {**self.v, 'E': str(new_attempt)}
        result = self.operator.prepare_commit(resumed, dict(preparation=dict(mode='prepared', archive=self.archive,
            candidate=mapping['SQUASHED'], mapping=dict(path=str(original), sha256=digest(original)))))
        self.assertEqual(result['SQUASHED'], mapping['SQUASHED'])
        self.assertEqual(original.read_bytes(), old_bytes)

    def test_specialized_curation_commit_is_preserved_instead_of_resquashed(self):
        self.git(self.worker, 'reset', '--soft', self.base)
        self.git(self.worker, 'commit', '-qm', 'specialized curation preparation')
        self.reviewed = self.git(self.worker, 'rev-parse', 'HEAD')
        self.v['REVIEWED'] = self.reviewed
        value = self.operator.prepare_commit(self.v, dict(kind='curation', preparation=dict(mode='squash',
            archive=self.archive, message=dict(path=str(self.message), sha256=digest(self.message)))))
        self.assertEqual(value['SQUASHED'], self.reviewed)
        self.assertEqual(self.git(self.worker, 'rev-parse', 'HEAD'), self.reviewed)
        self.assertFalse((self.run / 'generated-candidate.json').exists())

    def test_tree_or_archive_tamper_rejects_prepared_mapping(self):
        self.prepare_commit()
        self.git(self.worker, 'update-ref', self.archive, self.base)
        with self.assertRaisesRegex(RuntimeError, 'archive moved'):
            self.core.mapping(self.v)

    def test_submission_claim_blocks_second_launch_even_after_lost_response(self):
        self.prepare_commit()
        self.authorize_fixture()
        launches = []
        def lost_response(*args, **kwargs):
            launches.append(args)
            raise OSError('fixture lost submit response')
        with self.assertRaisesRegex(OSError, 'lost submit response'):
            self.operator.submit(self.v, launch=lost_response)
        before = (self.run / 'submission-claim.json').read_bytes()
        with self.assertRaises(FileExistsError):
            self.operator.submit(self.v, launch=lost_response)
        self.assertEqual(len(launches), 1)
        self.assertEqual((self.run / 'submission-claim.json').read_bytes(), before)
        self.assertFalse((self.run / 'completion.json').exists())

    def test_successful_submission_keeps_one_canonical_invocation(self):
        import io
        self.prepare_commit()
        self.authorize_fixture()
        invocation_id = 'fixture-20261027-010203-abcdef'
        log = str(self.orch / 'logs' / ('bounded-' + invocation_id + '.log'))
        class ReturnedLaunch:
            stdout = io.StringIO('unit: ep-fresh-' + invocation_id + '; log: ' + log + '; id: ' + invocation_id + '\n')
            def wait(self):
                return 0
        launched = []
        def launch(argv, **kwargs):
            launched.append(argv)
            return ReturnedLaunch()
        result = self.operator.submit(self.v, launch=launch)
        self.assertEqual(result['id'], invocation_id)
        self.assertEqual(result['unit'], 'ep-fresh-' + invocation_id)
        with self.assertRaises(FileExistsError):
            self.operator.submit(self.v, launch=launch)
        self.assertEqual(len(launched), 1)

    def test_runtime_freeze_preserves_executable_and_readable_declaration_modes(self):
        self.prepare_commit()
        installed = self.worker / 'node_modules/.pnpm/lock.yaml'
        installed.parent.mkdir(parents=True)
        installed.write_text('installed fixture\n')
        for name in ('bounded.sh', 'capped.sh', 'bounded-resources.sh', 'bounded-receipt.sh', 'slice-sampler.sh', 'resource-policy.md'):
            (self.orch / name).write_text('# fixture wrapper\n')
        self.operator.freeze(self.v)
        frozen = Path(self.v['SNAP'])
        self.assertTrue((frozen / 'land-queue.sh').stat().st_mode & 0o111)
        self.assertFalse((frozen / 'declarations.d.ts').stat().st_mode & 0o111)
        self.assertTrue(self.core.snapshot(self.v))
        script = frozen / 'land-queue.sh'
        script.chmod(0o755)
        script.write_text('#!/bin/sh\nexit 7\n')
        with self.assertRaisesRegex(RuntimeError, 'Snapshot changed'):
            self.core.snapshot(self.v)

    def test_failed_result_cannot_finalize_even_with_a_landed_tip(self):
        mapping = self.prepare_commit()
        self.authorize_fixture()
        self.git(self.main, 'merge', '--ff-only', mapping['SQUASHED'])
        create_json(self.run / 'result.json', dict(passed=False, checks=dict(canonicalReceipt=False), errors=[]))
        with self.assertRaisesRegex(RuntimeError, 'Failed result'):
            self.operator.complete(self.v)
        self.assertFalse((self.run / 'completion.json').exists())

    def test_failed_canonical_receipt_blocks_finalization_despite_a_green_summary(self):
        mapping = self.prepare_commit()
        self.authorize_fixture()
        self.git(self.main, 'merge', '--ff-only', mapping['SQUASHED'])
        invocation_id = 'fixture-20261027-010203-abcdef'
        invocation = dict(id=invocation_id, unit='ep-fresh-' + invocation_id,
            log=str(self.orch / 'logs' / ('bounded-' + invocation_id + '.log')), candidate=mapping['SQUASHED'])
        create_json(self.run / 'submission.json', invocation)
        self.record_owned_fixture(invocation)
        bounded = self.orch / 'bounded' / invocation_id
        bounded.mkdir(parents=True)
        create_json(bounded / 'receipt.json', dict(**{key: invocation[key] for key in ('id', 'unit', 'log')}, outcome='failed', exitCode=0))
        create_json(self.run / 'result.json', dict(passed=True, checks=dict(fixture=True), errors=[], evidence=[]))
        with self.assertRaisesRegex(RuntimeError, 'Canonical receipt no longer qualifies'):
            self.operator.complete(self.v)
        self.assertFalse((self.run / 'completion.json').exists())

    def test_original_suite_rejects_incomplete_failed_or_boolean_counts(self):
        report = self.run / 'full.json'
        good = dict(success=True, numTotalTests=5, numPassedTests=5, numFailedTests=0, numFailedTestSuites=0)
        report.write_text(json.dumps(good))
        self.assertTrue(self.operator.original_suite(report))
        for changed in (dict(success=False), dict(numFailedTests=1), dict(numPassedTests=4), dict(numTotalTests=True)):
            report.write_text(json.dumps({**good, **changed}))
            with self.assertRaises(RuntimeError):
                self.operator.original_suite(report)

    def test_adapted_monitor_imports_and_checks_in_a_real_supervised_child(self):
        self.prepare_commit()
        self.authorize_fixture()
        monitor = module('gate_monitor')
        values = self.core.env()
        child = monitor.start_integrity(values)
        try:
            child.wait(timeout=30)
            result = monitor.read_integrity(child, values)
            self.assertTrue(result['passed'])
            self.assertEqual([row['phase'] for row in result['phases']], ['preflight', 'authorization', 'control', 'snapshot'])
        finally:
            monitor.stop_integrity(child)
            monitor.stop_integrity(child)
        self.assertIsNotNone(child.returncode)

    def handoff_fixture(self, state, corrupt=False, bad_return_id=False):
        self.prepare_commit()
        binary = self.root / 'bin';binary.mkdir()
        stop_log = self.orch / 'stops.log'
        systemctl = binary / 'systemctl'
        systemctl.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "' + str(stop_log) + '"\n')
        systemctl.chmod(0o755)
        os.environ['PATH'] = str(binary) + ':' + os.environ['PATH']
        self.authorize_fixture()
        bounded = self.orch / 'bounded.sh'
        bounded.write_text('#!/usr/bin/env python3\n' +
            'import os,json,pathlib,time\n' +
            "config=json.loads(pathlib.Path(os.environ['GATE_CONFIG']).read_text())\n" +
            "control=pathlib.Path(config['control']);value=json.loads(control.read_text());value.update(state=" + repr(state) + ",phase='submit');control.write_text(json.dumps(value))\n" +
            "path=pathlib.Path(config['orch']);(path/'launches.log').open('a').write('launch\\n')\n" +
            "print('unit: ep-fresh-fixture-20261027-010203-abcdef; log: '+str(path/'logs/bounded-fixture-20261027-010203-abcdef.log')+'; id: "+('malformed-return-id' if bad_return_id else 'fixture-20261027-010203-abcdef')+"',flush=True)\n" +
            ("target=pathlib.Path(config['attempt'])/'submission.json'\nwhile not target.exists():time.sleep(0.01)\ntarget.write_text('{broken');raise SystemExit(7)\n" if corrupt else ''))
        bounded.chmod(0o755)
        return stop_log

    def assert_handoff_stops(self, state, corrupt=False, bad_return_id=False):
        previous_path = os.environ['PATH']
        try:
            stop_log = self.handoff_fixture(state, corrupt, bad_return_id)
            with self.assertRaises(RuntimeError):
                self.operator.run(self.v, resume=True)
            self.assertTrue(stop_log.is_file(), 'detached invocation was left without observation or cancellation')
            self.assertEqual(set(stop_log.read_text().splitlines()), {'--user stop --no-block ep-fresh-fixture-20261027-010203-abcdef'})
            self.assertFalse((self.run / 'completion.json').exists())
            known = self.core.owned_invocation(self.v)
            self.assertEqual(known['unit'], 'ep-fresh-fixture-20261027-010203-abcdef')
            (self.run / 'submission.json').write_text('{malformed failed-submit evidence')
            bounded = self.orch / 'bounded' / known['id'];bounded.mkdir(parents=True)
            create_json(bounded / 'receipt.json', dict(**{key:known[key] for key in ('id','unit','log')},outcome='killed',exitCode=143))
            # Terminal collection must survive stopped/finish-current control and corrupt submission JSON.
            result = self.operator.collect(self.v)
            self.assertFalse(result['passed'])
            self.assertFalse(result['checks']['submissionBinding'])
            with self.assertRaises(RuntimeError):
                self.operator.run(self.v, resume=True)
            self.assertEqual((self.orch / 'launches.log').read_text().splitlines(), ['launch'])
            self.assertFalse((self.run / 'completion.json').exists())
        finally:
            os.environ['PATH'] = previous_path

    def test_control_stop_at_real_submit_observe_handoff_stops_only_owned_unit(self):
        self.assert_handoff_stops('stopped')

    def test_finish_submit_at_actual_handoff_cancels_and_allows_failed_collection(self):
        self.assert_handoff_stops('finish-current')

    def test_failed_submit_with_malformed_evidence_still_cancels_proven_owner(self):
        self.assert_handoff_stops('active', corrupt=True)

    def test_malformed_return_id_does_not_prevent_cancelling_proven_returned_unit(self):
        self.assert_handoff_stops('active', bad_return_id=True)

    def test_the_observer_is_admitted_as_part_of_its_gate_unit(self):
        """The resource observer runs through capped.sh with its gate unit's id (BOUNDED_GATE_UNIT), which admission.sh
        admits inside the unit's reservation (admission.test.sh, "the gate's observer is admitted at once"), never first
        come first served behind worker commands (incident 2026-11-09, gear-s1-gate-r1)."""
        previous_path = os.environ['PATH']
        try:
            self.handoff_fixture('active')
            seen = self.orch / 'observer-env.log'
            cap = self.orch / 'capped.sh'
            cap.write_text('#!/bin/sh\nprintf "%s %s %s\\n" "$CAPPED_KIND" "$BOUNDED_GATE_UNIT" "$3" >> "' + str(seen) + '"\nexit 9\n')
            cap.chmod(0o755)
            with self.assertRaisesRegex(RuntimeError, 'Observer failed'):
                self.operator.run(self.v, resume=True)
            self.assertEqual(seen.read_text().splitlines(),
                             ['light fixture-20261027-010203-abcdef ' + str(self.run / 'operator-runtime/gate_monitor.py')])
            self.assertEqual(json.loads((self.run / 'observer-failure.json').read_text())['exitCode'], 9)
        finally:
            os.environ['PATH'] = previous_path

    def test_explicit_cancel_is_available_while_forward_operator_lock_is_held(self):
        from workflow_evidence import lock
        previous_path = os.environ['PATH']
        try:
            stop_log = self.handoff_fixture('stopped')
            with self.assertRaises(RuntimeError):
                self.operator.run(self.v, resume=True)
            # This synthetic handoff fixture still needs a complete immutable CLI closure.
            import shutil
            from workflow_evidence import reference
            runtime = self.run / 'operator-runtime';runtime.mkdir()
            manifest = json.loads((self.run / 'snapshot.json').read_text())
            manifest['operatorRuntime'] = {}
            for name in ('gate-operator.py', 'gate_operator.py', 'gate_core.py', 'gate_monitor.py', 'validation.py', 'workflow_evidence.py', 'remote_checks.py'):
                path = runtime / name;shutil.copyfile(HERE / name, path);path.chmod(0o444)
                manifest['operatorRuntime'][name] = dict(sha256=digest(path), mode=0o444)
            (self.run / 'snapshot.json').write_text(json.dumps(manifest))
            prepared = json.loads((self.run / 'prepared.json').read_text())
            prepared['bindings'] = [reference(self.run / name) for name in ('mapping.json', 'snapshot.json')]
            (self.run / 'prepared.json').write_text(json.dumps(prepared))
            with lock(str(self.run.parent / (self.run.name + '.operator.lock'))):
                result = subprocess.run([sys.executable,'-B',str(HERE / 'gate-operator.py'),'cancel'],capture_output=True,text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(set(stop_log.read_text().splitlines()), {'--user stop --no-block ep-fresh-fixture-20261027-010203-abcdef'})
            self.assertFalse((self.run / 'completion.json').exists())
        finally:
            os.environ['PATH'] = previous_path

    def test_cancel_refuses_a_returned_unit_outside_the_bound_owner_scope(self):
        previous_path = os.environ['PATH']
        try:
            stop_log = self.handoff_fixture('stopped')
            with self.assertRaises(RuntimeError):
                self.operator.run(self.v, resume=True)
            before = stop_log.read_bytes()
            path = self.run / 'owned-invocation.json'
            value = json.loads(path.read_text());value['unit'] = 'ep-fresh-another-task'
            path.write_text(json.dumps(value))
            with self.assertRaisesRegex(RuntimeError, 'Owned invocation mapping mismatch'):
                self.operator.stop_owned(self.v, 'refuse foreign unit')
            self.assertEqual(stop_log.read_bytes(), before)
        finally:
            os.environ['PATH'] = previous_path

    def test_replaced_landing_lock_is_rejected(self):
        self.prepare_commit();self.authorize_fixture()
        replacement = self.run / 'replacement.lock';replacement.touch()
        replacement.replace(self.run / 'landing.lock')
        with self.assertRaisesRegex(RuntimeError, 'Landing observation lock changed'):
            self.core.preflight('monitor', values=self.v)

    def tooling_fixture(self):
        script = self.worker / 'scripts/orchestration/cur-land.sh'
        script.write_text('#!/bin/sh\n# reviewed replacement\nexit 0\n')
        self.git(self.worker, 'rm', 'scripts/orchestration/declarations.d.ts')
        self.git(self.worker, 'add', '.')
        self.git(self.worker, 'commit', '-qm', 'reviewed tooling changes')
        self.reviewed = self.git(self.worker, 'rev-parse', 'HEAD')
        self.tree = self.git(self.worker, 'rev-parse', 'HEAD^{tree}')
        self.v.update(REVIEWED=self.reviewed, TREE=self.tree)
        prepared = self.prepare_commit()
        self.authorize_fixture()
        frozen = Path(self.v['SNAP'])
        (frozen / 'queue.log').unlink();frozen.rmdir()
        (self.run / 'snapshot.json').unlink()
        installed = self.worker / 'node_modules/.pnpm/lock.yaml'
        installed.parent.mkdir(parents=True);installed.write_text('installed fixture\n')
        for name in ('bounded.sh', 'capped.sh', 'bounded-resources.sh', 'bounded-receipt.sh', 'slice-sampler.sh'):
            (self.orch / name).write_text('# fixture wrapper\n')
        self.operator.freeze(self.v)
        from workflow_evidence import reference
        prior = json.loads((self.run / 'prepared.json').read_text())
        prior['bindings'] = [reference(self.run / name) for name in ('mapping.json', 'snapshot.json')]
        (self.run / 'prepared.json').write_text(json.dumps(prior))
        self.assertTrue(json.loads((self.run / 'snapshot.json').read_text())['external'])
        refs = dict(line.split(' ', 1)[::-1] for line in self.git(self.main, 'for-each-ref', '--format=%(objectname) %(refname)').splitlines())
        create_json(self.run / 'protected-refs.json', refs)
        return prepared

    def terminal_fixture(self, prepared, integrity):
        from workflow_evidence import now
        invocation_id = 'fixture-20261027-010203-abcdef'
        invocation = dict(id=invocation_id, unit='ep-fresh-' + invocation_id,
            log=str(self.orch / 'logs' / ('bounded-' + invocation_id + '.log')), candidate=prepared['SQUASHED'])
        create_json(self.run / 'submission.json', invocation)
        self.record_owned_fixture(invocation)
        bounded = self.orch / 'bounded' / invocation_id
        bounded.mkdir(parents=True)
        create_json(bounded / 'receipt.json', dict(**{key: invocation[key] for key in ('id', 'unit', 'log')}, outcome='ok', exitCode=0))
        Path(invocation['log']).write_text('Synthetic queue-result fixture; no application gate ran.\n')
        scope = dict(systemctlExit=0, systemd=dict(ActiveState='inactive'), **{'memory.events':'max 0\noom 0\noom_kill 0\noom_group_kill 0\n', 'memory.current':'0', 'memory.stat':'file 0\nshmem 0\n'})
        create_json(self.run / 'resource-baseline.json', dict(slice=scope))
        row = dict(at=now(), invocationId=invocation_id, unit=scope, slice=scope,
            candidateHead=self.git(self.worker, 'rev-parse', 'HEAD'), candidateTree=self.tree, candidateStatus='',
            integrationHead=self.git(self.main, 'rev-parse', 'HEAD'), integrationTree=self.git(self.main, 'rev-parse', 'HEAD^{tree}'), integrationStatus='',
            archiveSHA=self.reviewed, refs=dict(line.split(' ', 1)[::-1] for line in self.git(self.main, 'for-each-ref', '--format=%(objectname) %(refname)').splitlines()),
            maintenance=dict(main=os.path.realpath(self.main), worktrees=[
                {'path': os.path.realpath(path), 'gc.auto': dict(exitCode=0, value='0'), 'maintenance.auto': dict(exitCode=0, value='false')}
                for path in (self.main, self.worker)], scheduled=dict(repos=[], timers=[], cron=[], unread=[])),
            guard=dict(hostAvailableBytes=24*1024**3, hostLowSeconds=0, observationGapSeconds=0,
                storage=dict(journal=dict(exitCode=1), counters=dict(stdout='fixture')), expectedStorageCounters='fixture', docker=[], ownedScratch=[]))
        (self.run / 'resource-progress.jsonl').write_text(json.dumps(row)+'\n')
        (self.run / 'integrity-progress.jsonl').write_text(json.dumps(dict(stage='terminal', **integrity))+'\n')
        (self.run / 'triage-evidence').mkdir()
        create_json(self.run / 'triage-evidence/full.json', dict(success=True, numTotalTests=5, numPassedTests=5, numFailedTests=0, numFailedTestSuites=0))
        return invocation

    def test_real_script_fast_forward_keeps_nonempty_frozen_provenance_valid(self):
        import time
        from concurrent.futures import ThreadPoolExecutor
        prepared = self.tooling_fixture()
        marker, release = self.root / 'merge-prepared', self.root / 'merge-release'
        hook = self.main / '.git/hooks/reference-transaction'
        hook.write_text('#!/bin/sh\nif [ "$1" = prepared ]; then while read -r old new ref; do if [ "$ref" = refs/heads/feature ]; then touch "' + str(marker) + '"; while [ ! -f "' + str(release) + '" ]; do sleep 0.01; done; fi; done; fi\n')
        hook.chmod(0o755)
        lock = json.loads((self.run / 'prepared.json').read_text())['landingLock']
        environment = {**os.environ, 'MAIN':str(self.main), 'EP_ORCH':str(self.orch), 'FEATURE':'feature', 'LAND_EXPECTED_BASE':self.base,
            'LAND_OBSERVATION_LOCK':lock['path'], 'LAND_OBSERVATION_LOCK_ID':str(lock['device'])+':'+str(lock['inode'])}
        monitor = module('gate_monitor')
        process = subprocess.Popen(['bash', str(HERE / 'land.sh'), prepared['SQUASHED'], str(self.worker)], env=environment, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        child, communicated = None, False
        try:
            deadline = time.monotonic()+10
            while not marker.exists() and process.poll() is None and time.monotonic()<deadline:
                time.sleep(0.01)
            self.assertTrue(marker.exists(), 'real Git reference transaction never reached the controlled FF')
            self.assertNotEqual(self.git(self.main, 'status', '--porcelain'), '', 'fixture must expose Git’s non-atomic worktree/index transition')
            with ThreadPoolExecutor(max_workers=1) as pool:
                reading = pool.submit(self.core.preflight, 'monitor', values=self.v)
                time.sleep(0.1)
                self.assertFalse(reading.done(), 'observer read the partial Git transition without the shared lock')
                child = subprocess.Popen([sys.executable, '-B', str(self.run / 'operator-runtime/gate_monitor.py'), '--integrity-worker'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
                release.touch()
                output = process.communicate(timeout=15)[0]
                communicated = True
                self.assertEqual(process.returncode, 0, output)
                self.assertTrue(reading.result(timeout=15))
            child.wait(timeout=30)
            integrity = monitor.read_integrity(child, {**self.core.env(), 'BUNDLE':str(self.run / 'operator-runtime')})
            self.assertTrue(integrity['passed'])
            self.assertEqual([row['phase'] for row in integrity['phases']], ['preflight','authorization','control','snapshot'])
            self.terminal_fixture(prepared, integrity)
            result = self.operator.collect(self.v)
            self.assertTrue(result['passed'], result)
            self.assertTrue(self.operator.complete(self.v)['passed'])
            self.assertFalse((self.main / 'scripts/orchestration/declarations.d.ts').exists())
        finally:
            release.touch(exist_ok=True)
            if process.poll() is None:
                process.terminate()
            if not communicated:
                process.communicate(timeout=10)
            monitor.stop_integrity(child)

    def test_real_landing_rejects_external_tamper_and_unreviewed_tree(self):
        prepared = self.tooling_fixture()
        self.git(self.main, 'merge', '--ff-only', prepared['SQUASHED'])
        wrapper = self.orch / 'bounded.sh'
        before = wrapper.read_bytes();wrapper.write_text('# tampered wrapper\n')
        with self.assertRaisesRegex(RuntimeError, 'changed'):
            self.core.snapshot(self.v)
        wrapper.write_bytes(before)
        frozen = self.run / 'base-runtime/admission.sh'
        original_mode = frozen.stat().st_mode & 0o777
        frozen.chmod(0o755)
        with self.assertRaisesRegex(RuntimeError, 'Frozen base runtime mode changed'):
            self.core.snapshot(self.v)
        frozen.chmod(original_mode)
        (self.main / 'unreviewed').write_text('wrong tree\n')
        self.git(self.main, 'add', '.')
        self.git(self.main, 'commit', '-qm', 'unreviewed tree')
        integrity = module('gate_monitor').run_integrity_checks(self.core.env())
        self.assertFalse(integrity['passed'])
        self.assertIn('Integration changed', integrity['error'])

    def test_one_periodic_integrity_pass_runs_each_complete_authority_once(self):
        from unittest.mock import patch
        self.prepare_commit();self.authorize_fixture()
        monitor = module('gate_monitor')
        with patch('gate_core.authorization', wraps=__import__('gate_core').authorization) as auth, \
             patch.object(monitor, 'execution_control', wraps=monitor.execution_control) as control, \
             patch.object(monitor, 'snapshot', wraps=monitor.snapshot) as frozen:
            self.assertTrue(monitor.run_integrity_checks(self.core.env())['passed'])
        self.assertEqual((auth.call_count, control.call_count, frozen.call_count), (1,1,1))

    def update_fixture_config(self, config):
        from workflow_evidence import reference
        self.config.write_text(json.dumps(config))
        prepared_path = self.run / 'prepared.json'
        prepared = json.loads(prepared_path.read_text());prepared['config'] = reference(self.config)
        prepared_path.write_text(json.dumps(prepared))

    @recorder_session()
    def test_operator_verifies_applicable_original_validation_receipts(self):
        from workflow_evidence import reference
        self.prepare_commit();self.authorize_fixture()
        installed = self.worker / 'node_modules/.pnpm/lock.yaml'
        installed.parent.mkdir(parents=True);installed.write_text('installed fixture\n')
        cap = self.orch / 'capped.sh';cap.write_text('#!/bin/sh\nexec "$@"\n');cap.chmod(0o755)
        config = json.loads(self.config.read_text())
        plan_path = Path(config['validation']['plan']['path'])
        plan = json.loads(plan_path.read_text());plan['checks'] = {name:dict(argv=['pnpm','-s','typecheck'],inputs=[],impact='Fixture type contract') for name in ('types', 'types-again')}
        plan_path.write_text(json.dumps(plan))
        config['validation']['plan'] = reference(plan_path)
        self.update_fixture_config(config)
        with self.assertRaisesRegex(RuntimeError, 'Every planned reuse check'):
            self.core.preflight('submit', values=self.v)
        result = self.orch / 'actual-check'
        module('validation').run(str(plan_path), 'types', str(result))
        config['validation']['receipts']['types'] = reference(result / 'receipt.json')
        second = self.orch / 'second-check'
        module('validation').run(str(plan_path), 'types-again', str(second))
        config['validation']['receipts']['types-again'] = reference(second / 'receipt.json')
        self.update_fixture_config(config)
        from unittest.mock import patch
        import validation
        with patch('validation.shared_context', wraps=validation.shared_context) as contexts:
            self.assertTrue(self.core.authorization(self.v, full_validation=True))
            self.assertTrue(self.core.preflight('submit', values=self.v))
            self.assertTrue(self.core.preflight('complete', values=self.v))
            self.assertEqual(contexts.call_count, 3, 'one shared context per full boundary, not per receipt')
        with patch('validation.shared_context', wraps=validation.shared_context) as contexts:
            self.assertTrue(module('gate_monitor').run_integrity_checks(self.core.env())['passed'])
            self.assertEqual(contexts.call_count, 0, 'periodic proof must not reconstruct author contexts')
        installed.write_text('changed dependency\n')
        with self.assertRaisesRegex(RuntimeError, 'dependencies'):
            self.core.preflight('complete', values=self.v)
        installed.write_text('installed fixture\n')
        frozen = self.orch / 'frozen-verifier';frozen.mkdir()
        import shutil
        for name in ('validation.py','workflow_evidence.py'):
            shutil.copyfile(HERE / name, frozen / name)
        verified = subprocess.run([sys.executable,'-B',str(frozen / 'validation.py'),'verify',str(plan_path),'types',str(result / 'receipt.json')],capture_output=True,text=True)
        self.assertEqual(verified.returncode, 0, verified.stderr)
        receipt = result / 'receipt.json'
        altered = json.loads(receipt.read_text());altered['context']['impact'] = 'invented pass'
        receipt.write_text(json.dumps(altered))
        config['validation']['receipts']['types'] = reference(receipt)
        self.update_fixture_config(config)
        with self.assertRaisesRegex(RuntimeError, 'original attempt'):
            self.core.preflight('submit', values=self.v)
        self.assertFalse(module('gate_monitor').run_integrity_checks(self.core.env())['passed'])
        self.assertFalse((self.run / 'submission-claim.json').exists())

    def test_review_must_cross_declared_author_rather_than_operator_identity(self):
        from workflow_evidence import reference
        self.prepare_commit();self.authorize_fixture()
        config = json.loads(self.config.read_text())
        author = self.orch / 'actual-author.json'
        author.write_text(json.dumps(dict(taskId='different-author-task',childRunId='different-author-run',providerInstanceId='claudeAgent',model='claude-opus-5-5',options=dict(effort='xhigh',fastMode=False))))
        config['author'] = reference(author)
        self.update_fixture_config(config)
        with self.assertRaisesRegex(RuntimeError, 'actual author model'):
            self.core.authorization(self.v)

    def test_missing_observation_or_collection_refuses_before_actual_launch(self):
        for phase in ('observe','collect','checked-land'):
            with self.subTest(phase=phase):
                if not (self.run / 'mapping.json').exists():
                    self.prepare_commit();self.authorize_fixture()
                config = json.loads(self.config.read_text())
                config['phases'] = ['prepare','submit','observe','collect','complete','checked-land']
                config['phases'].remove(phase)
                self.update_fixture_config(config)
                with self.assertRaisesRegex(RuntimeError, 'Submission requires'):
                    self.operator.run(self.v, resume=True)
                self.assertFalse((self.run / 'submission-claim.json').exists())

    def test_review_report_tamper_and_relabelled_model_are_rejected(self):
        from workflow_evidence import reference
        self.prepare_commit()
        self.authorize_fixture()
        self.assertTrue(self.core.authorization(self.v))
        config = json.loads(self.config.read_text())
        report = Path(config['reviews']['standards']['report']['path'])
        report.write_text('Changed report\n')
        with self.assertRaisesRegex(RuntimeError, 'changed'):
            self.core.authorization(self.v)
        config['reviews']['standards']['report'] = reference(report)
        task = Path(config['reviews']['standards']['task']['path'])
        actual = json.loads(task.read_text())
        actual['model'] = 'gpt-6-astra'
        task.write_text(json.dumps(actual))
        config['reviews']['standards']['task'] = reference(task)
        self.config.write_text(json.dumps(config))
        with self.assertRaisesRegex(RuntimeError, 'Reviewer identity/options mismatch'):
            self.core.authorization(self.v)

    def submitted_argv(self):
        import io
        invocation_id = 'fixture-20261027-010203-abcdef'
        log = str(self.orch / 'logs' / ('bounded-' + invocation_id + '.log'))
        class ReturnedLaunch:
            stdout = io.StringIO('unit: ep-fresh-' + invocation_id + '; log: ' + log + '; id: ' + invocation_id + '\n')
            def wait(self):
                return 0
        launched = []
        self.operator.submit(self.v, launch=lambda argv, **kwargs: launched.append(argv) or ReturnedLaunch())
        claim = json.loads((self.run / 'submission-claim.json').read_text())
        self.assertEqual(claim['argv'], launched[0])
        return claim

    def todays_argv(self):
        lock = json.loads((self.run / 'prepared.json').read_text())['landingLock']
        return [str(self.orch / 'bounded.sh'), '--detach', 'fixture', 'gate', '/usr/bin/env',
                'MAIN=' + str(self.main), 'EP_ORCH=' + str(self.orch), 'EP_REPO=' + str(self.worker), 'FEATURE=feature',
                'LAND_QUEUE_SNAPSHOT=' + self.v['SNAP'], 'LAND_OBSERVATION_LOCK=' + str(self.run / 'landing.lock'),
                'LAND_OBSERVATION_LOCK_ID=%d:%d' % (lock['device'], lock['inode']),
                'TRIAGE_EVIDENCE=' + str(self.run) + '/triage-evidence', 'GATE_SCRATCH_WORKTREES=' + str(self.run) + '/scratch-worktrees.txt',
                self.v['SNAP'] + '/land-queue.sh', 'implementation:' + str(self.worker)]

    def remote_config(self, mode='replace', mutate=None):
        rc = remote_fixtures()
        rc.install(self.worker)
        self.addCleanup(rc.writable, self.root)
        self.remote_runs = getattr(self, 'remote_runs', 0) + 1
        path, sha256 = rc.publish(self.orch, self.worker, self.base, 'fixture-20261030-120000-%06x' % self.remote_runs, mutate)
        config = json.loads(self.config.read_text())
        config['remoteChecks'] = dict(path=str(path), sha256=sha256, mode=mode)
        self.update_fixture_config(config)
        return config['remoteChecks']

    def test_claim_argv_without_remote_checks_is_byte_identical_to_today(self):
        self.prepare_commit()
        self.authorize_fixture()
        claim = self.submitted_argv()
        self.assertEqual(claim['argv'], self.todays_argv())
        self.assertEqual(set(claim), {'at', 'argv', 'controls', 'candidate', 'label', 'attempt', 'main', 'orch'})

    def test_claim_argv_with_a_gate_time_file_adds_exactly_its_two_bindings(self):
        # gate-run.py's gate.json names the file it writes when resume starts, which cur-land.sh checks before land.sh,
        # and the attempt's wait ledger, where the queue records its start and its waits (paths.sh gate_wait).
        self.prepare_commit()
        self.authorize_fixture()
        config = json.loads(self.config.read_text())
        config['gateTime'] = dict(path=str(self.root / 'inputs/gate-time.json'), waits=str(self.root / 'attempt/gate-waits.tsv'))
        self.update_fixture_config(config)
        expected = self.todays_argv()
        expected[-2:-2] = ['LAND_GATE_TIME=' + str(self.root / 'inputs/gate-time.json'), 'LAND_GATE_WAITS=' + str(self.root / 'attempt/gate-waits.tsv')]
        self.assertEqual(self.submitted_argv()['argv'], expected)

    def test_claim_argv_with_remote_checks_adds_exactly_the_four_bindings(self):
        self.prepare_commit()
        self.authorize_fixture()
        for mode in ('replace', 'compare'):
            remote = self.remote_config(mode)
            self.assertTrue(self.core.authorization(self.v))
        expected = self.todays_argv()
        expected[-2:-2] = ['LAND_REMOTE_CHECKS=' + remote['path'], 'LAND_REMOTE_CHECKS_SHA256=' + remote['sha256'],
                           'LAND_REMOTE_CHECKS_MODE=compare', 'LAND_REMOTE_EVIDENCE=' + str(self.run) + '/remote-evidence']
        self.assertEqual(self.submitted_argv()['argv'], expected)

    def submitted_gate_cap(self, mode):
        """The gate cap the claim records and the launch hands bounded.sh, for one gate mode."""
        import io
        self.prepare_commit()
        self.authorize_fixture()
        if mode != 'local':
            self.remote_config(mode)
            self.assertTrue(self.core.authorization(self.v))
        invocation_id = 'fixture-20261027-010203-abcdef'
        log = str(self.orch / 'logs' / ('bounded-' + invocation_id + '.log'))
        class ReturnedLaunch:
            stdout = io.StringIO('unit: ep-fresh-' + invocation_id + '; log: ' + log + '; id: ' + invocation_id + '\n')
            def wait(self):
                return 0
        environments = []
        self.operator.submit(self.v, launch=lambda argv, **kwargs: environments.append(kwargs['env']) or ReturnedLaunch())
        claim = json.loads((self.run / 'submission-claim.json').read_text())
        self.assertEqual(environments[0]['BOUNDED_GATE_MEMORY_MAX'], claim['controls']['BOUNDED_GATE_MEMORY_MAX'])
        return claim['controls']['BOUNDED_GATE_MEMORY_MAX']

    def test_a_local_gate_launches_at_the_full_suite_cap(self):
        self.assertEqual(self.submitted_gate_cap('local'), '15G')

    def test_a_compare_gate_launches_at_the_full_suite_cap(self):
        self.assertEqual(self.submitted_gate_cap('compare'), '15G')

    def test_a_replace_gate_launches_at_the_replace_cap(self):
        self.assertEqual(self.submitted_gate_cap('replace'), '10G')

    def test_an_ambient_gate_cap_is_an_injected_override(self):
        os.environ['BOUNDED_GATE_MEMORY_MAX'] = '10G'
        self.addCleanup(os.environ.pop, 'BOUNDED_GATE_MEMORY_MAX', None)
        with self.assertRaisesRegex(RuntimeError, 'Injected resource/runtime override: BOUNDED_GATE_MEMORY_MAX'):
            self.core.reject_overrides()

    def test_stale_or_invalid_remote_checks_refuse_at_prepare_and_submit(self):
        self.prepare_commit()
        self.authorize_fixture()
        for reason, mutate, mode in (('Remote tree mismatch', lambda m, d: m['source'].update(tree='0' * 40), 'replace'),
                                     ('Remote base mismatch', lambda m, d: remote_fixtures().retrail(m['source'], **{'Gate-Base': m['source']['tree']}), 'replace'),
                                     ('Gate commit has parents', lambda m, d: m['source'].update(parents=[self.base]), 'replace'),
                                     ('Remote command failed: suite', lambda m, d: m['commands'][3].update(exitCode=1), 'replace'),
                                     ('Unknown remoteChecks mode', None, 'skip')):
            with self.subTest(reason=reason):
                self.remote_config(mode, mutate)
                with self.assertRaisesRegex(RuntimeError, reason):
                    self.core.authorization(self.v, full_validation=True)
                with self.assertRaisesRegex(RuntimeError, reason):
                    self.operator.prepare(self.v)
                with self.assertRaisesRegex(RuntimeError, reason):
                    self.operator.submit(self.v, launch=lambda *args, **kwargs: self.fail('launched'))
                self.assertFalse((self.run / 'submission-claim.json').exists())
        remote = self.remote_config('replace')
        config = json.loads(self.config.read_text())
        config['remoteChecks']['sha256'] = '0' * 64
        self.update_fixture_config(config)
        with self.assertRaisesRegex(RuntimeError, 'Remote manifest hash mismatch'):
            self.core.authorization(self.v)
        self.assertTrue(remote)

    def remote_terminal(self, mode, verify=True, compare=True, audit='passed'):
        """A landed candidate whose queue verified the remote manifest and then compared it (compare)
        or ran the host audits (replace; audit is the listed test's status there, None for no run)."""
        import shutil
        prepared = self.tooling_fixture()
        remote = self.remote_config(mode) if mode else None
        self.git(self.main, 'merge', '--ff-only', prepared['SQUASHED'])
        integrity = module('gate_monitor').run_integrity_checks(self.core.env())
        self.assertTrue(integrity['passed'], integrity)
        self.terminal_fixture(prepared, integrity)
        if not mode:
            return prepared, remote
        shutil.rmtree(self.run / 'triage-evidence')
        environment = {**os.environ, 'EP_ORCH': str(self.orch)}
        if verify:
            subprocess.run([sys.executable, '-B', str(HERE / 'remote_checks.py'), 'verify', remote['path'], remote['sha256'],
                            str(self.worker), self.base, str(self.run / 'remote-evidence')], check=True, env=environment, capture_output=True)
        if mode == 'compare':
            (self.run / 'triage-evidence').mkdir()
            local = self.run / 'triage-evidence/full.json'
            create_json(local, remote_fixtures().report(root='/gate'))
            if compare:
                subprocess.run([sys.executable, '-B', str(HERE / 'remote_checks.py'), 'compare', remote['path'], remote['sha256'],
                                str(local), str(self.worker / 'scripts/orchestration/host-audits.json'), str(self.run / 'remote-evidence')],
                               check=True, env=environment, capture_output=True)
        if mode == 'replace' and verify and audit:
            self.host_audit(remote, audit, environment)
        return prepared, remote

    def host_audit(self, remote, status, environment):
        """What host-audits.sh leaves in remote-evidence: the list, the host run's report and the verdict."""
        rc = remote_fixtures()
        evidence = self.run / 'remote-evidence'
        listed = evidence / 'host-audits-list.json'
        listed.write_bytes((self.worker / 'scripts/orchestration/host-audits.json').read_bytes())
        value = rc.report(files=(rc.AUDITED[0],), root='/gate/ep-gate-audits', skipped=(rc.AUDITED[0],) if status == 'skipped' else ())
        create_json(evidence / 'host-audits-report.json', value)
        subprocess.run([sys.executable, '-B', str(HERE / 'remote_checks.py'), 'audit', remote['path'], remote['sha256'], str(listed),
                        str(evidence / 'host-audits-report.json'), '/gate/ep-gate-audits', '0', str(evidence)],
                       env=environment, capture_output=True)

    def test_collect_without_remote_checks_keeps_todays_result_fields_and_scope(self):
        self.remote_terminal(None)
        result = self.operator.collect(self.v)
        self.assertTrue(result['passed'], result)
        self.assertEqual(set(result), {'at', 'passed', 'checks', 'errors', 'invocation', 'evidence', 'cleanup', 'timing'})
        self.assertFalse([name for name in result['checks'] if name.startswith('remote')])
        self.operator.complete(self.v)
        self.assertEqual(json.loads((self.run / 'completion.json').read_text())['scope'],
                         'Authorized strict local queue and checked completion only; no Cloud/GitHub/promotion qualification')

    def test_a_floor_stop_after_landing_fails_collection_and_records_main_at_the_candidate(self):
        """land.sh is the queue's last step inside the monitored unit (cur-land.sh), so the monitor's in-run floor
        stop can still write stop-reason.json after MAIN moved and before or at the receipt (run_monitor_loop).
        Collection then fails on noStoppedAttempt while checkedLanding records what Git shows, and nothing completes."""
        prepared, _ = self.remote_terminal(None)
        create_json(self.run / 'stop-reason.json', dict(at='fixture', violations=[dict(hostBelow6GiBSeconds=5.0)], invocation={}))
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertEqual((result['checks']['checkedLanding'], result['checks']['noStoppedAttempt']), (True, False))
        self.assertEqual(self.git(self.main, 'rev-parse', 'HEAD'), prepared['SQUASHED'], 'the integration branch moved before the stop')
        with self.assertRaisesRegex(RuntimeError, 'Failed result cannot finalize'):
            self.operator.complete(self.v)
        self.assertFalse((self.run / 'completion.json').exists())

    def test_collect_in_replace_mode_takes_the_suite_from_the_verified_manifest(self):
        _, remote = self.remote_terminal('replace')
        result = self.operator.collect(self.v)
        self.assertTrue(result['passed'], result)
        self.assertTrue(result['checks']['remoteChecks'] and result['checks']['originalSuite'] and result['checks']['hostAudits'])
        self.assertNotIn('remoteComparison', result['checks'])
        record = self.run / 'remote-evidence/host-audits.json'
        self.assertEqual(result['suite'], dict(source='remote+host-audits', manifest=dict(path=remote['path'], sha256=remote['sha256']),
                                               hostAudits=dict(path=str(record), sha256=digest(record))))
        referenced = {Path(item['path']).name for item in result['evidence']}
        manifest = json.loads(Path(remote['path']).read_text())
        self.assertIn(dict(path=str(Path(remote['path']).parent / 'lint.log'), sha256=manifest['commands'][2]['log']['sha256']), result['evidence'])
        self.assertTrue({'manifest.json', 'full.json', 'install.log', 'typecheck.log', 'lint.log', 'suite.log',
                         'remote-verification.json', 'local-files.json', 'host-audits.json', 'host-audits-list.json',
                         'host-audits-report.json'} <= referenced, referenced)
        self.assertTrue(self.operator.complete(self.v)['passed'])
        scope = json.loads((self.run / 'completion.json').read_text())['scope']
        self.assertIn('remote heavy-check suite ' + remote['path'] + " (replace) plus the gate host's host audits", scope)

    def test_collect_in_replace_mode_accepts_a_listed_remote_skip(self):
        rc = remote_fixtures()
        def skip(m, d):
            rc.write_suite(m, d, skipped=(rc.AUDITED[0],))
        original = self.remote_config
        self.remote_config = lambda mode='replace', mutate=None: original(mode, skip)
        self.remote_terminal('replace')
        result = self.operator.collect(self.v)
        self.assertTrue(result['passed'], result)
        self.assertTrue(result['checks']['originalSuite'] and result['checks']['hostAudits'])

    def refused_host_audits(self, audit, reason):
        self.remote_terminal('replace', audit=audit)
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['hostAudits'])
        self.assertIn(reason, json.dumps(result['errors']))
        with self.assertRaisesRegex(RuntimeError, 'Failed result'):
            self.operator.complete(self.v)

    def test_collect_in_replace_mode_fails_without_the_host_audit_record(self):
        self.refused_host_audits(None, 'host-audits.json')

    def test_collect_in_replace_mode_fails_on_a_host_audit_skip(self):
        self.refused_host_audits('skipped', 'Remote host-audits.json did not pass for the configured manifest')
        record = json.loads((self.run / 'remote-evidence/host-audits.json').read_text())
        self.assertTrue(record['error'].startswith('Host-audit test not passed on the gate host: skipped'), record)

    def rejudged_host_audit(self, value):
        """Collection's errors after a passed host-audits.json is re-pointed at the report value."""
        self.remote_terminal('replace')
        evidence = self.run / 'remote-evidence'
        forged = evidence / 'forged-report.json'
        create_json(forged, value)
        record = json.loads((evidence / 'host-audits.json').read_text())
        self.assertIs(record['passed'], True)
        record['report'] = dict(path=str(forged), sha256=digest(forged))
        (evidence / 'host-audits.json').write_text(json.dumps(record))
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['hostAudits'])
        return json.dumps(result['errors'])

    def host_audit_report(self, **options):
        rc = remote_fixtures()
        return rc.report(files=(rc.AUDITED[0],), root='/gate/ep-gate-audits', **options)

    def test_collect_rejudges_a_passed_host_audit_record(self):
        rc = remote_fixtures()
        self.assertIn('Host-audit test not passed on the gate host: skipped',
                      self.rejudged_host_audit(self.host_audit_report(skipped=(rc.AUDITED[0],))))

    def test_collect_in_replace_mode_refuses_a_failed_host_audit_file_under_green_counters(self):
        self.assertIn('Host audit suite file not passed: tests/b.test.ts',
                      self.rejudged_host_audit(remote_fixtures().failed_file(self.host_audit_report())))

    def test_collect_in_replace_mode_refuses_failed_host_audit_suites(self):
        self.assertIn('Host audit suite was not all green', self.rejudged_host_audit(remote_fixtures().failed_suite(self.host_audit_report())))

    def rejudged_comparison(self, value):
        """Collection's errors after a passed remote-comparison.json is re-pointed at the local report value."""
        self.remote_terminal('compare')
        local = self.run / 'triage-evidence/full.json'
        local.write_text(json.dumps(value))
        path = self.run / 'remote-evidence/remote-comparison.json'
        record = json.loads(path.read_text())
        self.assertIs(record['passed'], True)
        record['local'] = dict(path=str(local), sha256=digest(local))
        path.write_text(json.dumps(record))
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['remoteComparison'])
        return json.dumps(result['errors'])

    def test_collect_in_compare_mode_refuses_a_failed_local_file_under_green_counters(self):
        rc = remote_fixtures()
        self.assertIn('Local suite file not passed: tests/b.test.ts', self.rejudged_comparison(rc.failed_file(rc.report(root='/gate'))))

    def test_collect_in_compare_mode_refuses_failed_local_suites(self):
        rc = remote_fixtures()
        self.assertIn('Local suite was not all green', self.rejudged_comparison(rc.failed_suite(rc.report(root='/gate'))))

    def test_collect_in_compare_mode_requires_the_local_suite_and_the_comparison(self):
        _, remote = self.remote_terminal('compare')
        result = self.operator.collect(self.v)
        self.assertTrue(result['passed'], result)
        self.assertTrue(result['checks']['remoteChecks'] and result['checks']['remoteComparison'])
        self.assertNotIn('hostAudits', result['checks'])
        self.assertEqual(result['suite']['source'], 'local+remote-compare')
        self.assertIn('remote-comparison.json', {Path(item['path']).name for item in result['evidence']})

    def test_collect_references_the_declared_remote_digests(self):
        _, remote = self.remote_terminal('replace')
        lint = Path(remote['path']).parent / 'lint.log'
        lint.chmod(0o644)
        lint.write_text('rewritten after the queue verified it\n')
        lint.chmod(0o444)
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['remoteEvidence'])
        self.assertNotIn(str(lint), {item['path'] for item in result['evidence']})

    # Host-audits receipt (speed-host-audits-parallel; owner 2026-11-07, item 3).
    def audits_receipt(self, name='fixture', mutation=''):
        """root's host-audits.sh --receipt for the worker's HEAD (the fixture's writer), pinned in gate.json."""
        import io
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            remote_fixtures().receipt_main(self.orch, self.main, self.worker, self.base, name, mutation)
        path, sha256 = printed.getvalue().split()
        config = json.loads(self.config.read_text())
        config['hostAuditsReceipt'] = dict(path=path, sha256=sha256)
        self.update_fixture_config(config)
        return config['hostAuditsReceipt']

    def receipt_terminal(self, verify=True, **receipt):
        """A landed replace candidate whose queue verified the receipt instead of running host-audits.sh."""
        _, remote = self.remote_terminal('replace', audit=None)
        receipt = self.audits_receipt(**receipt)
        if verify:
            subprocess.run([sys.executable, '-B', str(HERE / 'remote_checks.py'), 'verify-receipt', receipt['path'], receipt['sha256'],
                            remote['path'], remote['sha256'], str(self.worker), self.base, str(self.run / 'remote-evidence')],
                           check=True, env={**os.environ, 'EP_ORCH': str(self.orch), 'MAIN': str(self.main)}, capture_output=True)
        return remote, receipt

    def test_collect_with_a_host_audits_receipt_names_it_as_the_suite_source(self):
        remote, receipt = self.receipt_terminal()
        result = self.operator.collect(self.v)
        self.assertTrue(result['passed'], result)
        self.assertTrue(result['checks']['hostAudits'] and result['checks']['hostAuditsReceiptEvidence'])
        record = self.run / 'remote-evidence/host-audits-receipt.json'
        self.assertFalse((self.run / 'remote-evidence/host-audits.json').exists())
        self.assertEqual(result['suite'], dict(source='remote+host-audits-receipt', manifest=dict(path=remote['path'], sha256=remote['sha256']),
                                               hostAuditsReceipt=receipt, hostAudits=dict(path=str(record), sha256=digest(record))))
        self.assertIn(receipt, result['evidence'])
        self.assertTrue({'host-audits-receipt.json', 'host-audits-list.json', 'host-audits-report.json'}
                        <= {Path(item['path']).name for item in result['evidence']})
        self.assertTrue(self.operator.complete(self.v)['passed'])
        self.assertIn("(replace) plus the gate host's host audits from the receipt " + receipt['path'] + ' (run while CI ran)',
                      json.loads((self.run / 'completion.json').read_text())['scope'])

    def test_collect_with_a_receipt_fails_without_the_queues_receipt_verification(self):
        self.receipt_terminal(verify=False)
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['hostAudits'])
        self.assertIn('host-audits-receipt.json', json.dumps(result['errors']))

    def test_collect_reproves_the_receipt_with_mains_verifier(self):
        _, receipt = self.receipt_terminal()
        directory = Path(receipt['path']).parent
        directory.chmod(0o755)
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertIn('Host-audit receipt directory writable', json.dumps(result['errors']))

    def test_claim_argv_with_a_receipt_adds_exactly_its_two_bindings(self):
        self.prepare_commit()
        self.authorize_fixture()
        remote = self.remote_config('replace')
        receipt = self.audits_receipt()
        self.assertTrue(self.core.authorization(self.v))
        expected = self.todays_argv()
        expected[-2:-2] = ['LAND_REMOTE_CHECKS=' + remote['path'], 'LAND_REMOTE_CHECKS_SHA256=' + remote['sha256'],
                           'LAND_REMOTE_CHECKS_MODE=replace', 'LAND_REMOTE_EVIDENCE=' + str(self.run) + '/remote-evidence',
                           'LAND_HOST_AUDITS_RECEIPT=' + receipt['path'], 'LAND_HOST_AUDITS_RECEIPT_SHA256=' + receipt['sha256']]
        self.assertEqual(self.submitted_argv()['argv'], expected)

    def test_authorization_refuses_a_receipt_in_a_local_or_compare_gate_or_a_failed_one(self):
        self.prepare_commit()
        self.authorize_fixture()
        self.audits_receipt('local')
        with self.assertRaisesRegex(RuntimeError, 'A host-audits receipt needs remote checks in replace mode'):
            self.core.authorization(self.v)
        self.remote_config('compare')
        config = json.loads(self.config.read_text())
        self.assertIn('hostAuditsReceipt', config)
        with self.assertRaisesRegex(RuntimeError, 'A host-audits receipt needs remote checks in replace mode'):
            self.core.authorization(self.v)
        self.remote_config('replace')
        self.audits_receipt('failed', 'failed')
        with self.assertRaisesRegex(RuntimeError, 'Host-audit receipt verdict not passed'):
            self.core.authorization(self.v)
        with self.assertRaisesRegex(RuntimeError, 'Host-audit receipt verdict not passed'):
            self.operator.submit(self.v, launch=lambda *args, **kwargs: self.fail('launched'))
        self.audits_receipt('passing')
        self.assertTrue(self.core.authorization(self.v))

    def test_collect_fails_without_the_comparison_record(self):
        self.remote_terminal('compare', compare=False)
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['remoteComparison'])

    def test_collect_fails_without_the_queue_verification_record(self):
        self.remote_terminal('replace', verify=False)
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['remoteChecks'])
        with self.assertRaisesRegex(RuntimeError, 'Failed result'):
            self.operator.complete(self.v)

    def test_collect_fails_with_a_mismatched_verification_record(self):
        self.remote_terminal('replace', verify=False)
        (self.run / 'remote-evidence').mkdir()
        config = json.loads(self.config.read_text())
        create_json(self.run / 'remote-evidence/remote-verification.json', dict(passed=True,
            manifest=dict(path=config['remoteChecks']['path'], sha256=config['remoteChecks']['sha256']),
            candidate=self.reviewed, tree=self.tree, base=self.base))
        result = self.operator.collect(self.v)
        self.assertFalse(result['passed'])
        self.assertFalse(result['checks']['remoteChecks'])
        self.assertIn('does not bind this candidate', json.dumps(result['errors']))

    def test_phase_authorization_chains_once_and_stop_or_wrong_task_refuses(self):
        task = self.orch / 'task.json'
        task.write_text(json.dumps(dict(taskId='fixture-task', childRunId='fixture-run')))
        control = self.orch / 'control.json'
        value = dict(state='active', taskId='fixture-task', runId='fixture-run', reviewed=self.reviewed, tree=self.tree, base=self.base)
        control.write_text(json.dumps(value))
        self.config.write_text(json.dumps(dict(operator=dict(path=str(task)), control=str(control),
            phases=['prepare', 'submit', 'observe', 'collect', 'complete', 'checked-land'])))
        for phase in ('prepare', 'submit', 'observe', 'collect', 'complete'):
            self.assertEqual(self.core.execution_control(self.v, step=phase)['state'], 'active')
        for change in (dict(state='stopped'), dict(taskId='other'), dict(tree='0' * 40)):
            control.write_text(json.dumps({**value, **change}))
            with self.assertRaises(RuntimeError):
                self.core.execution_control(self.v, step='submit')
        control.write_text(json.dumps(value))
        config = json.loads(self.config.read_text())
        config['phases'].remove('checked-land')
        self.config.write_text(json.dumps(config))
        with self.assertRaisesRegex(RuntimeError, 'checked-land'):
            self.core.execution_control(self.v, step='submit')


TODAYS_SCOPE = 'Authorized strict local queue and checked completion only; no Cloud/GitHub/promotion qualification'


def two_windows(first, second):
    """The research note's file: two identical six-line windows that differ only in x."""
    window = 'c1\nc2\nc3\nx={}\nc4\nc5\nc6\n'
    return 'm\n' + window.format(first) + 'm\n' + window.format(second) + 't\n'


class ScratchCleanupTest(unittest.TestCase):
    """A stopped attempt removes the scratch checkouts it recorded (scratch-worktrees.txt: triage-failures.sh and
    host-audits.sh record each exact path before `git worktree add`), once its gate unit is terminal, on every stop
    path the operator takes: explicit cancel, any exception in `run`, and a pause. Only recorded paths beside MAIN
    named ep-gate-* are removed; a live unit or a live lane-lock group keeps its checkout (debt-9)."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    record_owned_fixture = GateTransitionTest.record_owned_fixture
    invocation_id = 'fixture-20261027-010203-abcdef'

    def stopped_fixture(self, terminal=True):
        """A claimed attempt whose owned unit was stopped; terminal when its canonical receipt exists."""
        prepared = self.prepare_commit()
        self.authorize_fixture()
        invocation = dict(id=self.invocation_id, unit='ep-fresh-' + self.invocation_id,
                          log=str(self.orch / 'logs' / ('bounded-' + self.invocation_id + '.log')), candidate=prepared['SQUASHED'])
        create_json(self.run / 'submission.json', invocation)
        create_json(self.run / 'submit-result.json', dict(exitCode=0, at='fixture', elapsedSeconds=1, identities=1))
        self.record_owned_fixture(invocation)
        if terminal:
            self.end_unit()
        return prepared

    def end_unit(self):
        bounded = self.orch / 'bounded' / self.invocation_id
        bounded.mkdir(parents=True, exist_ok=True)
        create_json(bounded / 'receipt.json', dict(id=self.invocation_id, unit='ep-fresh-' + self.invocation_id,
                                                   log=str(self.orch / 'logs' / ('bounded-' + self.invocation_id + '.log')),
                                                   outcome='killed', exitCode=143))

    def checkout(self, name, add=True, record=True):
        """A scratch checkout as the queue makes one: the exact path recorded first, then `git worktree add`."""
        path = Path(os.path.realpath(self.root)) / name
        if record:
            with (self.run / 'scratch-worktrees.txt').open('a') as output:
                output.write(str(path) + '\n')
        if add:
            self.git(self.worker, 'worktree', 'add', '-q', '--detach', str(path), 'HEAD')
            (path / 'node_modules').mkdir()
            (path / 'node_modules/installed.js').write_text('fixture install\n')
        else:
            path.mkdir()
        return path

    def listed(self):
        return {os.path.realpath(line.split(' ', 1)[1]) for line in self.git(self.main, 'worktree', 'list', '--porcelain').splitlines()
                if line.startswith('worktree ')}

    def assert_gone(self, *paths):
        for path in paths:
            self.assertFalse(os.path.lexists(path), str(path) + ' is still on disk')
            self.assertNotIn(str(path), self.listed(), str(path) + ' is still in git worktree list')

    def assert_kept(self, *paths):
        for path in paths:
            self.assertTrue(path.is_dir(), str(path) + ' was removed')

    def rows(self):
        path = self.run / 'scratch-cleanup.jsonl'
        return [json.loads(line) for line in path.read_text().splitlines()] if path.is_file() else []

    def test_cancel_after_the_unit_ended_removes_only_the_recorded_scratch_checkouts(self):
        self.stopped_fixture()
        triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
        audits = self.checkout('ep-gate-audits-worker-20261110-010203-GhIjKl')
        foreign = self.checkout('ep-gate-worker-20261109-000000-other', record=False)  # another attempt's: never guessed
        self.operator.cancel(self.v)
        self.assert_gone(triage, audits)
        self.assert_kept(foreign, self.worker, self.main)
        self.assertIn(str(foreign), self.listed())
        row = self.rows()[-1]
        self.assertEqual(row['recorded'], sorted([str(triage), str(audits)]))
        self.assertEqual({item['path']: item['state'] for item in row['paths']}, {str(triage): 'removed', str(audits): 'removed'})
        self.assertTrue((self.run / 'result.json').is_file(), 'cancel still collects the terminal invocation')

    def test_any_exception_in_run_after_the_unit_ended_removes_the_scratch(self):
        """The observer's stop (its collection failed) and an exception before collection both end in run's except path."""
        for collected in (True, False):
            with self.subTest(collected=collected):
                self.tearDown()
                self.setUp()
                self.stopped_fixture()
                triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
                capped = self.orch / 'capped.sh'  # the observer fails (observer-failure.json) with the unit already ended
                capped.write_text('#!/bin/sh\nexit 9\n')
                capped.chmod(0o755)
                if collected:
                    create_json(self.run / 'stop-reason.json', dict(at='fixture', violations=[dict(protectedRef='refs/heads/x')], invocation={}))
                    create_json(self.run / 'result.json', dict(passed=False, checks=dict(noStoppedAttempt=False), errors=[], evidence=[]))
                with self.assertRaises(RuntimeError):
                    self.operator.run(self.v, resume=True)
                self.assert_gone(triage)
                self.assertTrue((self.run / 'result.json').is_file())

    def test_a_pause_after_the_unit_ended_collects_and_removes_the_scratch(self):
        self.stopped_fixture()
        triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
        with mock.patch.object(self.operator, 'submission', side_effect=self.operator.PauseRequested('observe', 'Execution stopped')):
            self.operator.run(self.v, resume=True)
        self.assert_gone(triage)

    def test_a_live_unit_keeps_its_scratch_until_it_ends(self):
        previous_path = os.environ['PATH']
        binary = self.root / 'bin'
        binary.mkdir()
        (binary / 'systemctl').write_text('#!/bin/sh\nexit 0\n')
        (binary / 'systemctl').chmod(0o755)
        os.environ['PATH'] = str(binary) + ':' + previous_path
        try:
            self.stopped_fixture(terminal=False)
            triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
            self.assertEqual(self.operator.cancel(self.v), dict(cancelled=True))
            self.assert_kept(triage)
            self.assertEqual(self.rows(), [], 'nothing is removed while a process of the unit may still use it')
            self.end_unit()
            self.operator.cancel(self.v)
            self.assert_gone(triage)
        finally:
            os.environ['PATH'] = previous_path

    def test_a_recorded_path_that_is_no_scratch_checkout_is_never_removed(self):
        self.stopped_fixture()
        nested = Path(os.path.realpath(self.root)) / 'deeper'
        nested.mkdir()
        elsewhere = nested / 'ep-gate-worker-20261110-010203-AbCdEf'
        elsewhere.mkdir()
        named = self.checkout('worker-copy', add=False)
        with (self.run / 'scratch-worktrees.txt').open('a') as output:
            output.write('\n'.join(str(path) for path in (self.main, self.worker, elsewhere)) + '\n')
        self.operator.cancel(self.v)
        self.assert_kept(self.main, self.worker, elsewhere, named)
        states = {item['path']: item for item in self.rows()[-1]['paths']}
        for path in (self.main, self.worker, elsewhere, named):
            self.assertEqual(states[os.path.realpath(path)]['state'], 'kept')
            self.assertIn('not a scratch checkout', states[os.path.realpath(path)]['reason'])

    def test_a_lane_locked_a_locked_a_half_made_and_a_vanished_checkout_are_all_removed(self):
        import shutil
        self.stopped_fixture()
        locked_files = self.checkout('ep-gate-worker-20261110-010203-AAAAAA')
        (locked_files / 'value').chmod(0)  # lane-lock.sh died before restoring the mode
        (locked_files / 'node_modules').chmod(0o555)  # a read-only installed directory
        mid_creation = self.checkout('ep-gate-worker-20261110-010203-BBBBBB')
        self.git(self.main, 'worktree', 'lock', '--reason', 'initializing', str(mid_creation))
        half_made = self.checkout('ep-gate-worker-20261110-010203-CCCCCC', add=False)  # mktemp ran, worktree add did not
        vanished = self.checkout('ep-gate-worker-20261110-010203-DDDDDD')
        shutil.rmtree(vanished)  # a prunable entry is left
        self.operator.cancel(self.v)
        self.assert_gone(locked_files, mid_creation, half_made, vanished)
        self.git(self.main, 'config', 'gc.auto', '0')
        self.git(self.main, 'config', 'maintenance.auto', 'false')
        retry = self.root / 'retry-attempt'
        retry.mkdir()
        # The host's schedulers are not this attempt's entries: a CI runner has no user bus for systemctl --user
        # (gate CI 42775473859), so they read as none here, as gate-run.test.py stubs them (fix r2).
        with mock.patch.object(self.core, 'maintenance_timers', return_value=[]), \
             mock.patch.object(self.core, 'maintenance_cron', return_value=[]):
            reading = self.core.maintenance_reading(str(self.main), str(retry))
        removed = {str(path) for path in (locked_files, mid_creation, half_made, vanished)}
        self.assertEqual([item for item in reading['worktrees'] if os.path.realpath(item['path']) in removed], [],
                         'no entry of the removed checkouts is left')
        self.assertEqual(self.core.maintenance_refusals(reading), [], "a retry finds no unresolved entry of this attempt")

    def test_a_live_lane_lock_group_keeps_its_checkout(self):
        self.stopped_fixture()
        triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
        (self.run / 'triage-evidence').mkdir()
        create_json(self.run / 'triage-evidence/lane-lock-full.json.active', dict(kind='lane-lock-active-v1', checkout=str(triage),
                    lockId='lane-lock-1-000000000000', lockPid=1, group=os.getpgrp(), files=[]))
        self.operator.cancel(self.v)
        self.assert_kept(triage)
        (item,) = self.rows()[-1]['paths']
        self.assertEqual(item['state'], 'kept')
        self.assertIn('lane-lock group %d is still live' % os.getpgrp(), item['reason'])

    def test_a_retry_after_the_stop_keeps_its_mapping_archive_and_evidence(self):
        import gate_config
        prepared = self.stopped_fixture()
        triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
        (self.run / 'triage-evidence').mkdir()
        create_json(self.run / 'triage-evidence/full.json', dict(success=False))
        before = {name: digest(self.run / name) for name in ('mapping.json', 'triage-evidence/full.json', 'scratch-worktrees.txt')}
        expected = gate_config.prepared_retry(self.run)
        self.operator.cancel(self.v)
        self.assert_gone(triage)
        self.assertEqual({name: digest(self.run / name) for name in before}, before)
        self.assertEqual(gate_config.prepared_retry(self.run), expected)
        self.assertEqual(expected['candidate'], prepared['SQUASHED'])
        self.assertEqual(self.git(self.main, 'rev-parse', self.archive), self.reviewed)
        self.assertEqual(self.git(self.main, 'rev-parse', prepared['SQUASHED'] + '^{commit}'), prepared['SQUASHED'])

    def stop_control(self):
        control = self.orch / 'control.json'
        value = json.loads(control.read_text())
        value['state'] = 'stopped'
        control.write_text(json.dumps(value))

    def unreadable_receipt(self):
        """A real collection failure (fix r1): collect() references the canonical receipt, which raises when it can't
        be read; the receipt still exists, so the unit is terminal."""
        receipt = self.orch / 'bounded' / self.invocation_id / 'receipt.json'
        receipt.chmod(0)

    def test_a_terminal_collection_under_a_stopped_control_removes_the_scratch(self):
        """run()'s terminal shortcut (PauseRequested or CollectorContextMismatch at the collect step) collects and
        returns; it is a stop path too (fix r1, spec #1)."""
        self.stopped_fixture()
        triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
        self.stop_control()
        result = self.operator.run(self.v, resume=True)
        self.assertFalse(result['passed'])
        self.assert_gone(triage)
        self.assertEqual(self.rows()[-1]['paths'], [dict(path=str(triage), state='removed')])

    def test_a_passed_terminal_collection_is_the_landing_path_and_removes_nothing(self):
        self.stopped_fixture()
        self.stop_control()
        with mock.patch.object(self.operator, 'collect', return_value=dict(passed=True)), \
             mock.patch.object(self.operator, 'remove_scratch', side_effect=AssertionError('removal on a landed gate')):
            self.assertEqual(self.operator.run(self.v, resume=True), dict(passed=True))

    def test_a_collection_that_raises_still_removes_the_scratch_and_keeps_its_error(self):
        """Every stop path removes the scratch even when collection itself raises, and reports the original error
        (fix r1, spec #2 and standards #1): cancel, the terminal shortcut under a stopped control, and run's except
        path after an observer failure, whose own collection error goes to recovery-error.json."""
        for path in ('cancel', 'stopped control', 'observer failure'):
            with self.subTest(path=path):
                self.tearDown()
                self.setUp()
                self.stopped_fixture()
                triage = self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
                self.unreadable_receipt()
                if path == 'cancel':
                    with self.assertRaises(PermissionError):
                        self.operator.cancel(self.v)
                elif path == 'stopped control':
                    self.stop_control()
                    with self.assertRaises(PermissionError):
                        self.operator.run(self.v, resume=True)
                else:
                    capped = self.orch / 'capped.sh'
                    capped.write_text('#!/bin/sh\nexit 9\n')
                    capped.chmod(0o755)
                    with self.assertRaisesRegex(RuntimeError, 'Observer failed'):
                        self.operator.run(self.v, resume=True)
                    self.assertIn('Permission denied', json.loads((self.run / 'recovery-error.json').read_text())['error'])
                self.assert_gone(triage)
                self.assertFalse((self.run / 'result.json').exists(), 'the failed collection wrote no result')

    def test_a_failing_removal_never_masks_the_collection_error(self):
        self.stopped_fixture()
        self.checkout('ep-gate-worker-20261110-010203-AbCdEf')
        self.unreadable_receipt()
        with mock.patch.object(self.operator, 'remove_scratch', side_effect=OSError('fixture removal failure')):
            with self.assertRaises(PermissionError):
                self.operator.cancel(self.v)
        self.assertEqual(self.rows()[-1]['error'], 'fixture removal failure')

    def test_a_landed_gate_leaves_its_scratch_to_the_queue(self):
        """Removal is a stop path only: a passed collection and completion never call it (the queue's own exit
        cleanup, triage-failures.sh and host-audits.sh, removes the checkout as it does today)."""
        self.stopped_fixture()
        create_json(self.run / 'result.json', dict(passed=True, checks=dict(fixture=True), errors=[], evidence=[]))
        with mock.patch.object(self.operator, 'complete', return_value=dict(passed=True)), \
             mock.patch.object(self.operator, 'remove_scratch', side_effect=AssertionError('removal on a landed gate')):
            self.assertEqual(self.operator.run(self.v, resume=True), dict(passed=True))


class RebaseProofTest(unittest.TestCase):
    """Reviews bound to an accepted commit carried to REVIEWED by a mechanical-rebase proof
    (owner decision 2026-10-31, item 1). Synthetic Git fixtures prove the contract only."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    terminal_fixture, remote_config, remote_terminal = (GateTransitionTest.terminal_fixture, GateTransitionTest.remote_config,
                                                        GateTransitionTest.remote_terminal)
    host_audit = GateTransitionTest.host_audit

    def commit(self, root, files, message):
        for name, text in files.items():
            (Path(root) / name).write_text(text)
            self.git(root, 'add', name)
        self.git(root, 'commit', '-qm', message)

    def accept(self):
        """The reviewed chain on today's base becomes the accepted commit."""
        self.old_base, self.accepted, self.accepted_tree = self.base, self.reviewed, self.tree

    def rebind(self, prepared=False):
        """Point BASE/REVIEWED/TREE, control and config at the current integration and worker heads."""
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.reviewed = self.git(self.worker, 'rev-parse', 'HEAD')
        self.tree = self.git(self.worker, 'rev-parse', 'HEAD^{tree}')
        self.v.update(BASE=self.base, REVIEWED=self.reviewed, TREE=self.tree)
        if prepared:
            self.prepare_commit()
        self.authorize_fixture(prepared)

    def rebase_fixture(self, prepared=False):
        """Accept the chain, advance feature with an unrelated file and rebase the worker onto it."""
        self.accept()
        self.commit(self.main, {'upstream': 'base movement\n'}, 'unrelated upstream change')
        self.git(self.worker, 'rebase', '-q', 'feature')
        self.rebind(prepared)

    def replay(self, onto, revisions):
        """Cherry-pick revisions onto an older commit in a throwaway detached worktree."""
        scratch = self.root / 'replay'
        self.git(self.main, 'worktree', 'add', '-q', '--detach', str(scratch), onto)
        try:
            self.git(scratch, 'cherry-pick', revisions)
            return self.git(scratch, 'rev-parse', 'HEAD')
        finally:
            self.git(self.main, 'worktree', 'remove', '--force', str(scratch))

    def tooling_fixture(self):
        """GateTransitionTest's prepared tooling candidate, rebased over an unrelated base movement and
        carried by a proof from the same commits on the old base. The spec review stays at REVIEWED."""
        old_base = self.base
        self.commit(self.main, {'upstream': 'base movement\n'}, 'unrelated upstream change')
        self.git(self.worker, 'rebase', '-q', 'feature')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.v.update(BASE=self.base)
        prepared = GateTransitionTest.tooling_fixture(self)
        self.old_base = old_base
        self.accepted = self.replay(old_base, self.base + '..' + self.reviewed)
        self.accepted_tree = self.git(self.main, 'rev-parse', self.accepted + '^{tree}')
        self.prove(spec='reviewed')
        return prepared

    def prove(self, standards='accepted', spec='accepted', drop=(), **fields):
        config = json.loads(self.config.read_text())
        proof = {**dict(oldBase=self.old_base, accepted=self.accepted, acceptedTree=self.accepted_tree), **fields}
        config['rebaseProof'] = {key: value for key, value in proof.items() if key not in drop}
        for axis, scope in (('standards', standards), ('spec', spec)):
            bound = dict(accepted=(self.accepted, self.accepted_tree), reviewed=(self.reviewed, self.tree)).get(scope, scope)
            config['reviews'][axis].update(commit=bound[0], tree=bound[1])
        self.write_config(config)
        return config

    def write_config(self, config):
        if (self.run / 'prepared.json').exists():
            self.update_fixture_config(config)
        else:
            self.config.write_text(json.dumps(config))

    def refuses(self, pattern):
        with self.assertRaisesRegex(RuntimeError, pattern):
            self.core.authorization(self.v)

    def cli(self, *args):
        result = subprocess.run([sys.executable, '-B', str(HERE / 'rebase-proof.py'), *map(str, args)], capture_output=True, text=True)
        self.assertEqual(result.stdout.count('\n'), 1, result.stdout + result.stderr)
        return result.returncode, json.loads(result.stdout)

    # (a) pass cases
    def test_reviews_at_the_accepted_commit_pass_with_a_mechanical_rebase(self):
        self.rebase_fixture()
        self.assertNotEqual((self.old_base, self.accepted), (self.base, self.reviewed))
        for standards, spec in (('accepted', 'accepted'), ('reviewed', 'accepted'), ('accepted', 'reviewed')):
            with self.subTest(standards=standards, spec=spec):
                self.prove(standards, spec)
                self.assertEqual(self.core.authorization(self.v)['rebaseProof']['accepted'], self.accepted)

    def test_proof_summary_names_both_chains(self):
        self.rebase_fixture()
        self.assertEqual(self.core.rebase_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed),
                         dict(oldBase=self.old_base, accepted=self.accepted, base=self.base, reviewed=self.reviewed, commits=2, paths=1))

    def test_every_periodic_integrity_pass_reverifies_the_proof(self):
        from unittest.mock import patch
        self.rebase_fixture(prepared=True)
        self.prove()
        monitor = module('gate_monitor')
        with patch('gate_core.rebase_proof', wraps=__import__('gate_core').rebase_proof) as proof:
            integrity = monitor.run_integrity_checks(self.core.env())
        self.assertTrue(integrity['passed'], integrity)
        self.assertEqual(proof.call_count, 1)
        self.prove(acceptedTree=self.tree)
        integrity = monitor.run_integrity_checks(self.core.env())
        self.assertEqual((integrity['passed'], integrity['phase']), (False, 'authorization'))
        self.assertIn('accepted tree mismatch', integrity['error'])

    # (b) unchanged default
    def test_without_a_proof_an_older_commit_review_keeps_todays_refusal(self):
        self.rebase_fixture()
        config = self.prove(spec='reviewed')
        del config['rebaseProof']
        self.write_config(config)
        with self.assertRaises(RuntimeError) as caught:
            self.core.authorization(self.v)
        self.assertEqual(str(caught.exception), 'Wrong reviewed scope: standards')

    def test_with_a_proof_a_review_at_any_other_commit_keeps_todays_refusal(self):
        self.rebase_fixture()
        other = self.git(self.worker, 'rev-parse', 'HEAD^')
        self.prove(spec=(other, self.git(self.worker, 'rev-parse', 'HEAD^^{tree}')))
        with self.assertRaises(RuntimeError) as caught:
            self.core.authorization(self.v)
        self.assertEqual(str(caught.exception), 'Wrong reviewed scope: spec')

    # (c) overlap with the base movement
    def test_a_slice_hunk_replayed_at_an_offset_refuses(self):
        self.commit(self.main, {'f': two_windows(1, 1)}, 'old base with two identical windows')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.commit(self.worker, {'f': two_windows(2, 1)}, 'fix the first window')
        self.commit(self.worker, {'s.txt': 'slice\n'}, 'add s')
        self.rebind()
        self.accept()
        self.commit(self.main, {'f': two_windows(2, 1)}, 'the same fix lands upstream')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        for commit in self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split():
            patch = subprocess.check_output(['git', '-C', self.worker, 'diff', '--no-ext-diff', '--no-textconv', commit + '^', commit])
            subprocess.run(['git', '-C', self.worker, 'apply', '--index'], input=patch, check=True, capture_output=True)
            self.git(self.worker, 'commit', '-q', '-C', commit)
        self.assertEqual((self.worker / 'f').read_text(), two_windows(2, 2), 'the replay must change the unreviewed second window')
        self.rebind()
        self.prove()
        self.refuses('Rebase proof commit delta differs')

    def test_a_clean_overlapping_rebase_refuses(self):
        lines = ['line %d\n' % number for number in range(1, 21)]
        self.commit(self.main, {'f': ''.join(lines)}, 'old base')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.commit(self.worker, {'f': ''.join(lines[:1] + ['slice\n'] + lines[2:])}, 'slice edits the top')
        self.rebind()
        self.accept()
        self.commit(self.main, {'f': ''.join(lines[:18] + ['upstream\n'] + lines[19:])}, 'upstream edits the bottom')
        self.git(self.worker, 'rebase', '-q', 'feature')
        self.rebind()
        self.assertEqual((self.worker / 'f').read_text().count('\n'), 20)
        self.prove()
        self.refuses('Rebase proof commit delta differs')

    # (d) commit changes
    def test_changed_added_or_dropped_commits_refuse(self):
        self.rebase_fixture()
        rebased = self.reviewed

        def amend_content():
            (self.worker / 'value').write_text('2\n')
            self.git(self.worker, 'commit', '-qa', '--amend', '--no-edit')
        cases = [('reworded', 'Rebase proof commit message differs', lambda: self.git(self.worker, 'commit', '-q', '--amend', '-m', 'reworded')),
                 ('amended', 'Rebase proof commit delta differs', amend_content),
                 ('added empty', 'Rebase proof commit count differs: 2 vs 3',
                  lambda: self.git(self.worker, 'commit', '-q', '--allow-empty', '-m', 'empty')),
                 ('dropped', 'Rebase proof commit count differs: 2 vs 1', lambda: self.git(self.worker, 'reset', '-q', '--hard', 'HEAD^'))]
        for name, pattern, change in cases:
            with self.subTest(name):
                self.git(self.worker, 'reset', '-q', '--hard', rebased)
                change()
                self.rebind()
                self.prove()
                self.refuses(pattern)

    # (e) base and chain shape
    def test_unmoved_or_unrelated_bases_and_nonlinear_chains_refuse(self):
        self.rebase_fixture()
        self.prove(oldBase=self.base)
        self.refuses('Rebase proof needs a moved base')
        side = self.git(self.main, 'commit-tree', self.old_base + '^{tree}', '-p', self.old_base, '-m', 'side branch')
        self.prove(oldBase=side)
        self.refuses('Rebase proof old base is not an ancestor of BASE')
        merge = self.git(self.worker, 'commit-tree', self.tree, '-p', self.reviewed, '-p', self.old_base, '-m', 'merge')
        self.git(self.worker, 'reset', '-q', '--hard', merge)
        self.rebind()
        self.prove()
        self.refuses('Rebase proof chain is empty or non-linear: ' + self.base + '..' + merge)
        self.git(self.worker, 'reset', '-q', '--hard', 'HEAD^1')
        self.rebind()
        self.accepted = self.git(self.worker, 'commit-tree', self.accepted_tree, '-p', self.accepted, '-p', self.old_base, '-m', 'merge')
        self.prove()
        self.refuses('Rebase proof chain is empty or non-linear: ' + self.old_base + '..' + self.accepted)
        self.accepted, self.accepted_tree = self.old_base, self.git(self.main, 'rev-parse', self.old_base + '^{tree}')
        self.prove()
        self.refuses('Rebase proof chain is empty or non-linear')

    # (f) bad proof fields
    def test_malformed_mismatched_missing_wrong_kind_or_unused_proofs_refuse(self):
        self.rebase_fixture()
        missing = 'deadbeef' * 5
        cases = [('tree mismatch', 'Rebase proof accepted tree mismatch', dict(acceptedTree=self.tree)),
                 ('missing accepted', 'Rebase proof object missing: ' + missing, dict(accepted=missing)),
                 ('missing old base', 'Rebase proof object missing: ' + missing, dict(oldBase=missing)),
                 ('short SHA', 'Invalid rebase proof', dict(accepted=self.accepted[:12])),
                 ('extra key', 'Invalid rebase proof', dict(newBase=self.base)),
                 ('missing key', 'Invalid rebase proof', dict(drop=('acceptedTree',))),
                 ('unused', 'Unused rebase proof', dict(standards='reviewed', spec='reviewed'))]
        for name, pattern, change in cases:
            with self.subTest(name):
                self.prove(**change)
                self.refuses(pattern)
        config = self.prove()
        config['rebaseProof'] = [config['rebaseProof']]
        self.write_config(config)
        self.refuses('Invalid rebase proof')
        config = self.prove()
        config['kind'] = 'curation'
        self.write_config(config)
        self.refuses('Rebase proof is supported for code gates only')

    # (g) completion scope
    def test_completion_scope_names_the_carried_reviews_only_with_a_proof(self):
        self.remote_terminal(None)
        self.assertTrue(self.operator.collect(self.v)['passed'])
        self.assertTrue(self.operator.complete(self.v)['passed'])
        self.assertEqual(json.loads((self.run / 'completion.json').read_text())['scope'], TODAYS_SCOPE + '; reviews accepted at ' +
                         self.accepted + ' on ' + self.old_base + ' carried by the mechanical-rebase proof')

    def test_completion_scope_composes_the_proof_with_remote_checks(self):
        _, remote = self.remote_terminal('replace')
        self.assertTrue(self.operator.collect(self.v)['passed'])
        self.assertTrue(self.operator.complete(self.v)['passed'])
        self.assertEqual(json.loads((self.run / 'completion.json').read_text())['scope'],
                         'Authorized strict local queue with the verified remote heavy-check suite ' + remote['path'] +
                         " (replace) plus the gate host's host audits and checked completion only; no Cloud/GitHub/promotion "
                         'qualification; reviews accepted at ' +
                         self.accepted + ' on ' + self.old_base + ' carried by the mechanical-rebase proof')

    # (h) CLI
    def test_cli_prints_the_gate_field_on_pass_and_the_reason_on_failure(self):
        self.rebase_fixture()
        self.assertTrue(os.access(HERE / 'rebase-proof.py', os.X_OK))
        code, result = self.cli(self.worker, self.old_base, self.accepted, self.base)
        proof = dict(oldBase=self.old_base, accepted=self.accepted, acceptedTree=self.accepted_tree)
        self.assertEqual((code, result), (0, dict(verdict='PASS', oldBase=self.old_base, accepted=self.accepted, base=self.base,
                                                  reviewed=self.reviewed, commits=2, paths=1, tree=self.tree, rebaseProof=proof)))
        self.assertEqual(self.git(self.worker, 'status', '--porcelain=v1', '--untracked-files=all'), '')
        config = self.prove()
        config['rebaseProof'] = result['rebaseProof']
        self.write_config(config)
        self.core.authorization(self.v)
        self.git(self.worker, 'commit', '-q', '--allow-empty', '-m', 'empty')
        code, result = self.cli(self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result), (1, dict(verdict='FAIL', reason='Rebase proof commit count differs: 2 vs 3')))
        code, result = self.cli('--head', self.reviewed, self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict'], result['reviewed']), (0, 'PASS', self.reviewed))

    def test_cli_refuses_a_dirty_worktree_short_shas_and_an_unrelated_head(self):
        self.rebase_fixture()
        (self.worker / 'untracked').write_text('not part of the reviewed head\n')
        code, result = self.cli(self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.assertIn('clean worktree', result['reason'])
        (self.worker / 'untracked').unlink()
        code, result = self.cli(self.worker, self.old_base[:12], self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.assertIn('Full Git SHA required', result['reason'])
        side = self.git(self.main, 'commit-tree', self.base + '^{tree}', '-p', self.base, '-m', 'side')
        code, result = self.cli(self.worker, self.old_base, self.accepted, side)
        self.assertEqual((code, result), (1, dict(verdict='FAIL', reason='HEAD does not descend from NEW_BASE')))



PROJECTION = 'scripts/catalog/scopes/campaign-mvp-v1.verification.json'
ROWS = [dict(key='pf1/a', verified=['x'])]
ASSESSMENTS, EVIDENCE = 'src/lib/catalog/data/attribution-assessments.json', 'src/lib/catalog/data/attribution-evidence.json'
SCOPES = 'scripts/catalog/scopes/campaign-mvp-v1'
MANIFEST = SCOPES + '.json'
OVERVIEW, PIN = 'docs/catalog-import/campaign-mvp-inventory.md', 'tests/catalog/launch-document.test.ts'
PIN_START = '  expect(JSON.parse(output)).toEqual({'
# regen-pin-arithmetic: the forms of a pinned integer sum, each with whether it is a sum and its value; the one table
# tests/prep-regen.test.ts also reads, so the proof's grammar and the pin writer's agree.
PIN_SUM_FORMS = json.loads((HERE / 'pin-sum-forms.json').read_text())['forms']


class RegeneratedRebaseProofTest(unittest.TestCase):
    """A code slice rebased by code-rebase.sh: its only overlap with the base movement was the verification
    projection, set aside in every replayed commit and regenerated, bindings only, as one final commit
    (code-regen). Synthetic Git fixtures with a hand-written projection prove the contract only."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    accept, rebind, prove, write_config, refuses, cli = (RebaseProofTest.accept, RebaseProofTest.rebind, RebaseProofTest.prove,
                                                          RebaseProofTest.write_config, RebaseProofTest.refuses, RebaseProofTest.cli)

    def write(self, root, files, rows=None, inputs=('a.txt', 'b.txt'), gate=None):
        """Write files and, with rows, the projection binding the inputs as they now are (and GATE); stage both."""
        for name, text in files.items():
            (Path(root) / name).parent.mkdir(parents=True, exist_ok=True)
            (Path(root) / name).write_bytes(text if isinstance(text, bytes) else text.encode())
            self.git(root, 'add', name)
        if rows is not None:
            path = Path(root) / PROJECTION
            path.parent.mkdir(parents=True, exist_ok=True)
            bound = {name: hashlib.sha256((Path(root) / name).read_bytes()).hexdigest() for name in inputs}
            binding = dict(inputs=bound, **(dict(gate=gate) if gate else {}))
            path.write_text(json.dumps(dict(version=1, scopeVersion='campaign-mvp-v1', binding=binding, rows=rows), indent=2) + '\n')
            self.git(root, 'add', PROJECTION)

    def commit(self, root, message):
        subprocess.run(['git', '-C', str(root), 'commit', '-q', '--cleanup=verbatim', '-F', '-'], input=message, check=True)

    def regenerate(self, rows=ROWS, files=None, message=None, inputs=('a.txt', 'b.txt'), gate=None):
        self.write(self.worker, files or {}, rows, inputs, gate)
        self.commit(self.worker, message or self.core.REGEN_MESSAGE)

    def replay(self):
        """code-rebase.sh's replay by plumbing: each accepted commit's delta outside the regenerated artifacts,
        dropping those left empty."""
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        for commit in self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split():
            patch = subprocess.check_output(['git', '-C', self.worker, 'diff', '--binary', commit + '^', commit, '--', '.',
                                             *(':(exclude)' + path for path in self.core.REGEN_PATHS)])
            if patch:
                subprocess.run(['git', '-C', self.worker, 'apply', '--index'], input=patch, check=True, capture_output=True)
                self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', commit)

    def regen_fixture(self, upstream=None, slice_rows=ROWS):
        """Old base with a projection; a four-commit slice (a.txt; s.txt with the projection; a.txt again; the
        projection alone); the base moves b.txt (and UPSTREAM) and regenerates; the slice is accepted on the old base."""
        self.write(self.main, {'a.txt': 'a1\n', 'b.txt': 'b1\n'}, ROWS)
        self.commit(self.main, b'old base with a projection\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {'a.txt': 'a2\n'})
        self.commit(self.worker, b'slice edits a\n')
        self.write(self.worker, {'s.txt': 'slice\n'}, ROWS)
        self.commit(self.worker, b'add s and regenerate\n')
        self.write(self.worker, {'a.txt': 'a3\n'})
        self.commit(self.worker, b'slice edits a again\n')
        self.write(self.worker, {}, slice_rows)
        self.commit(self.worker, b'regenerate the projection\n')
        self.rebind()
        self.accept()
        self.write(self.main, {'b.txt': 'b2\n', **(upstream or {})}, ROWS)
        self.commit(self.main, b'upstream edits b\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')

    def regen(self, **fields):
        return {**dict(rule=self.core.REGEN_RULE, paths=[PROJECTION], chain=self.core.REGEN_CHAIN), **fields}

    def rebased(self, **regenerate):
        self.replay()
        self.regenerate(**regenerate)
        self.rebind()

    # pass
    def test_a_projection_a_commit_changes_and_a_later_one_restores_is_in_the_overlap(self):
        # code-rebase-overlap: the slice regenerates the projection and then restores the old base's; its net diff leaves
        # the projection alone, but the base movement changes it, so the replay sets it aside and regenerates it.
        self.write(self.main, {'a.txt': 'a1\n', 'b.txt': 'b1\n'}, ROWS)
        self.commit(self.main, b'old base with a projection\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        old = (self.worker / PROJECTION).read_text()
        self.write(self.worker, {'a.txt': 'a2\n'})
        self.commit(self.worker, b'slice edits a\n')
        self.write(self.worker, {}, ROWS)
        self.commit(self.worker, b'regenerate the projection\n')
        self.write(self.worker, {PROJECTION: old})
        self.commit(self.worker, b'restore the projection\n')
        self.rebind()
        self.accept()
        self.write(self.main, {'b.txt': 'b2\n'}, ROWS)
        self.commit(self.main, b'upstream edits b\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.rebased()
        self.assertEqual(self.core.regen_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)['commits'], 2)
        self.prove(regen=self.regen())
        self.assertEqual(self.core.authorization(self.v)['rebaseProof']['accepted'], self.accepted)

    def test_a_projection_only_overlap_passes_and_carries_the_accepted_reviews(self):
        self.regen_fixture()
        self.rebased()
        summary = self.core.regen_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)
        self.assertEqual(summary, dict(oldBase=self.old_base, accepted=self.accepted, base=self.base, reviewed=self.reviewed,
                                       commits=4, paths=3, regen=self.regen()))
        self.prove(regen=self.regen())
        self.assertEqual(self.core.authorization(self.v)['rebaseProof']['accepted'], self.accepted)
        self.prove()
        self.refuses('Rebase proof commit delta differs')

    # overlap outside the regenerated artifacts, and no overlap
    def test_an_overlap_outside_the_regenerated_artifacts_refuses_and_no_overlap_needs_the_mechanical_proof(self):
        self.regen_fixture(upstream={'s.txt': 'upstream\n'})
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {'x.txt': 'x\n'})
        self.commit(self.worker, b'any head on the new base\n')
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('overlap outside the regenerated artifacts: s.txt$')
        self.git(self.main, 'reset', '-q', '--hard', self.old_base)
        self.write(self.main, {'c.txt': 'unrelated\n'})
        self.commit(self.main, b'unrelated upstream change\n')
        self.git(self.worker, 'reset', '-q', '--hard', self.accepted)
        self.git(self.worker, 'rebase', '-q', 'feature')
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('needs an overlap in the regenerated artifacts; use the mechanical proof')
        self.prove()
        self.core.authorization(self.v)

    # rows
    def test_a_regeneration_that_changes_rows_refuses(self):
        self.regen_fixture()
        self.rebased(rows=[dict(key='pf1/a', verified=['x', 'y'])])
        self.prove(regen=self.regen())
        self.refuses('the regeneration changes rows of ' + PROJECTION + r' \(or its fixed bindings\), not only bindings: ' +
                     self.base + r'\.\.' + self.reviewed)

    def test_a_regeneration_that_changes_the_gate_fingerprints_refuses(self):
        self.regen_fixture()
        self.replay()
        self.write(self.worker, {}, ROWS)
        path = self.worker / PROJECTION
        document = json.loads(path.read_text())
        document['binding']['gate'] = dict(extractionFingerprint='0' * 64)
        path.write_text(json.dumps(document, indent=2) + '\n')
        self.git(self.worker, 'add', PROJECTION)
        self.commit(self.worker, self.core.REGEN_MESSAGE)
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('the regeneration changes rows of ' + PROJECTION + r' \(or its fixed bindings\)')

    def test_a_reviewed_slice_that_changes_rows_refuses(self):
        self.regen_fixture(slice_rows=[dict(key='pf1/a', verified=[])])
        self.rebased()
        self.prove(regen=self.regen())
        self.refuses('the reviewed slice changes rows of ' + PROJECTION)

    # bindings
    def test_a_stale_or_missing_bound_input_refuses(self):
        self.regen_fixture()
        self.replay()
        (self.worker / 'a.txt').write_text('not committed\n')
        self.write(self.worker, {}, ROWS)
        self.git(self.worker, 'checkout', '--', 'a.txt')
        self.commit(self.worker, self.core.REGEN_MESSAGE)
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('binds a stale input a.txt at ' + self.reviewed)
        self.git(self.worker, 'reset', '-q', '--hard', 'HEAD^')
        (self.worker / 'gone.txt').write_text('never committed\n')
        self.write(self.worker, {}, ROWS, inputs=('a.txt', 'b.txt', 'gone.txt'))
        (self.worker / 'gone.txt').unlink()
        self.commit(self.worker, self.core.REGEN_MESSAGE)
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('binds a stale input gone.txt at ' + self.reviewed)

    def test_a_regeneration_that_drops_or_adds_a_bound_input_refuses(self):
        # Spec review r1 #1: every listed hash was current, but the regeneration left b.txt out.
        self.regen_fixture()
        self.rebased(inputs=('a.txt',))
        self.prove(regen=self.regen())
        self.refuses("does not bind the base's inputs with the slice's own changes: missing b.txt$")
        self.rebased(inputs=('a.txt', 'b.txt', 's.txt'))
        self.prove(regen=self.regen())
        self.refuses("does not bind the base's inputs with the slice's own changes: extra s.txt$")

    def test_the_slices_own_binding_changes_carry_to_the_regeneration(self):
        self.write(self.main, {'a.txt': 'a1\n', 'b.txt': 'b1\n', 'c.txt': 'c1\n'}, ROWS, inputs=('a.txt', 'b.txt', 'c.txt'))
        self.commit(self.main, b'old base binding c\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {'a.txt': 'a2\n', 's.txt': 'slice\n'}, ROWS, inputs=('a.txt', 'b.txt', 's.txt'))
        self.commit(self.worker, b'slice binds s and no longer c\n')
        self.rebind()
        self.accept()
        self.write(self.main, {'b.txt': 'b2\n', 'u.txt': 'upstream\n'}, ROWS, inputs=('a.txt', 'b.txt', 'c.txt', 'u.txt'))
        self.commit(self.main, b'upstream binds u\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.rebased(inputs=('a.txt', 'b.txt', 's.txt', 'u.txt'))
        self.prove(regen=self.regen())
        self.core.authorization(self.v)
        for inputs, missing in ((('a.txt', 'b.txt', 's.txt'), 'missing u.txt'), (('a.txt', 'b.txt', 'u.txt'), 'missing s.txt'),
                                (('a.txt', 'b.txt', 'c.txt', 's.txt', 'u.txt'), 'extra c.txt')):
            with self.subTest(inputs=inputs):
                self.rebased(inputs=inputs)
                self.prove(regen=self.regen())
                self.refuses(missing + '$')

    # the widened artifacts (code-regen-v2)
    def widened_fixture(self, old, slice_, upstream, gate=(None, None, None)):
        """Old base with OLD's files and a projection; the slice's one commit edits a.txt and writes SLICE_; the base
        moves b.txt and writes UPSTREAM, each regenerating the projection (with its GATE); the slice is accepted."""
        self.write(self.main, {'a.txt': 'a1\n', 'b.txt': 'b1\n', **old}, ROWS, gate=gate[0])
        self.commit(self.main, b'old base with the generated artifacts\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {'a.txt': 'a2\n', **slice_}, ROWS, gate=gate[1])
        self.commit(self.worker, b'slice edits a and its artifacts\n')
        self.rebind()
        self.accept()
        self.write(self.main, {'b.txt': 'b2\n', **upstream}, ROWS, gate=gate[2])
        self.commit(self.main, b'upstream edits b and its artifacts\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')

    def passes(self):
        self.prove(regen=self.regen(paths=sorted(self.git(self.worker, 'diff-tree', '-r', '--name-only', '--no-commit-id', 'HEAD').split())))
        self.core.authorization(self.v)

    @staticmethod
    def assessed(base, slice_):
        return json.dumps([dict(externalKey='k/base', rationale=base), dict(externalKey='k/slice', rationale=slice_)], indent=2) + '\n'

    def test_a_keyed_file_holds_the_union_of_both_sides(self):
        self.widened_fixture({ASSESSMENTS: self.assessed('r1', 's1')}, {ASSESSMENTS: self.assessed('r1', 's2')},
                             {ASSESSMENTS: self.assessed('r2', 's1')})
        self.rebased(files={ASSESSMENTS: self.assessed('r2', 's2')})
        self.passes()
        self.rebased(files={ASSESSMENTS: self.assessed('r2', 's1')})
        self.prove(regen=self.regen(paths=[PROJECTION]))
        self.refuses('is not the keyed union of both sides: k/slice$')

    def test_a_key_both_sides_changed_differently_refuses(self):
        self.widened_fixture({ASSESSMENTS: self.assessed('r1', 's1')}, {ASSESSMENTS: self.assessed('r9', 's2')},
                             {ASSESSMENTS: self.assessed('r2', 's1')})
        message = 'the reviewed slice and the base movement change ' + ASSESSMENTS + ' entries differently: k/base$'
        with self.assertRaisesRegex(RuntimeError, message):
            self.core.regen_precheck(str(self.worker), self.old_base, self.accepted, self.base)
        self.rebased(files={ASSESSMENTS: self.assessed('r2', 's2')})
        self.prove(regen=self.regen(paths=[ASSESSMENTS, PROJECTION]))
        self.refuses(message)

    def test_evidence_compares_its_decoded_entries(self):
        def encoded(base, slice_, blob='a shared blob'):
            ref = hashlib.sha256(blob.encode()).hexdigest()[:24]
            return json.dumps(dict(evidence={'e/base': dict(content=base), 'e/slice': dict(parts=[slice_ + ' ', dict(ref=ref)])},
                                   shared={ref: [blob]}), indent=2) + '\n'
        self.widened_fixture({EVIDENCE: encoded('b1', 's1')}, {EVIDENCE: encoded('b1', 's2')}, {EVIDENCE: encoded('b2', 's1')})
        plain = json.dumps(dict(evidence={'e/base': dict(content='b2'), 'e/slice': dict(content='s2 a shared blob')}, shared={}))
        self.rebased(files={EVIDENCE: plain})
        self.passes()
        broken = json.loads(encoded('b2', 's2'))
        broken['shared'][next(iter(broken['shared']))] = ['another blob']
        self.rebased(files={EVIDENCE: json.dumps(broken)})
        self.prove(regen=self.regen(paths=[EVIDENCE, PROJECTION]))
        self.refuses('evidence blob [0-9a-f]{24} does not match its hash')

    def test_a_keyed_file_unchanged_between_the_commits_compared_is_never_read(self):
        """regen-proof-memory (gate-slim-a): the proof compares a keyed file's Git blob ids first, so a file the
        regeneration left as the base had it, which the slice did not change, is never read; the driver unit's
        2 GiB cap killed the debt-14 proof that parsed the 93 MiB evidence file at four commits."""
        def evidence(base):
            return json.dumps(dict(evidence={'e/base': dict(content=base)}, shared={}), indent=2) + '\n'
        old = {ASSESSMENTS: self.assessed('r1', 's1'), EVIDENCE: evidence('b1')}
        self.widened_fixture(old, {}, {ASSESSMENTS: self.assessed('r2', 's1'), EVIDENCE: evidence('b2')})
        self.rebased()
        reads, read = [], self.core.blob

        def counted(root, commit, path):
            if path in (ASSESSMENTS, EVIDENCE):
                reads.append((commit, path))
            return read(root, commit, path)
        with mock.patch.object(self.core, 'blob', counted):
            self.passes()
            self.core.regen_precheck(str(self.worker), self.old_base, self.accepted, self.base)
        self.assertEqual(reads, [])

    def test_a_malformed_keyed_file_refuses(self):
        """Each refusal of a keyed file's decoding, the first entry's in file order winning (debt-13)."""
        def ref(text):
            return hashlib.sha256(text.encode()).hexdigest()[:24]
        loop = ref('loop')

        def evidence(entries, shared=None):
            return json.dumps(dict(evidence=entries, shared=shared or {}))
        cases = [(ASSESSMENTS, None, 'is missing or malformed at {}$'),
                 (ASSESSMENTS, '[{"externalKey": ', 'is missing or malformed at {}$'),
                 (ASSESSMENTS, json.dumps([dict(rationale='r')]), 'is missing or malformed at {}$'),
                 (ASSESSMENTS, json.dumps([dict(externalKey='k'), dict(externalKey='k')]), 'repeats an externalKey at {}$'),
                 (EVIDENCE, json.dumps(dict(evidence={})), 'is missing or malformed at {}$'),
                 (EVIDENCE, evidence({'e/a': dict(content='a', parts=[])}), 'is missing or malformed at {}: evidence e/a$'),
                 (EVIDENCE, evidence({'e/a': dict(parts='a')}), 'is missing or malformed at {}: an unresolvable evidence part$'),
                 (EVIDENCE, evidence({'e/a': dict(parts=[dict(ref=loop)])}, {loop: [dict(ref=loop)]}),
                  'is missing or malformed at {}: an unresolvable evidence part$'),
                 (EVIDENCE, evidence({'e/a': dict(parts=[dict(ref='0' * 24, extra=1)])}),
                  'is missing or malformed at {}: a missing evidence blob None$'),
                 (EVIDENCE, evidence({'e/a': dict(parts=[dict(ref='0' * 24)]), 'e/b': {}}),
                  'is missing or malformed at {}: a missing evidence blob 0{{24}}$'),
                 # Standards and Spec r6 #1: a decode failure the base let escape is the one refusal.
                 (EVIDENCE, evidence({'e/a': dict(parts=[dict(ref='0' * 24)])}, {'0' * 24: ['\ud800']}),
                  r'at {} could not be read as JSON \(UnicodeEncodeError: '),
                 (EVIDENCE, evidence({'e/a': dict(parts=[dict(ref=['0' * 24])])}), r'at {} could not be read as JSON \(TypeError: ')]
        for path, text, pattern in cases:
            with self.subTest(path=path, text=text):
                self.git(self.worker, 'rm', '-q', '--cached', '--ignore-unmatch', ASSESSMENTS, EVIDENCE)
                self.write(self.worker, {} if text is None else {path: text})
                self.git(self.worker, 'commit', '-q', '--allow-empty', '-m', 'keyed file')
                commit = self.git(self.worker, 'rev-parse', 'HEAD')
                with self.assertRaisesRegex(RuntimeError, 'Regenerated rebase proof: ' + path + ' ' + pattern.format(commit)):
                    self.entered(self.core.keyed_entries)(str(self.worker), path, commit)

    def test_the_reviewed_inputs_fingerprint_moves_and_the_other_gate_fingerprints_stay(self):
        def gate(reviewed, extraction='e' * 64):
            return dict(extractionFingerprint=extraction, reviewedInputsFingerprint=reviewed * 64)
        self.widened_fixture({}, {}, {}, gate=(gate('1'), gate('2'), gate('3')))
        self.rebased(gate=gate('4'))
        self.passes()
        self.rebased(gate=gate('4', extraction='f' * 64))
        self.prove(regen=self.regen(paths=[PROJECTION]))
        self.refuses('the regeneration changes rows of ' + PROJECTION + r' \(or its fixed bindings\)')

    def test_the_derived_hashes_overview_and_pin_change_only_their_identity(self):
        def manifest(identity, roots=('pf1/a',)):
            return json.dumps(dict(value=dict(roots=list(roots), authoritySha256=identity * 64)), indent=2) + '\n'

        def overview(identity):
            return '# Campaign MVP inventory\n\nScope: campaign-mvp-v1; identity: sha256:%s.\nRows: 1.\n' % (identity * 64)

        def pinned(identity, comments, rows=1):
            return '\n'.join(["it('pins the CLI', () => {", *('  // ' + line for line in comments), PIN_START,
                              "    version: 'campaign-mvp-v1',", '    identity:', "      'sha256:%s'," % (identity * 64),
                              '    rows: %d,' % rows, '  });', '}, 70_000);', ''])
        def files(identity, comments):
            return {MANIFEST: manifest(identity), OVERVIEW: overview(identity), PIN: pinned(identity, comments)}
        self.widened_fixture(files('1', ['old']), files('2', ['old', 'slice']), files('3', ['old', 'base']))
        cases = [('passes', None, files('4', ['old', 'base', 'slice'])),
                 ('overview', "the identity of " + OVERVIEW + " is not the pin's", {**files('4', ['old', 'base', 'slice']), OVERVIEW: overview('5')}),
                 ('comment', 'the regeneration changes ' + PIN + " beyond its pinned identity and the slice's comment lines",
                  files('4', ['old', 'base'])),
                 ('pinned value', 'the regeneration changes ' + PIN + ' beyond its pinned identity',
                  {**files('4', ['old', 'base', 'slice']), PIN: pinned('4', ['old', 'base', 'slice'], rows=2)}),
                 ('derived rows', 'the regeneration changes rows of ' + MANIFEST,
                  {**files('4', ['old', 'base', 'slice']), MANIFEST: manifest('4', roots=('pf1/b',))})]
        for name, pattern, regenerated in cases:
            with self.subTest(name):
                self.rebased(files=regenerated)
                if pattern is None:
                    self.passes()
                    continue
                self.prove(regen=self.regen(paths=sorted([MANIFEST, OVERVIEW, PIN, PROJECTION])))
                self.refuses(pattern)

    # code-rebase-overlap fix r3 (root, 2026-11-21): an artifact whose decoded content is BASE's keeps BASE's bytes, and
    # a regeneration commit changes some artifact's content; the form of a changed artifact is the suite's concern.
    def restored_fixture(self, old):
        """Old base with OLD's files and a projection; the slice edits a.txt and then restores it, regenerating the
        projection each time; the base moves b.txt and regenerates it; the slice is accepted. A regeneration on BASE
        writes BASE's bytes."""
        self.write(self.main, {'a.txt': 'a1\n', 'b.txt': 'b1\n', **old}, ROWS)
        self.commit(self.main, b'old base with the generated artifacts\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {'a.txt': 'a2\n'}, ROWS)
        self.commit(self.worker, b'slice edits a\n')
        self.write(self.worker, {'a.txt': 'a1\n'}, ROWS)
        self.commit(self.worker, b'slice restores a\n')
        self.rebind()
        self.accept()
        self.write(self.main, {'b.txt': 'b2\n'}, ROWS)
        self.commit(self.main, b'upstream edits b\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')

    @staticmethod
    def quoted_pin(identity, quote="'"):
        return '\n'.join([PIN_START, "    version: 'campaign-mvp-v1',", '    identity:', '      %ssha256:%s%s,' % (quote, identity * 64, quote),
                          '    rows: 1,', '  });', '}, 70_000);', ''])

    def unchanged_in_other_bytes(self, path):
        return 'Regenerated rebase proof: ' + path + ' at ' + self.reviewed + " has BASE's decoded content but not BASE's bytes$"

    def test_a_repin_that_changes_only_the_quotes_refuses(self):
        # Standards and Spec r3 #1: the same identity in double quotes. Alone, nothing is regenerated; beside a real
        # projection update, the pin's content is BASE's, so its bytes must be.
        self.restored_fixture({PIN: self.quoted_pin('1')})
        self.replay()
        self.write(self.worker, {PIN: self.quoted_pin('1', '"')})
        self.commit(self.worker, self.core.REGEN_MESSAGE)
        self.rebind()
        code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.assertRegex(result['reason'], self.nothing_to_regenerate(PIN))
        self.prove(regen=self.regen(paths=[PIN]))
        self.refuses(self.nothing_to_regenerate(PIN))
        self.widened_fixture({PIN: self.quoted_pin('1')}, {PIN: self.quoted_pin('2')}, {PIN: self.quoted_pin('3')})
        self.rebased(files={PIN: self.quoted_pin('3', '"')})
        code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.assertRegex(result['reason'], self.unchanged_in_other_bytes(PIN))
        self.prove(regen=self.regen(paths=[PIN, PROJECTION]))
        self.refuses(self.unchanged_in_other_bytes(PIN))

    def test_a_malformed_pinned_literal_refuses_naming_the_commit_and_path(self):
        # Standards r4 #3: a padded number is not a literal, so the proof refuses it by name and the CLI reports it.
        self.restored_fixture({PIN: self.quoted_pin('1')})
        self.replay()
        self.write(self.worker, {PIN: self.quoted_pin('2').replace('    rows: 1,', '    rows: 01,')})
        self.commit(self.worker, self.core.REGEN_MESSAGE)
        self.rebind()
        refusal = 'Regenerated rebase proof: ' + PIN + ' pins a value that is not a literal at ' + self.reviewed + '$'
        code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.assertRegex(result['reason'], refusal)
        self.prove(regen=self.regen(paths=[PIN]))
        self.refuses(refusal)

    # regen-pin-arithmetic (2026-12-10): landed slices record each change to the pinned outstandingRequirements as a
    # further term (61560 - 11097 - 13 - 110); prep-regen.ts pin keeps the base's text of a sum whose value the summary
    # keeps and writes a changed value as its integer. A pinned integer may be a sum (gate_core.PIN_SUM); its value is
    # the evaluated integer.
    @staticmethod
    def counted_pin(identity, count, comments=()):
        return '\n'.join(["it('pins the CLI', () => {", *('  // ' + line for line in comments), PIN_START,
                          "    version: 'campaign-mvp-v1',", '    identity:', "      'sha256:%s'," % (identity * 64),
                          '    outstandingRequirements: %s,' % count, '  });', '}, 70_000);', ''])

    def counted_fixture(self, old, accepted, base):
        """widened_fixture with the pin's count OLD at the old base, ACCEPTED at the slice, BASE at the base."""
        self.widened_fixture({PIN: self.counted_pin('1', old)}, {PIN: self.counted_pin('2', accepted, ['slice'])},
                             {PIN: self.counted_pin('3', base, ['base'])})

    def regenerated_passes(self, count):
        self.rebased(files={PIN: self.counted_pin('4', count, ['base', 'slice'])})
        code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (0, 'PASS'), result)
        self.passes()

    def test_a_pinned_difference_the_base_extends_passes_regenerated_as_the_difference_or_its_value(self):
        # picker-read-ranges (2026-12-10): the slice left the count alone and the base movement appended a term. The
        # chain's pin keeps BASE's text; a regeneration that writes the evaluated integer, as the writer did before
        # amendment 1, passes too.
        self.counted_fixture('61560 - 11097 - 13', '61560 - 11097 - 13', '61560 - 11097 - 13 - 110')
        for count in ('61560 - 11097 - 13 - 110', '50340'):
            with self.subTest(count):
                self.regenerated_passes(count)

    def test_an_admissible_sum_is_its_evaluated_integer(self):
        # The operators take white space (space, tab, CR, LF) or none, a line break as Prettier would wrap a long sum
        # included; no sign before the first term, so a value may be negative only as a difference.
        for value, count in (('3', '1+2'), ('-1', '1 - 2'), ('0', '1 -1'), ('3', '0 + 3'), ('3', '1 +\n      2'), ('3', '1\t+ 2'),
                             ('0', '0 - 0')):
            with self.subTest(count=count):
                self.counted_fixture(value, value, value)
                self.regenerated_passes(count)

    def test_a_slice_that_changes_the_value_of_a_pinned_count_refuses_as_a_changed_row(self):
        # The precheck compares the slice's rows by their text: a changed value refuses whether a literal or a term
        # changed, or a term was added or dropped.
        refusal = ('Regenerated rebase proof: the reviewed slice changes ' + PIN +
                   ' beyond its pinned identity and comment lines above the pin: ')
        for old, accepted in (('50340', '50341'), ('61560 - 11097 - 13', '61560 - 11097 - 14'),
                              ('61560 - 11097 - 13', '61560 - 11097 - 13 - 110'), ('61560 - 11097 - 13', '61560 - 11097')):
            with self.subTest(old=old, accepted=accepted):
                self.counted_fixture(old, accepted, '61560 - 11097 - 13 - 5')
                with self.assertRaisesRegex(RuntimeError, refusal):
                    self.core.regen_precheck(str(self.worker), self.old_base, self.accepted, self.base)
                self.rebased(files={PIN: self.counted_pin('4', accepted, ['base', 'slice'])})
                self.prove(regen=self.regen(paths=sorted([PIN, PROJECTION])))
                self.refuses(refusal)

    def test_a_sum_and_its_evaluated_integer_compare_by_text_or_value_as_each_comparison_does(self):
        # The slice's rows (OLD..ACC, the precheck) compare by text: a slice that rewrites the count as the same
        # value in another form changes a row.
        self.counted_fixture('50340', '61560 - 11097 - 13 - 110', '50340')
        with self.assertRaisesRegex(RuntimeError, 'Regenerated rebase proof: the reviewed slice changes ' + PIN):
            self.core.regen_precheck(str(self.worker), self.old_base, self.accepted, self.base)
        # The regeneration's rows (BASE..REVIEWED) compare by value: BASE's literal regenerated as an equal sum passes,
        # as BASE's sum regenerated as its integer does above; an unequal one changes a row.
        self.counted_fixture('50340', '50340', '50340')
        self.regenerated_passes('61560 - 11097 - 13 - 110')
        self.counted_fixture('61560 - 11097 - 13 - 110', '61560 - 11097 - 13 - 110', '61560 - 11097 - 13 - 110')
        self.rebased(files={PIN: self.counted_pin('4', '61560 - 11097', ['base', 'slice'])})
        self.prove(regen=self.regen(paths=sorted([PIN, PROJECTION])))
        self.refuses('the regeneration changes ' + PIN + " beyond its pinned identity and the slice's comment lines")
        # The regeneration commit's decoded content compares by value and then requires BASE's bytes: a pin that only
        # rewrites BASE's sum as its integer regenerates nothing alone, and beside a real projection update keeps
        # BASE's bytes.
        self.restored_fixture({PIN: self.counted_pin('1', '61560 - 11097 - 13 - 110')})
        self.replay()
        self.write(self.worker, {PIN: self.counted_pin('1', '50340')})
        self.commit(self.worker, self.core.REGEN_MESSAGE)
        self.rebind()
        self.prove(regen=self.regen(paths=[PIN]))
        self.refuses(self.nothing_to_regenerate(PIN))
        self.counted_fixture('61560 - 11097 - 13', '61560 - 11097 - 13', '61560 - 11097 - 13 - 110')
        self.rebased(files={PIN: self.counted_pin('3', '50340', ['base'])})
        self.prove(regen=self.regen(paths=[PIN, PROJECTION]))
        self.refuses(self.unchanged_in_other_bytes(PIN))

    def test_an_inadmissible_sum_refuses_as_a_value_that_is_not_a_literal(self):
        # Only + and - between JSON integers: a leading minus takes no space after it, as a literal's does not.
        for count in ('2 * 3', '(1 + 2)', '1 + 01', '1 +', '- 1 - 2', '1_000', '0x10', '1.5 + 1', '1 + 1.5', 'a + 1', '1 + -2',
                      '+1 + 2', '1 + 2 // 3', '-1 - 2', '-0 - 0', '1\u0085+ 2', '1 +\u00a02', '1\ufeff+ 2', '1\u2028+ 2'):
            with self.subTest(count=count):
                self.restored_fixture({PIN: self.counted_pin('1', '3')})
                self.replay()
                self.write(self.worker, {PIN: self.counted_pin('2', count)})
                self.commit(self.worker, self.core.REGEN_MESSAGE)
                self.rebind()
                refusal = 'Regenerated rebase proof: ' + PIN + ' pins a value that is not a literal at ' + self.reviewed + '$'
                code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
                self.assertEqual((code, result['verdict']), (1, 'FAIL'))
                self.assertRegex(result['reason'], refusal)
                self.prove(regen=self.regen(paths=[PIN]))
                self.refuses(refusal)

    def test_a_pinned_sum_with_a_long_term_or_out_of_range_refuses_as_a_value_that_is_not_a_literal(self):
        # A term has at most 15 digits and a sum's value is a safe integer: a 4,301-digit term, a 16-digit term and a
        # sum past 2**53 - 1 are not sums, and refuse by name as a value that is not a literal.
        for count in ('1 + ' + '9' * 4301, '9' * 4301 + ' - 1', '1000000000000000 + 1', ' + '.join(['999999999999999'] * 10)):
            with self.subTest(digits=len(count)):
                self.restored_fixture({PIN: self.counted_pin('1', '3')})
                self.replay()
                self.write(self.worker, {PIN: self.counted_pin('2', count)})
                self.commit(self.worker, self.core.REGEN_MESSAGE)
                self.rebind()
                refusal = 'Regenerated rebase proof: ' + PIN + ' pins a value that is not a literal at ' + self.reviewed + '$'
                code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
                self.assertEqual((code, result['verdict']), (1, 'FAIL'))
                self.assertRegex(result['reason'], refusal)
                self.prove(regen=self.regen(paths=[PIN]))
                self.refuses(refusal)

    def test_the_pin_sum_grammar_is_the_pin_writers(self):
        # Every form of pin-sum-forms.json, the table tests/prep-regen.test.ts also runs through prep-regen.ts's
        # pinnedSum: pin_sum reads each as a sum of the table's value or as no sum, so the writer keeps the base's text
        # of exactly the sums the proof reads.
        self.assertGreaterEqual(len(PIN_SUM_FORMS), 39)
        for form in PIN_SUM_FORMS:
            with self.subTest(form=form['text'][:40], note=form.get('note')):
                self.assertEqual(self.core.pin_sum(form['text']), form['value'] if form['sum'] else None)
                if form['sum']:
                    self.assertEqual(self.core.pin_value(form['text']), ('json', str(form['value'])))

    def test_a_pin_row_with_a_key_outside_the_ascii_class_refuses_as_a_value_that_is_not_a_literal(self):
        # A key is [A-Za-z_$][A-Za-z0-9_$]*: a row whose key has an accented letter refuses by name.
        for key in ('path\u00e9', 'ch\u00e9ckpoints'):
            with self.subTest(key=key):
                self.restored_fixture({PIN: self.counted_pin('1', '3')})
                self.replay()
                self.write(self.worker, {PIN: self.counted_pin('2', '3').replace('    outstandingRequirements', '    %s: 1,\n    outstandingRequirements' % key)})
                self.commit(self.worker, self.core.REGEN_MESSAGE)
                self.rebind()
                refusal = 'Regenerated rebase proof: ' + PIN + ' pins a value that is not a literal at ' + self.reviewed + '$'
                self.prove(regen=self.regen(paths=[PIN]))
                self.refuses(refusal)

    def test_a_pinned_number_outside_the_integer_and_decimal_forms_refuses_as_a_value_that_is_not_a_literal(self):
        # A pinned number is an integer with an optional minus and an optional decimal fraction: exponent notation,
        # which Prettier keeps, and a bare or trailing point refuse by name.
        for count in ('4.2e2', '1e3', '1.', '.5'):
            with self.subTest(count=count):
                self.restored_fixture({PIN: self.counted_pin('1', '3')})
                self.replay()
                self.write(self.worker, {PIN: self.counted_pin('2', count)})
                self.commit(self.worker, self.core.REGEN_MESSAGE)
                self.rebind()
                refusal = 'Regenerated rebase proof: ' + PIN + ' pins a value that is not a literal at ' + self.reviewed + '$'
                self.prove(regen=self.regen(paths=[PIN]))
                self.refuses(refusal)

    def test_a_comment_in_the_pin_block_refuses_as_a_value_that_is_not_a_literal(self):
        # The proof reads no comment as a row: a block holding a block or a line comment refuses by name, so a previous
        # count left in one is never read (the writer skips comment bodies and writes the block without them).
        live = '    outstandingRequirements: 3,'
        for comment in ('    /* was:\n    outstandingRequirements: 2,\n    */', '    // outstandingRequirements: 2,'):
            with self.subTest(comment=comment):
                self.restored_fixture({PIN: self.counted_pin('1', '3')})
                self.replay()
                self.write(self.worker, {PIN: self.counted_pin('2', '3').replace(live, live + '\n' + comment)})
                self.commit(self.worker, self.core.REGEN_MESSAGE)
                self.rebind()
                refusal = 'Regenerated rebase proof: ' + PIN + ' pins a value that is not a literal at ' + self.reviewed + '$'
                self.prove(regen=self.regen(paths=[PIN]))
                self.refuses(refusal)

    def test_a_generated_file_that_cannot_be_decoded_refuses_naming_the_commit_and_path(self):
        # Standards and Spec r5 #2: a failure to decode a generated file that the base let escape as a traceback is,
        # at the one place the proof decodes one, the same refusal naming the path and the commit, in the proof and the
        # CLI; a failure the base refused by name (a truncated projection) keeps the base's refusal.
        def unread(path, kind):
            return 'Regenerated rebase proof: ' + path + ' at ' + self.reviewed + ' could not be read as ' + kind + r' \(\w+: '
        cases = (('a pin saved in Windows-1252', PIN, self.quoted_pin('2').replace('campaign-mvp-v1', 'caf\u00e9').encode('cp1252'),
                  lambda: unread(PIN, 'the CLI pin')),
                 ('a pinned integer too long to decode', PIN, self.quoted_pin('2').replace('rows: 1,', 'rows: ' + '9' * 4301 + ','),
                  lambda: unread(PIN, 'the CLI pin')),
                 ('a truncated projection', PROJECTION, '{"version": 1,',
                  lambda: 'Regenerated rebase proof: ' + PROJECTION + ' is missing or not JSON at ' + self.reviewed + '$'),
                 # Standards and Spec r6 #1: an escaped lone surrogate in a shared evidence blob, which its hash check
                 # cannot encode.
                 ('a shared evidence blob holding a lone surrogate', EVIDENCE,
                  json.dumps(dict(evidence={'e/a': dict(parts=[dict(ref='0' * 24)])}, shared={'0' * 24: ['\ud800']})),
                  lambda: unread(EVIDENCE, 'JSON')))
        self.restored_fixture({PIN: self.quoted_pin('1'), EVIDENCE: json.dumps(dict(evidence={'e/a': dict(content='a')}, shared={}))})
        for name, path, content, pattern in cases:
            with self.subTest(name):
                self.replay()
                self.write(self.worker, {path: content})
                self.commit(self.worker, self.core.REGEN_MESSAGE)
                self.rebind()
                refusal = pattern()
                code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
                self.assertEqual((code, result['verdict']), (1, 'FAIL'))
                self.assertRegex(result['reason'], refusal)
                self.prove(regen=self.regen(paths=[path]))
                self.refuses(refusal)

    def test_each_decode_site_refuses_a_file_it_cannot_decode_naming_the_commit_and_path(self):
        # Standards and Spec r6 #1: one malformed input per site where the proof decodes a generated file, each the
        # one refusal (the keyed hash and reference sites are in test_a_malformed_keyed_file_refuses, the pin's UTF-8
        # and literal in the test above). A self-referencing value is what canonical JSON cannot encode.
        self.write(self.worker, {OVERVIEW: 'Scope: caf\u00e9\n'.encode('cp1252'), PROJECTION: '{}'})
        self.commit(self.worker, b'undecodable\n')
        commit, root = self.git(self.worker, 'rev-parse', 'HEAD'), str(self.worker)
        looped = {'binding': {}}
        looped['rows'] = looped

        def unread(path, kind):
            return 'Regenerated rebase proof: ' + path + ' at ' + commit + ' could not be read as ' + kind + r' \(\w+: '
        cases = (('the overview\'s UTF-8', lambda: self.core.regen_decoded(root, OVERVIEW, commit), {}, unread(OVERVIEW, 'Markdown')),
                 ('JSON nested too deep', lambda: self.core.regen_decoded(root, PROJECTION, commit),
                  dict(target=self.core.json, attribute='loads', side_effect=RecursionError), unread(PROJECTION, 'JSON')),
                 ("an artifact's canonical JSON", lambda: self.core.regen_content(root, PROJECTION, commit),
                  dict(target=self.core, attribute='regen_decoded', return_value=looped), unread(PROJECTION, 'JSON')),
                 ("an artifact's rows as canonical JSON", lambda: self.core.regen_rows(root, PROJECTION, commit, commit, 'the regeneration'),
                  dict(target=self.core, attribute='regen_document', return_value=looped), unread(PROJECTION, 'JSON')),
                 ("a keyed entry's canonical JSON", lambda: self.core.keyed_entries(root, ASSESSMENTS, commit),
                  dict(target=self.core, attribute='regen_decoded', return_value=[dict(looped, externalKey='k')]), unread(ASSESSMENTS, 'JSON')))
        for name, call, patch, refusal in cases:
            with self.subTest(name), (mock.patch.object(**patch) if patch else contextlib.nullcontext()):
                with self.assertRaisesRegex(RuntimeError, refusal):
                    self.entered(call)()

    def test_any_failure_inside_a_per_file_step_refuses_naming_the_commit_and_path(self):
        # Root r7: a failure no site anticipated, here a RuntimeError that is not one of the proof's own refusals,
        # raised while the proof reads the projection at REVIEWED, is the one refusal naming that commit and path, with
        # the original error, in the proof and the gate's re-proof.
        self.restored_fixture({PIN: self.quoted_pin('1')})
        self.replay()
        self.regenerate(files={PIN: self.quoted_pin('2')})
        self.rebind()
        read = self.core.blob

        def failing(root, commit, path):
            if (commit, path) == (self.reviewed, PROJECTION):
                raise RuntimeError('injected')
            return read(root, commit, path)
        refusal = 'Regenerated rebase proof: ' + PROJECTION + ' at ' + self.reviewed + r' could not be read as JSON \(RuntimeError: injected\)$'
        self.prove(regen=self.regen(paths=[PIN, PROJECTION]))
        with mock.patch.object(self.core, 'blob', failing):
            with self.assertRaisesRegex(self.core.ProofRefusal, refusal):
                self.entered(self.core.regen_proof)(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)
            self.refuses(refusal)

    def entered(self, step):
        """STEP behind the catch each rebase-proof command has at its top level, which reports any exception as
        gate_core.proof_refusal makes it."""
        def run(*args):
            try:
                return step(*args)
            except Exception as error:
                refusal = self.core.proof_refusal('Regenerated rebase proof', 'a test step', error)
                if refusal is error:
                    raise
                raise refusal from error
        return run

    def cli_injected(self, target, *args):
        """rebase-proof.py with gate_core.TARGET raising RuntimeError('injected')."""
        script = str(HERE / 'rebase-proof.py')
        code = ('import runpy, sys\nsys.path.insert(0, %r)\nimport gate_core\n'
                'def failing(*args, **kwargs):\n    raise RuntimeError("injected")\n'
                'gate_core.%s = failing\nsys.argv[0] = %r\nrunpy.run_path(%r, run_name="__main__")\n') % (str(HERE), target, script, script)
        result = subprocess.run([sys.executable, '-B', '-c', code, *map(str, args)], capture_output=True, text=True)
        self.assertEqual(result.stdout.count('\n'), 1, result.stdout + result.stderr)
        return result.returncode, json.loads(result.stdout)

    def both_refuse(self, refusal, paths):
        """The regenerated proof, behind the commands' catch, and the gate's re-proof refuse with REFUSAL."""
        with self.assertRaisesRegex(self.core.ProofRefusal, refusal):
            self.entered(self.core.regen_proof)(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)
        self.prove(regen=self.regen(paths=paths))
        self.refuses(refusal)

    def test_a_failure_with_no_file_context_says_its_step_in_the_cli_and_the_re_proof(self):
        # Root r8: an exception no step anticipated, raised where the proof handles no single file, is the entry
        # point's refusal saying the step.
        self.restored_fixture({PIN: self.quoted_pin('1')})
        self.replay()
        self.regenerate(files={PIN: self.quoted_pin('2')})
        self.rebind()
        refusal = r'^Regenerated rebase proof: failed while finding the overlap \(RuntimeError: injected\)$'
        code, result = self.cli_injected('slice_overlap', '--regenerated', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.assertRegex(result['reason'], refusal)
        with mock.patch.object(self.core, 'slice_overlap', side_effect=RuntimeError('injected')):
            self.both_refuse(refusal, [PIN, PROJECTION])

    def test_a_git_check_that_fails_before_the_proof_refuses_in_the_cli_and_the_re_proof(self):
        # Standards and Spec r9 #1: the checks the CLI and the gate make around the proof are inside the command's one
        # catch: a refusal, exit 1 as for any other, no traceback.
        self.restored_fixture({PIN: self.quoted_pin('1')})
        self.replay()
        self.regenerate(files={PIN: self.quoted_pin('2')})
        self.rebind()
        result = subprocess.run([sys.executable, '-B', str(HERE / 'rebase-proof.py'), '--regenerated', str(self.root / 'no-worktree'),
                                 self.old_base, self.accepted, self.base], capture_output=True, text=True)
        self.assertEqual((result.returncode, result.stdout.count('\n')), (1, 1), result.stdout + result.stderr)
        self.assertNotIn('Traceback', result.stderr)
        self.assertEqual(json.loads(result.stdout)['verdict'], 'FAIL')
        self.assertRegex(json.loads(result.stdout)['reason'],
                         r'^Regenerated rebase proof: failed while reading the worktree \(CalledProcessError: ')
        git = self.core.git

        def failing(root, *args):
            if args == ('rev-parse', self.accepted + '^{tree}'):
                raise OSError('injected')
            return git(root, *args)
        self.prove(regen=self.regen(paths=[PIN, PROJECTION]))
        with mock.patch.object(self.core, 'git', side_effect=failing):
            self.refuses(r'^Regenerated rebase proof: failed while checking the accepted commit \(OSError: injected\)$')

    def test_a_result_the_cli_cannot_write_ends_with_exit_74_and_no_traceback(self):
        # Standards and Spec r11 #3: a closed pipe or a closed stdout is not a proof refusal; the CLI exits 74.
        self.restored_fixture({PIN: self.quoted_pin('1')})
        self.replay()
        self.regenerate(files={PIN: self.quoted_pin('2')})
        self.rebind()
        argv = [sys.executable, '-B', str(HERE / 'rebase-proof.py'), '--regenerated', str(self.worker), self.old_base, self.accepted, self.base]
        read, write = os.pipe()
        os.close(read)
        try:
            piped = subprocess.run(argv, stdout=write, stderr=subprocess.PIPE, text=True)
        finally:
            os.close(write)
        closed = subprocess.run(['bash', '-c', '"$@" >&-', 'cli', *argv], stderr=subprocess.PIPE, text=True)
        for name, result in (('closed pipe', piped), ('closed stdout', closed)):
            with self.subTest(name):
                self.assertEqual(result.returncode, 74, result.stderr)
                self.assertNotIn('Traceback', result.stderr)

    def derived_fixture(self):
        def manifest(identity):
            return json.dumps(dict(value=dict(roots=['pf1/a'], authoritySha256=identity * 64)), indent=2) + '\n'

        def files(identity, comments):
            pin = '\n'.join(["it('pins the CLI', () => {", *('  // ' + line for line in comments), PIN_START,
                              "    version: 'campaign-mvp-v1',", '    identity:', "      'sha256:%s'," % (identity * 64),
                              '    rows: 1,', '  });', '}, 70_000);', ''])
            overview = '# Campaign MVP inventory\n\nScope: campaign-mvp-v1; identity: sha256:%s.\nRows: 1.\n' % (identity * 64)
            return {MANIFEST: manifest(identity), OVERVIEW: overview, PIN: pin}
        self.widened_fixture(files('1', ['old']), files('2', ['old', 'slice']), files('3', ['old', 'base']))
        self.rebased(files=files('4', ['old', 'base', 'slice']))
        return sorted([MANIFEST, OVERVIEW, PIN, PROJECTION])

    def test_each_single_file_step_names_its_file_and_commit_when_it_fails(self):
        # Standards and Spec r8 #1: the pin's row conversion, the derived sha256 check and the input set's
        # construction each handle one file of one commit, so a failure in one names it.
        paths = self.derived_fixture()
        fullmatch, bound = self.core.re.fullmatch, self.core.bound_inputs

        def sha_check(pattern, text, *args):
            if pattern == '[0-9a-f]{64}':
                raise RuntimeError('injected')
            return fullmatch(pattern, text, *args)

        def input_set(root, path, commit):
            if commit == self.old_base:
                raise RuntimeError('injected')
            return bound(root, path, commit)
        cases = (('pin rows', dict(target=self.core, attribute='pin_rows', side_effect=RuntimeError('injected')),
                  lambda: PIN + ' at ' + self.old_base + ' could not be read as the CLI pin'),
                 ('derived sha256', dict(target=self.core.re, attribute='fullmatch', side_effect=sha_check),
                  lambda: MANIFEST + ' at ' + self.reviewed + ' could not be read as JSON'),
                 ('input set', dict(target=self.core, attribute='bound_inputs', side_effect=input_set),
                  lambda: PROJECTION + ' at ' + self.old_base + ' could not be read as JSON'))
        for name, patch, named in cases:
            with self.subTest(name), mock.patch.object(**patch):
                self.both_refuse('^Regenerated rebase proof: ' + named() + r' \(RuntimeError: injected\)$', paths)

    def test_a_failing_git_read_names_the_file_being_read(self):
        # Standards and Spec r8 #2: a blob lookup that cannot run names its artifact and commit, and a bound input's
        # read names the input, not the projection that binds it.
        paths, run = self.derived_fixture(), subprocess.run

        def failing(argv, *args, **kwargs):
            if argv[3:4] == ['ls-tree'] and argv[-3:] == [self.reviewed, '--', PROJECTION] or \
                    argv[3:5] == ['cat-file', 'blob'] and argv[-1] == self.reviewed + ':a.txt':
                raise OSError('injected')
            return run(argv, *args, **kwargs)
        cases = (('blob lookup', lambda argv: argv[3:4] == ['ls-tree'], PROJECTION + ' at {} could not be read as JSON'),
                 ('bound input', lambda argv: argv[3:5] == ['cat-file', 'blob'], 'a.txt at {} could not be read'))
        for name, chosen, named in cases:
            def only(argv, *args, **kwargs):
                return (failing if chosen(argv) else run)(argv, *args, **kwargs)
            with self.subTest(name), mock.patch.object(self.core.subprocess, 'run', side_effect=only):
                self.both_refuse('^Regenerated rebase proof: ' + named.format(self.reviewed) + r' \(OSError: injected\)$', paths)

    def test_reversed_bindings_with_unchanged_content_refuse(self):
        # The projection's inputs in the other order, the same map: alone, nothing is regenerated; beside a repin, the
        # projection's content is BASE's, so its bytes must be.
        self.restored_fixture({PIN: self.quoted_pin('1')})
        for name, files, pattern in (('alone', {}, lambda: self.nothing_to_regenerate()),
                                     ('beside a repin', {PIN: self.quoted_pin('9')}, lambda: self.unchanged_in_other_bytes(PROJECTION))):
            with self.subTest(name):
                self.replay()
                self.regenerate(files=files, inputs=('b.txt', 'a.txt'))
                self.rebind()
                self.assertNotEqual(self.git(self.worker, 'rev-parse', self.reviewed + ':' + PROJECTION),
                                    self.git(self.worker, 'rev-parse', self.base + ':' + PROJECTION))
                self.prove(regen=self.regen(paths=sorted([PROJECTION, *files])))
                self.refuses(pattern())

    def test_reversed_bindings_in_a_content_changing_regeneration_pass_this_proof(self):
        # The form of an artifact whose content changed is the suite's concern: launch-artifact-bytes.test.ts reports
        # a projection whose inputs are not in its writer's order (serializeLaunchVerification sorts them).
        self.widened_fixture({}, {}, {})
        self.rebased(inputs=('b.txt', 'a.txt'))
        self.assertEqual(list(json.loads((self.worker / PROJECTION).read_text())['binding']['inputs']), ['b.txt', 'a.txt'])
        self.passes()

    def test_a_slice_that_repins_a_value_or_edits_below_the_pin_refuses(self):
        def pinned(identity, rows=1, tail='}, 70_000);'):
            return '\n'.join([PIN_START, "    identity: 'sha256:%s'," % (identity * 64), '    rows: %d,' % rows, '  });', tail, ''])
        for name, slice_ in (('value', pinned('2', rows=2)), ('tail', pinned('2', tail='});'))):
            with self.subTest(name):
                self.widened_fixture({PIN: pinned('1')}, {PIN: slice_}, {PIN: pinned('3')})
                with self.assertRaisesRegex(RuntimeError, 'the reviewed slice changes ' + PIN + ' beyond its pinned identity'):
                    self.core.regen_precheck(str(self.worker), self.old_base, self.accepted, self.base)

    # the regeneration commit and the replayed commits
    def test_the_regeneration_commit_must_be_last_alone_and_named(self):
        self.regen_fixture()
        cases = [('other paths', 'the regeneration commit changes other paths: x.txt$', dict(files={'x.txt': 'x\n'})),
                 ('message', 'the last commit is not the regeneration commit', dict(message=b'regenerate\n'))]
        for name, pattern, change in cases:
            with self.subTest(name):
                self.rebased(**change)
                self.prove(regen=self.regen())
                self.refuses(pattern)
        self.replay()
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('commit count differs: 3 kept vs 2 replayed')

    def test_the_regeneration_commits_refusals_name_it(self):
        # Standards and Spec r3 #3: the last commit is named, by what was compared, and an empty one as empty.
        self.regen_fixture()
        cases = [('other paths', lambda: self.regenerate(files={'x.txt': 'x\n'}),
                  'Regenerated rebase proof: in {} against its parent, the regeneration commit changes other paths: x.txt$'),
                 ('message', lambda: self.regenerate(message=b'regenerate\n'),
                  "Regenerated rebase proof: the last commit is not the regeneration commit: {}'s message is not REGEN_MESSAGE$"),
                 ('empty', lambda: self.git(self.worker, 'commit', '-q', '--allow-empty', '--cleanup=verbatim', '-m', self.core.REGEN_MESSAGE.decode()),
                  'Regenerated rebase proof: the regeneration commit {} is empty, so there is nothing to regenerate$')]
        for name, regenerate, pattern in cases:
            with self.subTest(name):
                self.replay()
                regenerate()
                self.rebind()
                self.prove(regen=self.regen())
                self.refuses(pattern.format(self.reviewed))
        # Standards and Spec r4 #1: the SHA the stray-path refusal names is the commit that carries the stray path.
        self.replay()
        self.regenerate(files={'x.txt': 'x\n'})
        self.rebind()
        self.prove(regen=self.regen())
        with self.assertRaises(RuntimeError) as refusal:
            self.core.authorization(self.v)
        named = re.search(r'in ([0-9a-f]{40}) against its parent, the regeneration commit changes other paths', str(refusal.exception))
        self.assertIsNotNone(named, str(refusal.exception))
        self.assertIn('x.txt', self.git(self.worker, 'diff-tree', '-r', '--name-only', '--no-commit-id', named[1]).split())

    def test_a_regeneration_commit_that_changes_a_mode_refuses(self):
        # Standards r1 #2: a regenerated artifact keeps BASE's mode, here with its content regenerated as well.
        self.regen_fixture()
        self.rebased()
        (self.worker / PROJECTION).chmod(0o755)
        self.git(self.worker, 'add', PROJECTION)
        self.git(self.worker, 'commit', '-q', '--amend', '--no-edit')
        self.rebind()
        self.assertNotEqual(self.git(self.worker, 'rev-parse', self.reviewed + ':' + PROJECTION),
                            self.git(self.worker, 'rev-parse', self.base + ':' + PROJECTION))
        self.prove(regen=self.regen())
        self.refuses('Regenerated rebase proof: ' + PROJECTION + ' has mode 100755 at ' + self.reviewed + ', not 100644 as at BASE$')

    def reformat(self, files=None):
        """A regeneration commit from a formatter (FILES unused, as replay passes them): the projection's own document
        reindented by four spaces, its parsed content as it was."""
        path = self.worker / PROJECTION
        path.write_text(json.dumps(json.loads(path.read_text()), indent=4) + '\n')
        self.git(self.worker, 'add', PROJECTION)
        self.commit(self.worker, self.core.REGEN_MESSAGE)

    def nothing_to_regenerate(self, path=PROJECTION):
        return ('Regenerated rebase proof: the regeneration commit ' + self.reviewed + " changes no regenerated artifact's decoded "
                'content against BASE, so there is nothing to regenerate: it changes only the bytes or mode of ' + path + '$')

    def test_a_regeneration_that_only_reformats_the_projection_refuses_as_nothing_to_regenerate(self):
        # Standards r2 #1: the slice edits a.txt and then restores it and the old base's projection, so the regeneration
        # on BASE writes BASE's bytes and stages nothing; a formatter that only reindents the projection changes its
        # bytes, not its content. The control keeps the slice's a.txt, so the regeneration binds it.
        for restore in (False, True):
            with self.subTest('restored' if restore else 'control'):
                self.write(self.main, {'a.txt': 'a1\n', 'b.txt': 'b1\n'}, ROWS)
                self.commit(self.main, b'old base with a projection\n')
                self.git(self.worker, 'reset', '-q', '--hard', 'feature')
                self.write(self.worker, {'a.txt': 'a2\n'}, ROWS)
                self.commit(self.worker, b'slice edits a\n')
                if restore:
                    self.write(self.worker, {'a.txt': 'a1\n'}, ROWS)
                    self.commit(self.worker, b'slice restores a\n')
                self.rebind()
                self.accept()
                self.write(self.main, {'b.txt': 'b2\n'}, ROWS)
                self.commit(self.main, b'upstream edits b\n')
                self.base = self.git(self.main, 'rev-parse', 'HEAD')
                self.replay()
                self.write(self.worker, {}, ROWS)
                self.assertEqual(bool(self.git(self.worker, 'diff', '--cached', '--name-only')), not restore)
                self.commit(self.worker, self.core.REGEN_MESSAGE) if not restore else self.reformat()
                self.rebind()
                code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
                self.prove(regen=self.regen())
                if not restore:
                    self.assertEqual((code, result['verdict']), (0, 'PASS'), result)
                    self.core.authorization(self.v)
                    continue
                self.assertEqual((code, result['verdict']), (1, 'FAIL'))
                self.assertRegex(result['reason'], self.nothing_to_regenerate())
                self.refuses(self.nothing_to_regenerate())

    def test_a_replayed_commit_whose_delta_differs_is_named_with_the_path(self):
        # Spec r2 #1: the refusal names the commit pair and the path; a replayed commit that keeps the projection, which
        # the replay sets aside, is named as changing that regenerated artifact.
        self.regen_fixture()
        for name, change in (('projection', lambda: self.write(self.worker, {}, ROWS)), ('content', lambda: self.write(self.worker, {'s.txt': 'other\n'}))):
            with self.subTest(name):
                self.replay()
                replayed = self.git(self.worker, 'rev-list', '--reverse', 'feature..HEAD').split()
                accepted = self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split()
                self.git(self.worker, 'reset', '-q', '--hard', replayed[1])
                change()
                self.git(self.worker, 'commit', '-q', '--amend', '--no-edit')
                amended = self.git(self.worker, 'rev-parse', 'HEAD')
                self.git(self.worker, 'cherry-pick', replayed[2])
                self.regenerate()
                self.rebind()
                self.prove(regen=self.regen())
                self.refuses('Regenerated rebase proof: ' + accepted[1] + ' replayed as ' + amended + ': no commit delta differs outside '
                             'the regenerated artifacts, but ' + amended + ' changes the regenerated artifact ' + PROJECTION +
                             ', which the replay sets aside$' if name == 'projection' else
                             'Regenerated rebase proof commit delta differs outside the regenerated artifacts: ' + accepted[1] + ' vs ' +
                             amended + ' at s.txt$')

    def test_a_replayed_commit_that_keeps_the_projection_or_is_reworded_refuses(self):
        self.regen_fixture()
        self.replay()
        replayed = self.git(self.worker, 'rev-list', '--reverse', 'feature..HEAD').split()
        self.git(self.worker, 'reset', '-q', '--hard', replayed[1])
        self.write(self.worker, {}, ROWS)
        self.git(self.worker, 'commit', '-q', '--amend', '--no-edit')
        self.git(self.worker, 'cherry-pick', replayed[2])
        self.regenerate()
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('commit delta differs outside the regenerated artifacts')
        self.rebased()
        rebased = self.reviewed
        self.git(self.worker, 'reset', '-q', '--hard', rebased + '~1')
        self.git(self.worker, 'commit', '-q', '--amend', '-m', 'reworded')
        self.git(self.worker, 'cherry-pick', rebased)
        self.rebind()
        self.prove(regen=self.regen())
        self.refuses('Rebase proof commit message differs')

    # fields
    def test_malformed_regen_fields_the_light_lane_and_a_wrong_path_list_refuse(self):
        self.regen_fixture()
        self.rebased()
        cases = [('rule', 'Invalid regenerated rebase proof', self.regen(rule='code-regen-v0')),
                 ('chain', 'Invalid regenerated rebase proof', self.regen(chain='pnpm -s catalog:launch-inventory --verify --write')),
                 ('extra key', 'Invalid regenerated rebase proof', self.regen(commit=self.reviewed)),
                 ('not a dict', 'Invalid regenerated rebase proof', [PROJECTION]),
                 ('path list', 'Regenerated rebase proof path list mismatch', self.regen(paths=[]))]
        for name, pattern, regen in cases:
            with self.subTest(name):
                self.prove(regen=regen)
                self.refuses(pattern)
        config = self.prove(regen=self.regen())
        config['lane'] = dict(mode='light', rule='light-lane-v1', paths=[])
        self.write_config(config)
        self.refuses('does not combine with the light lane')
        config = self.prove(regen=self.regen())
        config['rebaseProof']['unknown'] = 1
        self.write_config(config)
        self.refuses('Invalid rebase proof')

    # CLI and scope
    def test_cli_prints_the_regenerated_field_which_the_gate_accepts(self):
        self.regen_fixture()
        self.rebased()
        code, result = self.cli('--regenerated', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict'], result['rebaseProof']),
                         (0, 'PASS', dict(oldBase=self.old_base, accepted=self.accepted, acceptedTree=self.accepted_tree, regen=self.regen())))
        config = self.prove()
        config['rebaseProof'] = result['rebaseProof']
        self.write_config(config)
        self.core.authorization(self.v)
        code, result = self.cli(self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))

    def test_completion_scope_names_the_regenerated_paths_and_chain(self):
        proof = dict(oldBase='1' * 40, accepted='2' * 40, acceptedTree='3' * 40)
        carried = '; reviews accepted at ' + '2' * 40 + ' on ' + '1' * 40 + ' carried by the mechanical-rebase proof'
        self.assertEqual(self.core.rebase_suffix(proof), carried)
        self.assertEqual(self.core.rebase_suffix(dict(proof, regen=self.regen())),
                         carried + ' with ' + PROJECTION + ' regenerated (' + self.core.REGEN_RULE + ': ' + self.core.REGEN_CHAIN +
                         '; rows unchanged, keyed files the union of both sides)')


DOC = 'docs/catalog-import/releases.md'


def numbered(inserts=None, count=20):
    """A twenty-line document with INSERTS, {line number: text}, each added after its line."""
    return ''.join('entry %d\n' % number + ''.join(line + '\n' for line in (inserts or {}).get(number, ())) for number in range(1, count + 1))


def scripts_json(*added):
    """package.json whose scripts block holds twelve scripts, with ADDED (after, name) pairs each after its script."""
    rows = []
    for number in range(1, 13):
        rows.append('    "s%d": "run %d"' % (number, number))
        rows += ['    "%s": "%s"' % (name, name) for after, name in added if after == number]
    return '{\n  "scripts": {\n' + ',\n'.join(rows) + '\n  }\n}\n'


class PatchEqualRebaseProofTest(unittest.TestCase):
    """A code slice whose overlap with the base movement, outside the regenerated artifacts, Git merges cleanly,
    replayed commit by commit (patch-equal-v1): each replayed commit has its reviewed commit's patch-id over the
    paths outside the regenerated set and its message, and REVIEWED is Git's clean merge there; with an overlap in
    the regenerated artifacts too, the regenerated proof covers them. Synthetic Git fixtures prove the contract only;
    the three passing cases are 2026-11-13's (label-reasons, the cutover operator, the companion slice)."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    accept, rebind, prove, write_config, refuses, cli = (RebaseProofTest.accept, RebaseProofTest.rebind, RebaseProofTest.prove,
                                                          RebaseProofTest.write_config, RebaseProofTest.refuses, RebaseProofTest.cli)
    write, commit, regenerate, regen = (RegeneratedRebaseProofTest.write, RegeneratedRebaseProofTest.commit,
                                        RegeneratedRebaseProofTest.regenerate, RegeneratedRebaseProofTest.regen)
    reformat, nothing_to_regenerate = RegeneratedRebaseProofTest.reformat, RegeneratedRebaseProofTest.nothing_to_regenerate

    def overlap_fixture(self, path, old, slice_, upstream, rows=None, slice_rows=None, base_regenerates=True, later_text=None):
        """The old base holds PATH as OLD (and, with ROWS, a projection binding a.txt and b.txt); the slice edits PATH
        to SLICE_ (with a.txt, regenerating the projection to SLICE_ROWS) and then adds s.txt, and, with LATER_TEXT, sets
        PATH to LATER_TEXT in a third commit; the base edits PATH to UPSTREAM and b.txt (regenerating the projection), or,
        without BASE_REGENERATES, PATH alone. The slice is accepted on the old base."""
        self.write(self.main, {path: old, 'a.txt': 'a1\n', 'b.txt': 'b1\n'}, rows)
        self.commit(self.main, b'old base\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {path: slice_, **({'a.txt': 'a2\n'} if rows else {})}, slice_rows or rows)
        self.commit(self.worker, b'slice edits ' + path.encode() + b'\n')
        self.write(self.worker, {'s.txt': 'slice\n'})
        self.commit(self.worker, b'slice adds s\n')
        if later_text is not None:
            self.write(self.worker, {path: later_text})
            self.commit(self.worker, b'slice sets ' + path.encode() + b' again\n')
        self.rebind()
        self.accept()
        self.write(self.main, {path: upstream, 'b.txt': 'b2\n'}, rows) if base_regenerates else self.write(self.main, {path: upstream})
        self.commit(self.main, b'upstream edits ' + path.encode() + b'\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')

    def replay(self, regenerated=False, files=None):
        """code-rebase.sh's replay: each accepted commit cherry-picked onto the new base (with the regenerated
        artifacts at the base side when REGENERATED, then regenerated with FILES), keeping its message, an originally
        empty commit as an empty commit; then rebind."""
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        for commit in self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split():
            picked = subprocess.run(['git', '-C', self.worker, 'cherry-pick', '--no-commit', commit], capture_output=True).returncode
            if regenerated:
                for path in self.core.REGEN_PATHS:
                    if subprocess.run(['git', '-C', self.worker, 'cat-file', '-e', 'HEAD:' + path], capture_output=True).returncode == 0:
                        self.git(self.worker, 'checkout', '-q', 'HEAD', '--', path)
            self.assertFalse(self.git(self.worker, 'diff', '--name-only', '--diff-filter=U'), 'the replay conflicts')
            self.assertTrue(picked == 0 or regenerated, 'the replay failed')
            empty = not self.git(self.worker, 'diff-tree', '-r', '--no-commit-id', '--name-only', commit)
            if empty or subprocess.run(['git', '-C', self.worker, 'diff', '--cached', '--quiet', 'HEAD']).returncode:
                self.git(self.worker, 'commit', '-q', '--allow-empty', '--cleanup=verbatim', '-C', commit)
        if regenerated:
            self.regenerate(files=files)
        self.rebind()

    def checkpoint(self):
        """Append an empty reviewed commit to the accepted slice, as a worker's checkpoint, and accept it."""
        self.git(self.worker, 'reset', '-q', '--hard', self.accepted)
        self.git(self.worker, 'commit', '-q', '--allow-empty', '-m', 'checkpoint')
        self.accepted, self.accepted_tree = self.git(self.worker, 'rev-parse', 'HEAD'), self.git(self.worker, 'rev-parse', 'HEAD^{tree}')

    def equal(self, *paths, **fields):
        return {**dict(rule=self.core.PATCH_RULE, paths=list(paths)), **fields}

    def passes(self, paths, regen=None):
        summary = self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)
        self.assertEqual(summary['patchEqual'], self.equal(*paths))
        self.assertEqual(summary.get('regen'), regen)
        self.prove(patchEqual=self.equal(*paths), **(dict(regen=regen) if regen else {}))
        self.assertEqual(self.core.authorization(self.v)['rebaseProof']['accepted'], self.accepted)
        return summary

    # 2026-11-13's three cases pass
    def test_a_document_both_sides_added_to_passes_where_the_mechanical_proof_refuses(self):
        # label-reasons against the party scope in campaign-mvp.md; the companion slice against the operator in releases.md.
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}))
        self.replay()
        self.assertEqual((self.worker / DOC).read_text(), numbered({3: ['slice entry'], 15: ['base entry']}))
        summary = self.passes([DOC])
        self.assertEqual(summary, dict(oldBase=self.old_base, accepted=self.accepted, base=self.base, reviewed=self.reviewed,
                                       commits=2, paths=2, patchEqual=self.equal(DOC)))
        self.prove()
        self.refuses('Rebase proof commit delta differs')
        self.prove(regen=self.regen())
        self.refuses('Regenerated rebase proof: overlap outside the regenerated artifacts: ' + DOC + '$')

    def test_package_scripts_both_sides_added_pass(self):
        # The cutover operator against the party scope in package.json.
        self.overlap_fixture('package.json', scripts_json(), scripts_json((2, 'slice:op')), scripts_json((10, 'party:scope')))
        self.replay()
        self.assertEqual((self.worker / 'package.json').read_text(), scripts_json((2, 'slice:op'), (10, 'party:scope')))
        self.passes(['package.json'])

    def test_a_document_overlap_plus_the_projections_bindings_passes_with_the_regenerated_proof(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS)
        self.replay(regenerated=True)
        regen = self.regen(paths=[PROJECTION])
        summary = self.passes([DOC], regen=regen)
        self.assertEqual(summary['commits'], 3)
        self.prove(patchEqual=self.equal(DOC))
        self.refuses('overlap includes the regenerated artifacts ' + PROJECTION + ', so the proof needs its regen field')
        self.prove(regen=regen)
        self.refuses('Regenerated rebase proof: overlap outside the regenerated artifacts: ' + DOC + '$')

    # code-rebase-overlap: a path one commit changes and a later one restores is in the overlap
    def test_a_path_a_commit_changes_and_a_later_one_restores_is_in_the_overlap(self):
        # maxima-promote-1 (2026-11-21): the slice's net diff leaves the file alone, the base movement changes it, and
        # Git replays every commit cleanly; the patch-equal proof carries it, the result holding the base's file.
        for rows in (None, ROWS):
            with self.subTest('with the projection' if rows else 'alone'):
                self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=rows,
                                     later_text=numbered())
                self.assertNotIn(DOC, self.git(self.worker, 'diff', '--name-only', self.old_base, self.accepted).split())
                self.replay(regenerated=bool(rows))
                self.assertEqual(self.git(self.worker, 'rev-parse', self.reviewed + ':' + DOC), self.git(self.worker, 'rev-parse', self.base + ':' + DOC))
                regen = self.regen(paths=[PROJECTION]) if rows else None
                self.assertEqual(self.passes([DOC], regen=regen)['commits'], 4 if rows else 3)
                self.prove(**(dict(regen=regen) if rows else {}))
                self.refuses('Regenerated rebase proof: overlap outside the regenerated artifacts: ' + DOC + '$' if rows
                             else 'Rebase proof commit delta differs')

    def test_a_path_a_later_commit_changes_again_without_restoring_it_passes_as_before(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS,
                             later_text=numbered({3: ['slice entry, kept']}))
        self.assertIn(DOC, self.git(self.worker, 'diff', '--name-only', self.old_base, self.accepted).split())
        self.replay(regenerated=True)
        self.assertEqual((self.worker / DOC).read_text(), numbered({3: ['slice entry, kept'], 15: ['base entry']}))
        self.passes([DOC], regen=self.regen(paths=[PROJECTION]))

    def apply_replay(self, regenerated=False, rebase=False):
        """A hand replay Git's cherry-pick would refuse: each accepted commit's patch put on with `git apply`, which
        takes a hunk at an offset where its context matches (or, with REBASE, `git rebase --apply`); with REGENERATED
        the regenerated artifacts left out and then regenerated; then rebind."""
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        if rebase:
            self.git(self.worker, 'reset', '-q', '--hard', self.accepted)
            self.git(self.worker, 'rebase', '-q', '--apply', 'feature')
        for commit in [] if rebase else self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split():
            aside = [':(exclude)' + path for path in self.core.REGEN_PATHS] if regenerated else []
            patch = subprocess.check_output(['git', '-C', self.worker, 'diff', commit + '^', commit, '--', '.', *aside])
            subprocess.run(['git', '-C', self.worker, 'apply', '--index'], input=patch, check=True, capture_output=True)
            self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', commit)
        if regenerated:
            self.regenerate()
        self.rebind()

    def test_each_replayed_commit_must_be_gits_clean_replay_of_its_reviewed_commit(self):
        # Standards and Spec r1 #1: the base edits the first of two matching windows, the slice edits it and later
        # restores it; a hand replay puts both patches on the second window, where they cancel. Each patch-id matches,
        # f is BASE's at REVIEWED and the net merge holds, but Git's own replay of the first commit conflicts.
        for rows, rebase in ((None, False), (None, True), (ROWS, False)):
            with self.subTest(projection=bool(rows), rebase=rebase):
                self.overlap_fixture('f', two_windows(1, 1), two_windows(2, 1), two_windows(3, 1), rows=rows, later_text=two_windows(1, 1))
                first = self.git(self.worker, 'rev-parse', self.accepted + '~2')
                self.assertEqual(subprocess.run(['git', '-C', self.worker, 'merge-tree', '--write-tree', '--merge-base=' + first + '^',
                                                 'feature', first], capture_output=True).returncode, 1, "Git's replay conflicts")
                self.apply_replay(regenerated=bool(rows), rebase=rebase)
                self.assertEqual(self.git(self.worker, 'rev-parse', self.reviewed + ':f'), self.git(self.worker, 'rev-parse', self.base + ':f'))
                self.prove(patchEqual=self.equal('f'), **(dict(regen=self.regen(paths=[PROJECTION])) if rows else {}))
                replayed = self.git(self.worker, 'rev-list', '--reverse', self.base + '..' + self.reviewed).split()[0]
                message = 'Patch-equal rebase proof: ' + first + ' replayed as ' + replayed + ": Git's replay of it conflicts at f$"
                self.refuses(message)
                with self.assertRaisesRegex(RuntimeError, message):
                    self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)

    def test_a_clean_replay_of_the_two_windows_passes(self):
        # The control: the base edits the second window, so Git replays the slice's edit of the first and its restore.
        self.overlap_fixture('f', two_windows(1, 1), two_windows(2, 1), two_windows(1, 3), later_text=two_windows(1, 1))
        self.replay()
        self.assertEqual((self.worker / 'f').read_text(), two_windows(1, 3))
        self.passes(['f'])

    def test_a_regeneration_that_only_reformats_the_projection_refuses_as_nothing_to_regenerate(self):
        # Standards r2 #1, with a document overlap: the slice restores a.txt and the projection, so a regeneration on
        # BASE stages nothing and a reindented projection is a formatter's change, not a regeneration. The control
        # leaves the slice's a.txt, so the regeneration binds it.
        for restore in (False, True):
            with self.subTest('restored' if restore else 'control'):
                self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS)
                if restore:
                    self.git(self.worker, 'reset', '-q', '--hard', self.accepted)
                    self.write(self.worker, {'a.txt': 'a1\n'}, ROWS)
                    self.commit(self.worker, b'slice restores a and the projection\n')
                    self.accepted, self.accepted_tree = self.git(self.worker, 'rev-parse', 'HEAD'), self.git(self.worker, 'rev-parse', 'HEAD^{tree}')
                    self.regenerate = self.reformat
                self.replay(regenerated=True)
                code, result = self.cli('--patch-equal', self.worker, self.old_base, self.accepted, self.base)
                self.prove(patchEqual=self.equal(DOC), regen=self.regen(paths=[PROJECTION]))
                if not restore:
                    self.assertEqual((code, result['verdict']), (0, 'PASS'), result)
                    self.core.authorization(self.v)
                    continue
                self.assertEqual(self.git(self.worker, 'diff', '-w', self.base, self.reviewed, '--', PROJECTION), '')
                self.assertEqual((code, result['verdict']), (1, 'FAIL'))
                self.assertRegex(result['reason'], self.nothing_to_regenerate())
                self.refuses(self.nothing_to_regenerate())

    def test_a_regeneration_that_changes_only_a_mode_refuses_as_nothing_to_regenerate(self):
        # Standards r1 #2: the slice restores the projection and its input, so a regeneration on BASE writes BASE's
        # bytes; a regeneration commit that only makes the projection executable changes nothing and refuses.
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS)
        self.git(self.worker, 'reset', '-q', '--hard', self.accepted)
        self.write(self.worker, {'a.txt': 'a1\n'}, ROWS)
        self.commit(self.worker, b'slice restores a and the projection\n')
        self.accepted, self.accepted_tree = self.git(self.worker, 'rev-parse', 'HEAD'), self.git(self.worker, 'rev-parse', 'HEAD^{tree}')
        self.assertNotIn(PROJECTION, self.git(self.worker, 'diff', '--name-only', self.old_base, self.accepted).split())

        def mode_only(files=None):
            (self.worker / PROJECTION).chmod(0o755)
            self.git(self.worker, 'add', PROJECTION)
            self.commit(self.worker, self.core.REGEN_MESSAGE)
        self.regenerate = mode_only
        self.replay(regenerated=True)
        self.assertEqual(self.git(self.worker, 'diff-tree', '-r', '--no-commit-id', 'HEAD').split()[:2], [':100644', '100755'])
        self.prove(patchEqual=self.equal(DOC), regen=self.regen(paths=[PROJECTION]))
        self.refuses(self.nothing_to_regenerate())
        with self.assertRaisesRegex(RuntimeError, self.nothing_to_regenerate()):
            self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)

    # what still refuses
    def test_adjacent_additions_that_git_conflicts_on_refuse_even_when_resolved_by_hand(self):
        self.overlap_fixture(DOC, numbered(), numbered({10: ['slice entry']}), numbered({10: ['base entry']}))
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.assertNotEqual(subprocess.run(['git', '-C', self.worker, 'cherry-pick', self.accepted + '^'], capture_output=True).returncode, 0)
        self.write(self.worker, {DOC: numbered({10: ['base entry', 'slice entry']})})
        self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', self.accepted + '^')
        self.git(self.worker, 'cherry-pick', self.accepted)
        self.rebind()
        self.prove(patchEqual=self.equal(DOC))
        self.refuses('Patch-equal rebase proof: [0-9a-f]{40} replayed as [0-9a-f]{40} changes ' + DOC + r' differently \(patch-id\)$')
        old = self.git(self.worker, 'rev-parse', self.accepted + '^')
        with self.assertRaisesRegex(RuntimeError, old + ' replayed as ' + self.git(self.worker, 'rev-parse', 'HEAD^') + ' changes ' + DOC):
            self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)

    def test_a_clean_merge_whose_context_changed_refuses(self):
        # Git merges an edit one line away cleanly, but the replayed hunk's context is not the reviewed one.
        self.overlap_fixture(DOC, numbered(), numbered({5: ['slice entry']}), numbered().replace('entry 7\n', 'entry 7, amended\n'))
        self.replay()
        self.prove(patchEqual=self.equal(DOC))
        self.refuses('replayed as [0-9a-f]{40} changes ' + DOC + r' differently \(patch-id\)$')

    def test_a_replay_that_drops_or_changes_a_hunk_or_a_mode_refuses(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry'], 18: ['slice tail']}), numbered({12: ['base entry']}))

        def mode():
            (self.worker / DOC).chmod(0o755)
        cases = [('dropped hunk', numbered({3: ['slice entry'], 12: ['base entry']}), r'\(patch-id\)$'),
                 ('changed content', numbered({3: ['slice entry!'], 12: ['base entry'], 18: ['slice tail']}), r'\(patch-id\)$'),
                 ('mode', mode, r'\(mode or status\)$')]
        for name, change, pattern in cases:
            with self.subTest(name):
                self.replay()
                first = self.git(self.worker, 'rev-parse', 'HEAD^')
                if callable(change):
                    change()
                else:
                    self.write(self.worker, {DOC: change})
                self.git(self.worker, 'reset', '-q', '--soft', first + '^')
                self.git(self.worker, 'add', DOC)
                self.git(self.worker, 'reset', '-q', 's.txt')
                (self.worker / 's.txt').unlink()
                self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', first)
                self.git(self.worker, 'cherry-pick', self.accepted)
                self.rebind()
                self.prove(patchEqual=self.equal(DOC))
                self.refuses(r'Patch-equal rebase proof: [0-9a-f]{40} replayed as [0-9a-f]{40} changes ' + DOC + ' differently ' + pattern)

    def test_a_hunk_replayed_at_an_offset_refuses_by_the_net_merge(self):
        # Each replayed patch has the reviewed patch-id (same context, other place); Git's merge holds the other window.
        self.overlap_fixture('f', two_windows(1, 1), two_windows(2, 1), two_windows(2, 1) + 'base tail\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        for commit in self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split():
            patch = subprocess.check_output(['git', '-C', self.worker, 'diff', commit + '^', commit])
            subprocess.run(['git', '-C', self.worker, 'apply', '--index'], input=patch, check=True, capture_output=True)
            self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', commit)
        self.assertEqual((self.worker / 'f').read_text(), two_windows(2, 2) + 'base tail\n')
        self.rebind()
        self.prove(patchEqual=self.equal('f'))
        self.refuses("REVIEWED is not Git's clean merge of the slice onto BASE: f$")

    def test_a_hunk_replayed_at_an_offset_where_git_conflicts_refuses_by_the_net_merge(self):
        # Standards r2 #2, the endpoint check's other refusal: the base and the slice both edit the first window, which
        # Git's merge conflicts on; `git apply` puts the slice's hunk on the second window, so its patch-id matches.
        self.overlap_fixture('f', two_windows(1, 1), two_windows(2, 1), two_windows(3, 1))
        self.apply_replay()
        self.assertEqual((self.worker / 'f').read_text(), two_windows(3, 2))
        self.prove(patchEqual=self.equal('f'))
        self.refuses('Patch-equal rebase proof: Git does not merge the slice onto BASE cleanly: f$')

    def test_a_commit_replayed_elsewhere_whose_net_result_is_gits_refuses_by_the_replay(self):
        # Standards r2 #2, the replay's other refusal: Git replays each commit cleanly into the first window, and the
        # net merge holds, the slice's edit being restored; a replay that edits and restores the second window has the
        # same patch-ids and the same REVIEWED tree, but its first commit is not Git's replay of the reviewed one.
        self.overlap_fixture('f', two_windows(1, 1), two_windows(2, 1), two_windows(1, 1) + 'base tail\n', later_text=two_windows(1, 1))
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        accepted = self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split()
        for commit, files in zip(accepted, ({'f': two_windows(1, 2) + 'base tail\n'}, {'s.txt': 'slice\n'}, {'f': two_windows(1, 1) + 'base tail\n'})):
            self.write(self.worker, files)
            self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', commit)
        self.rebind()
        replayed = self.git(self.worker, 'rev-list', '--reverse', self.base + '..' + self.reviewed).split()[0]
        self.prove(patchEqual=self.equal('f'))
        self.refuses('Patch-equal rebase proof: ' + accepted[0] + ' replayed as ' + replayed + " differs from Git's replay of it at f$")

    def test_changed_added_or_dropped_commits_and_a_nonlinear_chain_refuse(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}))
        self.replay()
        rebased = self.reviewed
        cases = [('reworded', 'Rebase proof commit message differs', lambda: self.git(self.worker, 'commit', '-q', '--amend', '-m', 'reworded')),
                 ('added', 'Patch-equal rebase proof commit count differs: 2 kept vs 3 replayed',
                  lambda: self.write(self.worker, {'x.txt': 'x\n'}) or self.git(self.worker, 'commit', '-qm', 'extra')),
                 ('dropped', 'Patch-equal rebase proof commit count differs: 2 kept vs 1 replayed',
                  lambda: self.git(self.worker, 'reset', '-q', '--hard', 'HEAD^'))]
        for name, pattern, change in cases:
            with self.subTest(name):
                self.git(self.worker, 'reset', '-q', '--hard', rebased)
                change()
                self.rebind()
                self.prove(patchEqual=self.equal(DOC))
                self.refuses(pattern)
        self.git(self.worker, 'reset', '-q', '--hard', rebased)
        merge = self.git(self.worker, 'commit-tree', rebased + '^{tree}', '-p', rebased, '-p', self.old_base, '-m', 'merge')
        self.git(self.worker, 'reset', '-q', '--hard', merge)
        self.rebind()
        self.prove(patchEqual=self.equal(DOC))
        self.refuses('Rebase proof chain is empty or non-linear')

    def test_regenerated_refusals_hold_slice_rows_and_keyed_conflicts(self):
        # A slice that changes rows of a regenerated artifact is regen-carry's, a later slice: still refused.
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS,
                             slice_rows=[dict(key='pf1/a', verified=[])])
        self.replay(regenerated=True)
        self.prove(patchEqual=self.equal(DOC), regen=self.regen(paths=[PROJECTION]))
        self.refuses('the reviewed slice changes rows of ' + PROJECTION)
        assessed = RegeneratedRebaseProofTest.assessed
        self.git(self.main, 'reset', '-q', '--hard', self.old_base)
        self.write(self.main, {ASSESSMENTS: assessed('r1', 's1')}, ROWS)
        self.commit(self.main, b'old base with assessments\n')
        old = self.git(self.main, 'rev-parse', 'HEAD')
        self.git(self.worker, 'reset', '-q', '--hard', old)
        self.write(self.worker, {DOC: numbered({3: ['slice entry']}), ASSESSMENTS: assessed('r9', 's2')}, ROWS)
        self.commit(self.worker, b'slice rewords both keys\n')
        self.rebind()
        self.accept()
        self.write(self.main, {DOC: numbered({15: ['base entry']}), ASSESSMENTS: assessed('r2', 's1')}, ROWS)
        self.commit(self.main, b'upstream rewords k/base\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.replay(regenerated=True, files={ASSESSMENTS: assessed('r2', 's2')})
        self.prove(patchEqual=self.equal(DOC), regen=self.regen(paths=[ASSESSMENTS]))
        self.refuses('the reviewed slice and the base movement change ' + ASSESSMENTS + ' entries differently: k/base$')

    def test_a_slice_that_changes_rows_refuses_without_a_regenerated_overlap(self):
        # Spec r1 #1: the base moves the document only, so the projection the slice changed is outside the overlap.
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS,
                             slice_rows=[dict(key='pf1/a', verified=[])], base_regenerates=False)
        self.replay()
        self.prove(patchEqual=self.equal(DOC))
        self.refuses('the reviewed slice changes rows of ' + PROJECTION)
        with self.assertRaisesRegex(RuntimeError, 'the reviewed slice changes rows of ' + PROJECTION):
            self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)

    def test_a_slice_that_changes_only_bindings_outside_the_overlap_is_carried_byte_for_byte(self):
        # The slice rebinds the projection to its a.txt; the base leaves the projection and its inputs alone, so the
        # replay carries the slice's projection unchanged, under the patch-id, and nothing is regenerated.
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS,
                             base_regenerates=False)
        self.replay()
        self.passes([DOC])
        self.assertEqual(self.git(self.worker, 'rev-parse', self.reviewed + ':' + PROJECTION),
                         self.git(self.worker, 'rev-parse', self.accepted + ':' + PROJECTION))

    def test_a_replay_that_loses_an_empty_reviewed_commit_refuses(self):
        # Spec r1 #2, Standards r1 #1: `git rebase --no-keep-empty` drops the checkpoint; the whole chain is compared.
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}))
        self.checkpoint()
        self.git(self.worker, 'rebase', '-q', '--no-keep-empty', 'feature')
        self.rebind()
        self.prove(patchEqual=self.equal(DOC))
        self.refuses('Patch-equal rebase proof commit count differs: 3 kept vs 2 replayed')
        self.git(self.worker, 'reset', '-q', '--hard', self.accepted)
        self.git(self.worker, 'rebase', '-q', '--keep-empty', 'feature')
        self.rebind()
        self.assertEqual(self.passes([DOC])['commits'], 3)

    def test_with_regeneration_only_a_commit_emptied_by_setting_the_artifacts_aside_is_dropped(self):
        # The regenerated replay drops the slice's projection-only commit (its only change is set aside), but an
        # originally empty commit is the reviewed chain's and must be replayed.
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS)
        self.git(self.worker, 'reset', '-q', '--hard', self.accepted)
        self.write(self.worker, {'a.txt': 'a3\n'})
        self.commit(self.worker, b'slice edits a again\n')
        self.write(self.worker, {}, ROWS)
        self.commit(self.worker, b'regenerate the projection\n')
        self.accepted = self.git(self.worker, 'rev-parse', 'HEAD')
        self.checkpoint()
        self.replay(regenerated=True)
        self.assertEqual(self.git(self.worker, 'log', '--format=%s', self.base + '..HEAD').splitlines(),
                         [self.core.REGEN_MESSAGE.decode().strip(), 'checkpoint', 'slice edits a again', 'slice adds s', 'slice edits ' + DOC])
        self.assertEqual(self.passes([DOC], regen=self.regen(paths=[PROJECTION]))['commits'], 5)
        replayed = self.reviewed
        self.git(self.worker, 'reset', '-q', '--hard', replayed + '~2')
        self.git(self.worker, 'cherry-pick', replayed)
        self.rebind()
        self.prove(patchEqual=self.equal(DOC), regen=self.regen(paths=[PROJECTION]))
        self.refuses('Patch-equal rebase proof commit count differs: 4 kept vs 3 replayed')

    def test_without_an_overlap_outside_the_regenerated_artifacts_the_other_proofs_apply(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered())
        self.git(self.main, 'reset', '-q', '--hard', self.old_base)
        self.write(self.main, {'c.txt': 'unrelated\n'})
        self.commit(self.main, b'unrelated upstream change\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.replay()
        self.prove(patchEqual=self.equal(DOC))
        self.refuses('Patch-equal rebase proof: no overlap outside the regenerated artifacts; use the mechanical or the regenerated proof')
        self.prove()
        self.core.authorization(self.v)

    # fields, CLI and scope
    def test_malformed_fields_and_a_wrong_path_list_refuse(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}))
        self.replay()
        cases = [('rule', 'Invalid patch-equal rebase proof', self.equal(DOC, rule='patch-equal-v0')),
                 ('extra key', 'Invalid patch-equal rebase proof', self.equal(DOC, commit=self.reviewed)),
                 ('unsorted', 'Invalid patch-equal rebase proof', self.equal('z.txt', DOC)),
                 ('empty', 'Invalid patch-equal rebase proof', self.equal()),
                 ('not a dict', 'Invalid patch-equal rebase proof', [DOC]),
                 ('path list', 'Patch-equal rebase proof path list mismatch', self.equal('a.txt', DOC)),
                 ('regen claimed', 'the overlap has no regenerated artifact, so the proof takes no regen field', None)]
        for name, pattern, equal in cases:
            with self.subTest(name):
                fields = dict(patchEqual=self.equal(DOC), regen=self.regen()) if equal is None else dict(patchEqual=equal)
                self.prove(**fields)
                self.refuses(pattern)

    def test_the_light_lane_combines_with_the_patch_equal_proof_only_without_regeneration(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS)
        self.replay(regenerated=True)
        config = self.prove(patchEqual=self.equal(DOC), regen=self.regen(paths=[PROJECTION]))
        config['lane'] = dict(mode='light', rule='light-lane-v1', paths=[])
        self.write_config(config)
        self.refuses('does not combine with the light lane')

    def test_cli_prints_the_patch_equal_field_which_the_gate_accepts(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}), rows=ROWS)
        self.replay(regenerated=True)
        code, result = self.cli('--patch-equal', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict'], result['rebaseProof']),
                         (0, 'PASS', dict(oldBase=self.old_base, accepted=self.accepted, acceptedTree=self.accepted_tree,
                                          patchEqual=self.equal(DOC), regen=self.regen(paths=[PROJECTION]))))
        config = self.prove()
        config['rebaseProof'] = result['rebaseProof']
        self.write_config(config)
        self.core.authorization(self.v)
        for flags in ((), ('--regenerated',)):
            code, result = self.cli(*flags, self.worker, self.old_base, self.accepted, self.base)
            self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.git(self.worker, 'commit', '-q', '--amend', '-m', 'reworded')
        code, result = self.cli('--patch-equal', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['verdict']), (1, 'FAIL'))
        self.assertIn('last commit is not the regeneration commit', result['reason'])

    def test_completion_scope_names_the_merged_paths(self):
        proof = dict(oldBase='1' * 40, accepted='2' * 40, acceptedTree='3' * 40)
        carried = '; reviews accepted at ' + '2' * 40 + ' on ' + '1' * 40 + ' carried by the mechanical-rebase proof'
        merged = (' with ' + DOC + ' merged by Git (' + self.core.PATCH_RULE + ': each replayed commit has its reviewed patch-id and message, '
                  "and REVIEWED is Git's clean merge there)")
        self.assertEqual(self.core.rebase_suffix(dict(proof, patchEqual=self.equal(DOC))), carried + merged)
        self.assertEqual(self.core.rebase_suffix(dict(proof, patchEqual=self.equal(DOC), regen=self.regen())),
                         carried + merged + ' and ' + PROJECTION + ' regenerated (' + self.core.REGEN_RULE + ': ' + self.core.REGEN_CHAIN +
                         '; rows unchanged, keyed files the union of both sides)')

    def test_a_regenerated_proof_with_an_earlier_chain_is_valid_in_shape(self):
        # pbl-notice-rows: the chain no longer regenerates the notice authority. A gate spec written with one of the
        # three chains before it (with the notice step; also without the scripted match's check; also with the
        # repeated --verify --check rebase-patch-equal dropped) is accepted in shape; its re-proof runs with today's
        # REGEN_PATHS.
        notice_steps = ('pnpm install --offline; keyed union (catalog:merge FILE --base OLD --ours NEW --theirs ACC); '
                        'notice authority (prep-regen.ts notices); catalog:launch-inventory --write; '
                        'catalog:launch-inventory --verify --write; launch-document pin (prep-regen.ts pin); '
                        'catalog:launch-inventory --check')
        current = ('pnpm install --offline; keyed union (catalog:merge FILE --base OLD --ours NEW --theirs ACC); '
                   'catalog:launch-inventory --write; catalog:launch-inventory --verify --write; '
                   'launch-document pin (prep-regen.ts pin); catalog:launch-inventory --check; '
                   'catalog:attribution-227-matches --check')
        self.assertEqual(self.core.REGEN_CHAIN, current)
        self.assertEqual(self.core.REGEN_CHAINS, (
            current, notice_steps + '; catalog:attribution-227-matches --check', notice_steps,
            notice_steps + '; catalog:launch-inventory --verify --check'))
        for chain in self.core.REGEN_CHAINS:
            self.core.require_rebase_shape(dict(oldBase='1' * 40, accepted='2' * 40, acceptedTree='3' * 40,
                                                regen=self.regen(chain=chain)))
        # A chain no longer listed is refused: the current steps with the repeated --verify --check.
        for chain in (current.removesuffix('; catalog:attribution-227-matches --check') + '; catalog:launch-inventory --verify --check',
                      current.removesuffix('; catalog:attribution-227-matches --check')):
            with self.subTest(chain=chain), self.assertRaisesRegex(self.core.ProofRefusal, 'Invalid regenerated rebase proof'):
                self.core.require_rebase_shape(dict(oldBase='1' * 40, accepted='2' * 40, acceptedTree='3' * 40,
                                                    regen=self.regen(chain=chain)))

    def test_the_notice_authority_and_the_authority_are_not_regenerated(self):
        # pbl-notice-rows: a code slice regenerates the manifest, the overview, the projection and the pin, and merges
        # the two keyed files; the notice authority is gone and the authority's one generated fact, its Registry
        # binding, is never a code slice's to move.
        self.assertEqual(sorted(self.core.REGEN_PATHS), sorted([
            'src/lib/catalog/data/attribution-assessments.json', 'src/lib/catalog/data/attribution-evidence.json',
            'scripts/catalog/scopes/campaign-mvp-v1.json', 'docs/catalog-import/campaign-mvp-inventory.md',
            'scripts/catalog/scopes/campaign-mvp-v1.verification.json', 'tests/catalog/launch-document.test.ts']))



RECEIPTS = 'scripts/catalog/review-receipts.json'


def receipt(name, covers=1, report=None):
    """A T3 review receipt in the shape the record step writes (runId, reportSha256, covers, evidence), its hashes
    derived from NAME (and REPORT, the report copy's bytes, when given)."""
    def hashed(*parts):
        return hashlib.sha256('/'.join((name, *map(str, parts))).encode()).hexdigest()
    return dict(runId='t3-review-' + hashed('run'), reportSha256=hashlib.sha256(report).hexdigest() if report else hashed('report'),
                covers=[dict(id='structure everythingpath/%s-%d [description] sha256:%s' % (name, number, hashed('source', number)),
                             sources=[dict(subject='everythingpath/%s-%d' % (name, number), sourceSha256=hashed('source', number))],
                             payloadSha256=hashed('payload', number)) for number in range(1, covers + 1)],
                evidence=dict(kind='t3', sha256=hashed('evidence'), reviewedCommit=hashed('commit')[:40]))


def receipts_text(*receipts, indent=2):
    """review-receipts.json as the record step writes it: JSON.stringify(value, null, 2) and a newline."""
    return json.dumps(dict(receipts=list(receipts)), indent=indent) + '\n'


class ReceiptsUnionRebaseProofTest(unittest.TestCase):
    """A code slice that added a review receipt rebased over a base that gained another one (receipts-union-v1): Git
    conflicts at the tail of review-receipts.json, and the replay resolves the file as the base's receipts, unchanged and
    in order, followed by the slice's, which the record step appends, in the writer's bytes. The patch-equal proof
    compares every other path as before and proves the file by this rule. Synthetic Git fixtures prove the contract only;
    the last case has the shapes of 2026-11-22's two receipts (the Ranger batch's on the base, the Alchemist's on the slice)."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    accept, rebind, prove, write_config, refuses = (RebaseProofTest.accept, RebaseProofTest.rebind, RebaseProofTest.prove,
                                                    RebaseProofTest.write_config, RebaseProofTest.refuses)
    write, commit, regenerate, regen = (RegeneratedRebaseProofTest.write, RegeneratedRebaseProofTest.commit,
                                        RegeneratedRebaseProofTest.regenerate, RegeneratedRebaseProofTest.regen)
    overlap_fixture, equal = PatchEqualRebaseProofTest.overlap_fixture, PatchEqualRebaseProofTest.equal
    X, B, A = receipt('old'), receipt('base'), receipt('slice')

    def union(self, **fields):
        return {**dict(rule=self.core.RECEIPTS_RULE, paths=[RECEIPTS]), **fields}

    def replay(self, resolve=None, regenerated=False):
        """code-rebase.sh's replay: each accepted commit cherry-picked onto the new base; a conflict at the receipts file
        alone resolved as RESOLVE(commit) gives it (default: gate_core.receipts_union, the script's resolution); with
        REGENERATED, the regenerated artifacts at the base side and regenerated at the end; then rebind."""
        resolve = resolve or (lambda commit: self.core.receipts_union(str(self.worker), self.old_base, commit, self.base))
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        for commit in self.git(self.worker, 'rev-list', '--reverse', self.old_base + '..' + self.accepted).split():
            subprocess.run(['git', '-C', self.worker, 'cherry-pick', '--no-commit', '--strategy-option=no-renames', commit], capture_output=True)
            conflicts = set(self.git(self.worker, 'diff', '--name-only', '--diff-filter=U').split())
            if regenerated:
                for path in self.core.REGEN_PATHS:
                    if subprocess.run(['git', '-C', self.worker, 'cat-file', '-e', 'HEAD:' + path], capture_output=True).returncode == 0:
                        self.git(self.worker, 'checkout', '-q', 'HEAD', '--', path)
                conflicts -= set(self.core.REGEN_PATHS)
            self.assertTrue(conflicts <= {RECEIPTS}, conflicts)
            if conflicts:
                (self.worker / RECEIPTS).write_bytes(resolve(commit))
                self.git(self.worker, 'add', RECEIPTS)
            if subprocess.run(['git', '-C', self.worker, 'diff', '--cached', '--quiet', 'HEAD']).returncode:
                self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', commit)
        if regenerated:
            self.regenerate()
        self.rebind()

    def receipts_fixture(self, old=(X,), slice_=(X, A), upstream=(X, B), rows=None, later=None):
        self.overlap_fixture(RECEIPTS, receipts_text(*old), receipts_text(*slice_), receipts_text(*upstream), rows=rows,
                             later_text=receipts_text(*later) if later else None)

    def held(self):
        return [entry['runId'] for entry in json.loads((self.worker / RECEIPTS).read_text())['receipts']]

    def passes(self, regen=None):
        summary = self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)
        self.assertEqual((summary['patchEqual'], summary['receiptsUnion'], summary.get('regen')), (self.equal(RECEIPTS), self.union(), regen))
        self.prove(patchEqual=self.equal(RECEIPTS), receiptsUnion=self.union(), **(dict(regen=regen) if regen else {}))
        self.assertEqual(self.core.authorization(self.v)['rebaseProof']['accepted'], self.accepted)

    # pass
    def test_a_receipt_added_on_each_side_passes_as_the_union_in_the_writers_bytes(self):
        self.receipts_fixture()
        self.replay()
        self.assertEqual((self.worker / RECEIPTS).read_text(), receipts_text(self.X, self.B, self.A))
        self.passes()
        self.prove(patchEqual=self.equal(RECEIPTS))
        self.refuses('the receipts file was carried by ' + self.core.RECEIPTS_RULE + ', so the proof needs its receiptsUnion field')

    def test_the_shapes_of_two_promotions_with_the_projections_bindings_pass_with_the_regenerated_proof(self):
        # 2026-11-22: the Ranger batch's receipt landed on the base while the Alchemist's slice, which added its own and
        # regenerated the projection, waited (archetype-alchemist-1-rebase-1.log).
        ranger, alchemist = receipt('ranger', covers=12), receipt('alchemist', covers=7)
        self.receipts_fixture(slice_=(self.X, alchemist), upstream=(self.X, ranger), rows=ROWS)
        self.replay(regenerated=True)
        self.assertEqual(self.held(), [self.X['runId'], ranger['runId'], alchemist['runId']])
        self.passes(regen=self.regen(paths=[PROJECTION]))

    def test_a_receipt_the_slice_added_and_a_later_commit_extended_is_carried_as_it_stands(self):
        # The record step gives a recorded run more covers when another batch of it is recorded: the slice's own
        # receipt, not one of its old base's, so it is carried as each commit holds it.
        extended = dict(self.A, covers=self.A['covers'] + receipt('second batch')['covers'])
        self.receipts_fixture(later=(self.X, extended))
        self.replay()
        self.assertEqual((self.worker / RECEIPTS).read_text(), receipts_text(self.X, self.B, extended))
        self.passes()

    def test_a_reviewed_removal_git_replays_cleanly_is_carried_patch_equal_without_the_union(self):
        # Standards 3 / Spec 3: the removal's hunk lies well before the base's append, so Git replays it without a
        # conflict and the patch-equal proof carries it as any reviewed change; the union rule does not apply.
        removed, kept = receipt('removed'), [receipt('kept %d' % number) for number in range(4)]
        self.receipts_fixture(old=(removed, *kept), slice_=tuple(kept), upstream=(removed, *kept, self.B))
        PatchEqualRebaseProofTest.replay(self)
        self.assertEqual((self.worker / RECEIPTS).read_text(), receipts_text(*kept, self.B))
        summary = self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)
        self.assertNotIn('receiptsUnion', summary)
        self.prove(patchEqual=self.equal(RECEIPTS))
        self.core.authorization(self.v)

    def frozen_union_attempt(self):
        """A prepared attempt whose rebase proof carries the receipts union, frozen as prepare freezes it
        (prepare_commit, then freeze, as the light lane's terminal fixture does): the nearest seam to a full prepare,
        whose observer baseline needs the host. Returns the frozen operator runtime."""
        self.receipts_fixture()
        self.replay()
        self.rebind(prepared=True)
        frozen = Path(self.v['SNAP'])
        (frozen / 'queue.log').unlink();frozen.rmdir()
        (self.run / 'snapshot.json').unlink()
        installed = self.worker / 'node_modules/.pnpm/lock.yaml'
        installed.parent.mkdir(parents=True);installed.write_text('installed fixture\n')
        for name in ('bounded.sh', 'capped.sh', 'bounded-resources.sh', 'bounded-receipt.sh', 'slice-sampler.sh'):
            (self.orch / name).write_text('# fixture wrapper\n')
        self.prove(patchEqual=self.equal(RECEIPTS), receiptsUnion=self.union())
        self.operator.freeze(self.v)
        self.bind_snapshot()
        refs = dict(line.split(' ', 1)[::-1] for line in self.git(self.main, 'for-each-ref', '--format=%(objectname) %(refname)').splitlines())
        create_json(self.run / 'protected-refs.json', refs)
        return self.run / 'operator-runtime'

    def bind_snapshot(self):
        """Bind the attempt's preparation to its mapping and its current snapshot manifest."""
        from workflow_evidence import reference
        prior = json.loads((self.run / 'prepared.json').read_text())
        prior['bindings'] = [reference(self.run / name) for name in ('mapping.json', 'snapshot.json')]
        (self.run / 'prepared.json').write_text(json.dumps(prior))

    def frozen_submit(self, runtime):
        """Submit from the frozen operator runtime, as the frozen entry runs it (gate_operator.submit, whose first step
        is preflight('submit'): the full authorization), with a launch that returns a unit and starts nothing."""
        invocation_id = 'fixture-20261027-010203-abcdef'
        returned = 'unit: ep-fresh-%s; log: %s; id: %s\n' % (invocation_id, self.orch / 'logs' / ('bounded-' + invocation_id + '.log'), invocation_id)
        code = ('import io, json, sys\nsys.path.insert(0, sys.argv[1])\nimport gate_core, gate_operator\n'
                'class Returned:\n    stdout = io.StringIO(sys.argv[3])\n    def wait(self):\n        return 0\n'
                'gate_operator.submit(json.loads(sys.argv[2]), launch=lambda argv, **kwargs: Returned())\nprint(gate_core.JSON_WRITER)\n')
        return subprocess.run([sys.executable, '-B', '-c', code, str(runtime), json.dumps(self.v), returned], capture_output=True, text=True)

    def test_the_frozen_gate_runtime_holds_the_writer_and_submits_the_union_from_it(self):
        # Standards 1 and Spec r2 1: submit runs gate_core.py from the attempt's frozen operator runtime, so the writer
        # it runs must be frozen beside it; the frozen submit's full authorization re-proves the union from there.
        runtime = self.frozen_union_attempt()
        self.assertIn('format-json.mjs', json.loads((self.run / 'snapshot.json').read_text())['operatorRuntime'])
        selected = subprocess.run([sys.executable, '-B', str(HERE / 'gate-operator.py'), 'runtime'], capture_output=True, text=True)
        self.assertEqual((selected.returncode, selected.stdout.strip()), (0, str(runtime / 'gate-operator.py')), selected.stderr)
        submitted = self.frozen_submit(runtime)
        self.assertEqual((submitted.returncode, submitted.stdout.strip()), (0, str(runtime / 'format-json.mjs')), submitted.stderr)
        self.assertTrue((self.run / 'submission-claim.json').is_file())

    def test_a_frozen_runtime_without_the_writer_refuses_submit_by_name_before_the_claim(self):
        # The freeze before this fix: the frozen gate_core.py finds no writer, and submit refuses, naming it, before
        # it writes its claim or launches anything.
        runtime = self.frozen_union_attempt()
        runtime.chmod(0o755);(runtime / 'format-json.mjs').unlink();runtime.chmod(0o555)
        manifest = json.loads((self.run / 'snapshot.json').read_text())
        del manifest['operatorRuntime']['format-json.mjs']
        (self.run / 'snapshot.json').chmod(0o644);(self.run / 'snapshot.json').write_text(json.dumps(manifest))
        self.bind_snapshot()
        submitted = self.frozen_submit(runtime)
        self.assertNotEqual(submitted.returncode, 0)
        self.assertRegex(submitted.stderr, "(?s)the record step's JSON writer failed: .*Cannot find module '[^']*/catalog/format-json.mjs'")
        self.assertFalse((self.run / 'submission-claim.json').exists())

    # refusals: the replay's resolution refuses, and so does the proof of a hand resolution
    def refused(self, pattern, resolve, proof_pattern=None):
        """receipts_union refuses for the slice's commit; a replay resolved by RESOLVE instead (where Git conflicts) fails
        the proof with PROOF_PATTERN (default PATTERN), and the gate refuses it."""
        commit = self.git(self.worker, 'rev-parse', self.accepted + '^')
        with self.assertRaisesRegex(RuntimeError, pattern):
            self.core.receipts_union(str(self.worker), self.old_base, commit, self.base)
        self.replay(resolve)
        with self.assertRaisesRegex(RuntimeError, proof_pattern or pattern):
            self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)
        self.prove(patchEqual=self.equal(RECEIPTS), receiptsUnion=self.union())
        self.refuses(proof_pattern or pattern)

    def test_a_slice_that_edits_a_receipt_the_old_base_holds_refuses(self):
        # The record step gives an already-recorded run further covers: an edit, which this rule does not carry.
        edited = dict(self.X, covers=self.X['covers'] + receipt('more')['covers'])
        self.receipts_fixture(slice_=(edited, self.A))
        self.refused('changes, removes or moves receipts OLD_BASE holds in ' + RECEIPTS + ', .*: ' + self.X['runId'] + '$',
                     lambda commit: receipts_text(edited, self.B, self.A).encode())

    def test_a_slice_that_removes_a_receipt_refuses(self):
        # Git replays this removal without a conflict, so the rule does not apply and the proof refuses as before.
        removed = receipt('removed')
        self.receipts_fixture(old=(self.X, removed), slice_=(self.X, self.A), upstream=(self.X, removed, self.B))
        self.refused('changes, removes or moves receipts OLD_BASE holds in .*: ' + removed['runId'] + '$', None,
                     'changes ' + RECEIPTS + ' differently \\(patch-id\\)')

    def test_one_runid_on_both_sides_refuses(self):
        again = dict(self.A, reportSha256='f' * 64)
        self.receipts_fixture(upstream=(self.X, again))
        self.refused('adds a receipt BASE holds too, with the runId ' + self.A['runId'] + '$|holds two receipts with the runId ' + self.A['runId'],
                     lambda commit: receipts_text(self.X, again, self.A).encode())

    def test_a_base_whose_receipts_do_not_decode_refuses(self):
        self.overlap_fixture(RECEIPTS, receipts_text(self.X), receipts_text(self.X, self.A), receipts_text(self.X, self.B) + 'garbage\n')
        self.refused(RECEIPTS + ' at BASE \\(' + self.base + '\\) does not decode as review receipts',
                     lambda commit: receipts_text(self.X, self.A).encode())

    def test_a_slice_that_also_changes_the_files_mode_refuses(self):
        # Standards 2 / Spec 1: a resolution at BASE's mode would drop the reviewed mode change, so the rule does not
        # carry a slice that changes the file's mode in any commit.
        self.write(self.main, {RECEIPTS: receipts_text(self.X)})
        self.commit(self.main, b'old base\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {RECEIPTS: receipts_text(self.X, self.A)})
        self.git(self.worker, 'update-index', '--chmod=+x', RECEIPTS)
        self.commit(self.worker, b'slice records its review and makes the file executable\n')
        self.write(self.worker, {'s.txt': 'slice\n'})
        self.commit(self.worker, b'slice adds s\n')
        self.rebind()
        self.accept()
        self.write(self.main, {RECEIPTS: receipts_text(self.X, self.B), 'b.txt': 'b2\n'})
        self.commit(self.main, b'upstream records its review\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')

        def at_base_mode(commit):
            os.chmod(self.worker / RECEIPTS, 0o644)
            return receipts_text(self.X, self.B, self.A).encode()
        self.refused('changes the mode of ' + RECEIPTS + ', which this rule carries only when the slice leaves it as OLD_BASE has it', at_base_mode)

    def test_a_tampered_union_refuses_at_the_gates_reproof(self):
        # A base receipt altered in the resolution, as a hand merge that kept the slice's side of a changed line would.
        self.receipts_fixture()
        altered = dict(self.B, reportSha256='0' * 64)
        self.replay(lambda commit: receipts_text(self.X, altered, self.A).encode())
        self.prove(patchEqual=self.equal(RECEIPTS), receiptsUnion=self.union())
        self.refuses("does not hold BASE's receipts followed by those the slice added, each unchanged, in order: it differs at " + self.B['runId'] + '$')

    def test_the_union_in_other_bytes_than_the_writers_refuses(self):
        self.receipts_fixture()
        self.replay(lambda commit: receipts_text(self.X, self.B, self.A, indent=4).encode())
        self.prove(patchEqual=self.equal(RECEIPTS), receiptsUnion=self.union())
        self.refuses("holds the receipts in " + RECEIPTS + " in other bytes than the record step's writer gives")

    def test_a_conflict_in_another_path_is_not_carried(self):
        # The resolution is for the receipts file alone: Git's replay conflicting elsewhere too refuses as before.
        self.write(self.main, {RECEIPTS: receipts_text(self.X), DOC: 'old\n'})
        self.commit(self.main, b'old base\n')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        self.write(self.worker, {RECEIPTS: receipts_text(self.X, self.A), DOC: 'slice\n'})
        self.commit(self.worker, b'slice adds a receipt and edits the document\n')
        self.rebind()
        self.accept()
        self.write(self.main, {RECEIPTS: receipts_text(self.X, self.B), DOC: 'base\n'})
        self.commit(self.main, b'upstream adds a receipt and edits the document\n')
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        subprocess.run(['git', '-C', self.worker, 'cherry-pick', '--no-commit', self.accepted], capture_output=True)
        self.assertEqual(set(self.git(self.worker, 'diff', '--name-only', '--diff-filter=U').split()), {RECEIPTS, DOC})
        (self.worker / RECEIPTS).write_bytes(self.core.receipts_union(str(self.worker), self.old_base, self.accepted, self.base))
        (self.worker / DOC).write_text('both\n')
        self.git(self.worker, 'add', RECEIPTS, DOC)
        self.git(self.worker, 'commit', '-q', '--cleanup=verbatim', '-C', self.accepted)
        self.rebind()
        with self.assertRaisesRegex(RuntimeError, 'changes ' + DOC + ' differently \\(patch-id\\)'):
            self.core.patch_equal_proof(str(self.worker), self.old_base, self.accepted, self.base, self.reviewed)

    # fields
    def test_the_receipts_union_field_is_exact_and_present_only_when_the_rule_carried_the_file(self):
        self.overlap_fixture(DOC, numbered(), numbered({3: ['slice entry']}), numbered({15: ['base entry']}))
        PatchEqualRebaseProofTest.replay(self)
        self.prove(patchEqual=self.equal(DOC), receiptsUnion=self.union())
        self.refuses("Git's replay does not conflict in the receipts file, so the proof takes no receiptsUnion field")
        for name, fields in (('rule', dict(patchEqual=self.equal(DOC), receiptsUnion=self.union(rule='receipts-union-v0'))),
                             ('paths', dict(patchEqual=self.equal(DOC), receiptsUnion=self.union(paths=[DOC]))),
                             ('extra key', dict(patchEqual=self.equal(DOC), receiptsUnion=self.union(commit=self.reviewed))),
                             ('without patchEqual', dict(receiptsUnion=self.union()))):
            with self.subTest(name):
                self.prove(**fields)
                self.refuses('Invalid receipts-union rebase proof')

    def test_cli_prints_the_receipts_union_field_and_the_completion_scope_names_it(self):
        self.receipts_fixture()
        self.replay()
        code, result = RebaseProofTest.cli(self, '--patch-equal', self.worker, self.old_base, self.accepted, self.base)
        self.assertEqual((code, result['rebaseProof']), (0, dict(oldBase=self.old_base, accepted=self.accepted, acceptedTree=self.accepted_tree,
                                                                  patchEqual=self.equal(RECEIPTS), receiptsUnion=self.union())))
        # Standards 4: the receipts file is named as the union's, never among the paths merged by Git.
        carried = '; reviews accepted at ' + self.accepted + ' on ' + self.old_base + ' carried by the mechanical-rebase proof'
        union = ' carried by ' + self.core.RECEIPTS_RULE + " (the base's receipts followed by the slice's, in the record step's writer's bytes)"
        self.assertEqual(self.core.rebase_suffix(result['rebaseProof']), carried + ' with ' + RECEIPTS + union)
        merged = (' with ' + DOC + ' merged by Git (' + self.core.PATCH_RULE + ': each replayed commit has its reviewed patch-id and message, '
                  "and REVIEWED is Git's clean merge there)")
        both = dict(result['rebaseProof'], patchEqual=self.equal(DOC, RECEIPTS), regen=self.regen())
        self.assertEqual(self.core.rebase_suffix(both), carried + merged + ' and ' + RECEIPTS + union + ' and ' + PROJECTION + ' regenerated (' +
                         self.core.REGEN_RULE + ': ' + self.core.REGEN_CHAIN + '; rows unchanged, keyed files the union of both sides)')


class SingleAxisReviewTest(unittest.TestCase):
    """One axis's LAND at an earlier commit E carried over the other axis's fix review of E..H by root's
    attestation (owner decision 2026-10-31, item 2). Synthetic Git fixtures prove the contract only."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    terminal_fixture, remote_config, remote_terminal = (GateTransitionTest.terminal_fixture, GateTransitionTest.remote_config,
                                                        GateTransitionTest.remote_terminal)
    host_audit = GateTransitionTest.host_audit
    commit, accept, rebind, rebase_fixture, replay = (RebaseProofTest.commit, RebaseProofTest.accept, RebaseProofTest.rebind,
                                                      RebaseProofTest.rebase_fixture, RebaseProofTest.replay)
    prove, write_config, refuses, rebase_tooling_fixture = (RebaseProofTest.prove, RebaseProofTest.write_config,
                                                            RebaseProofTest.refuses, RebaseProofTest.tooling_fixture)
    STATEMENT = 'Synthetic fixture: the delta stays within the findings and touches nothing the carried axis judged.'

    def carry(self, axis='spec', carried=None, head=None, report=None, attest=None, drop=()):
        """B (axis) binds E, by default the first author commit; A binds H (REVIEWED); A's report names E..H
        and root's attestation records the real delta."""
        from workflow_evidence import reference
        fixer = 'standards' if axis == 'spec' else 'spec'
        head = head or self.reviewed
        carried = carried or self.git(self.worker, 'rev-parse', head + '^')
        config = json.loads(self.config.read_text())
        config['reviews'][fixer].update(commit=head, tree=self.git(self.worker, 'rev-parse', head + '^{tree}'))
        config['reviews'][axis].update(commit=carried, tree=self.git(self.worker, 'rev-parse', carried + '^{tree}'))
        delta = carried + '..' + head
        report_path = self.orch / (fixer + '.md')
        report_path.write_text(('Synthetic fix review of ' + delta + '; not authentic review qualification.\n') if report is None else report)
        config['reviews'][fixer]['report'] = reference(report_path)
        paths = sorted(self.git(self.worker, 'diff-tree', '-r', '--no-renames', '--name-only', carried, head).splitlines())
        attestation = {**dict(version=1, axis=axis, carried=carried, head=head, paths=paths, statement=self.STATEMENT,
                              attestedBy='fixture-root'), **(attest or {})}
        self.attestation = self.orch / 'carried-attestation.json'
        self.attestation.write_text(json.dumps({key: value for key, value in attestation.items() if key not in drop}))
        config['carriedReview'] = dict(axis=axis, commit=carried, tree=self.git(self.worker, 'rev-parse', carried + '^{tree}'),
                                       attestation=reference(self.attestation))
        self.write_config(config)
        return config

    def change(self, mutate):
        config = json.loads(self.config.read_text())
        mutate(config)
        self.write_config(config)

    def tooling_fixture(self):
        """GateTransitionTest's prepared tooling candidate with spec carried from REVIEWED^; with compose, the
        rebased candidate whose standards fix review binds the accepted commit on the old base."""
        if getattr(self, 'compose', False):
            prepared = self.rebase_tooling_fixture()
            self.prove()
            self.carry(head=self.accepted)
            return prepared
        prepared = GateTransitionTest.tooling_fixture(self)
        if getattr(self, 'carrying', True):
            self.carry()
        return prepared

    def assert_refusal(self, message):
        with self.assertRaises(RuntimeError) as caught:
            self.core.authorization(self.v)
        self.assertEqual(str(caught.exception), message)

    # (a) pass cases
    def test_a_carried_review_passes_in_both_directions(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        for axis in ('spec', 'standards'):
            with self.subTest(axis=axis):
                self.carry(axis)
                self.assertEqual(self.core.authorization(self.v)['carriedReview']['axis'], axis)
        self.assertEqual(self.core.carry_proof(str(self.worker), self.base, first, self.git(self.worker, 'rev-parse', first + '^{tree}'),
                                               self.reviewed), dict(base=self.base, carried=first, head=self.reviewed, paths=['value']))

    def test_every_periodic_integrity_pass_reverifies_the_carry(self):
        from unittest.mock import patch
        self.prepare_commit()
        self.authorize_fixture()
        self.carry()
        monitor = module('gate_monitor')
        with patch('gate_core.carry_proof', wraps=__import__('gate_core').carry_proof) as proof:
            integrity = monitor.run_integrity_checks(self.core.env())
        self.assertTrue(integrity['passed'], integrity)
        self.assertEqual(proof.call_count, 1)
        self.attestation.write_text(self.attestation.read_text().replace('fixture-root', 'someone-else'))
        integrity = monitor.run_integrity_checks(self.core.env())
        self.assertEqual((integrity['passed'], integrity['phase']), (False, 'authorization'))
        self.assertIn('Evidence/input changed: ' + str(self.attestation), integrity['error'])

    # (b) unchanged default
    def test_without_the_field_an_older_commit_review_keeps_todays_refusal(self):
        self.authorize_fixture(prepared=False)
        self.carry()
        self.change(lambda config: config.pop('carriedReview'))
        self.assert_refusal('Wrong reviewed scope: spec')

    # (c) composition with a rebase proof
    def test_fix_then_rebase_passes(self):
        self.rebase_fixture()
        for axis in ('spec', 'standards'):
            with self.subTest(axis=axis):
                self.prove()
                self.carry(axis, head=self.accepted)
                self.assertEqual(self.core.authorization(self.v)['carriedReview']['commit'],
                                 self.git(self.worker, 'rev-parse', self.accepted + '^'))

    def test_rebase_then_fix_refuses_on_the_chain_before_the_unused_proof(self):
        self.rebase_fixture()
        old = self.git(self.worker, 'rev-parse', self.accepted + '^')
        self.prove()
        self.carry(carried=old)
        self.assert_refusal("Carried commit is not in the fix review's chain: " + self.base + '..' + self.reviewed)
        self.change(lambda config: config.pop('rebaseProof'))
        self.assert_refusal("Carried commit is not in the fix review's chain: " + self.base + '..' + self.reviewed)

    # (d) Git stops
    def test_carried_commit_outside_the_linear_chain_refuses(self):
        self.authorize_fixture(prepared=False)
        side = self.git(self.main, 'commit-tree', self.git(self.worker, 'rev-parse', 'HEAD^^{tree}'), '-p', self.base, '-m', 'side')
        outside = "Carried commit is not in the fix review's chain: " + self.base + '..' + self.reviewed
        for name, carried in (('E is H', self.reviewed), ('E is BASE', self.base), ('side commit', side)):
            with self.subTest(name):
                self.carry(carried=carried)
                self.assert_refusal(outside)
        missing = 'deadbeef' * 5
        self.carry()
        self.change(lambda config: config['carriedReview'].update(commit=missing))
        self.assert_refusal('Carried review object missing: ' + missing)
        self.carry()
        self.change(lambda config: config['carriedReview'].update(tree=self.tree))
        self.assert_refusal('Carried review tree mismatch')
        merge = self.git(self.worker, 'commit-tree', self.tree, '-p', self.reviewed, '-p', self.base, '-m', 'merge')
        self.git(self.worker, 'reset', '-q', '--hard', merge)
        self.rebind()
        self.carry()
        self.assert_refusal('Carried review chain is empty or non-linear: ' + self.base + '..' + merge)

    # (e) report stops
    def test_a_fix_report_that_does_not_name_the_full_delta_refuses(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        for name, report in (('no delta', 'Synthetic fix review without a range.\n'),
                             ('short SHAs', 'Synthetic fix review of ' + first[:12] + '..' + self.reviewed[:12] + '.\n')):
            with self.subTest(name):
                self.carry(report=report)
                self.assert_refusal('Fix review report does not name the delta ' + first + '..' + self.reviewed)

    # (f) attestation stops
    def test_an_attestation_that_disagrees_with_git_or_the_config_refuses(self):
        self.authorize_fixture(prepared=False)
        cases = [('axis', dict(attest=dict(axis='standards'))), ('carried', dict(attest=dict(carried=self.base))),
                 ('head', dict(attest=dict(head=self.base))), ('version', dict(attest=dict(version=2))),
                 ('version', dict(attest=dict(version=True))),
                 ('paths', dict(attest=dict(paths=['other', 'value']))), ('paths', dict(attest=dict(paths=[]))),
                 ('statement', dict(attest=dict(statement=''))), ('attestedBy', dict(attest=dict(attestedBy=''))),
                 ('keys', dict(attest=dict(extra='unexpected'))), ('keys', dict(drop=('attestedBy',)))]
        for key, change in cases:
            with self.subTest(key=key, change=change):
                self.carry(**change)
                self.assert_refusal('Carried review attestation mismatch: ' + key)
        self.carry()
        self.attestation.write_text(self.attestation.read_text() + '\n')
        self.assert_refusal('Evidence/input changed: ' + str(self.attestation))

    # (g) shape stops
    def test_malformed_curation_or_unused_carried_reviews_refuse(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        cases = [('extra key', lambda field: field.update(head=self.reviewed)),
                 ('missing key', lambda field: field.pop('tree')),
                 ('short SHA', lambda field: field.update(commit=first[:12])),
                 ('axis curation', lambda field: field.update(axis='curation')),
                 ('attestation shape', lambda field: field['attestation'].update(mode='replace'))]
        for name, mutate in cases:
            with self.subTest(name):
                self.carry()
                self.change(lambda config: mutate(config['carriedReview']))
                self.assertRaisesRegex(RuntimeError, '^Invalid carried review', self.core.authorization, self.v)
        self.carry()
        self.change(lambda config: config.update(carriedReview=[config['carriedReview']]))
        self.assertRaisesRegex(RuntimeError, '^Invalid carried review', self.core.authorization, self.v)
        self.carry()
        self.change(lambda config: config['reviews']['spec'].update(commit=self.reviewed, tree=self.tree))
        self.assert_refusal('Wrong carried scope: spec')
        self.carry()
        self.change(lambda config: config['reviews']['standards'].update(commit=first, tree=self.git(self.worker, 'rev-parse', first + '^{tree}')))
        self.assert_refusal('Wrong reviewed scope: standards')
        self.carry()
        self.change(lambda config: config.update(kind='curation'))
        self.assert_refusal('Carried review is supported for code gates only')

    # (h) completion scope
    def carried_suffix(self, head):
        first = self.git(self.worker, 'rev-parse', head + '^')
        return ('; spec review accepted at ' + first + ' carried over the standards review of ' + first + '..' + head +
                ' by attestation ' + str(self.attestation))

    def completion_scope(self):
        self.remote_terminal(None)
        self.assertTrue(self.operator.collect(self.v)['passed'])
        self.assertTrue(self.operator.complete(self.v)['passed'])
        return json.loads((self.run / 'completion.json').read_text())['scope']

    def test_completion_scope_names_the_carried_review_only_with_the_field(self):
        self.assertEqual(self.completion_scope(), TODAYS_SCOPE + self.carried_suffix(self.reviewed))

    def test_completion_scope_is_unchanged_without_the_field(self):
        self.carrying = False
        self.assertEqual(self.completion_scope(), TODAYS_SCOPE)

    def test_completion_scope_puts_the_rebase_suffix_before_the_carried_one(self):
        self.compose = True
        self.assertEqual(self.completion_scope(), TODAYS_SCOPE + '; reviews accepted at ' + self.accepted + ' on ' + self.old_base +
                         ' carried by the mechanical-rebase proof' + self.carried_suffix(self.accepted))


class ConditionalLandTest(unittest.TestCase):
    """A review's "LAND once X is fixed" at commit E, bound together with the repaired head H: the repair E..H
    touches exactly the named paths (or the commit message), and root's attestation records the mechanical
    check (speed-conditional-land-binding, owner 2026-11-04). Synthetic Git fixtures prove the contract only."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    terminal_fixture, remote_config, remote_terminal = (GateTransitionTest.terminal_fixture, GateTransitionTest.remote_config,
                                                        GateTransitionTest.remote_terminal)
    host_audit = GateTransitionTest.host_audit
    commit, accept, rebind, rebase_fixture, replay = (RebaseProofTest.commit, RebaseProofTest.accept, RebaseProofTest.rebind,
                                                      RebaseProofTest.rebase_fixture, RebaseProofTest.replay)
    prove, write_config = RebaseProofTest.prove, RebaseProofTest.write_config
    change, assert_refusal = SingleAxisReviewTest.change, SingleAxisReviewTest.assert_refusal
    STATEMENT = 'Synthetic fixture: the repair is exactly the conditional X, verified by the recorded check.'

    def bind(self, axes=('spec',), commit=None, head=None, paths=None, message=None, reports=None, conditionals=None,
             attest=None, drop=(), check=None):
        """AXES review E (by default H^) and answer "LAND once X is fixed" in a conditional file each; H (REVIEWED,
        or HEAD for a rebase composition) is the repair. CONDITIONALS maps an axis to its file's value (a dict, raw
        text, or None for no file); REPORTS maps an axis to its report Markdown, which never grants scope. Paths,
        message, the conditional files and the attestation default to what Git shows for E..H."""
        from workflow_evidence import reference
        head = head or self.reviewed
        commit = commit or self.git(self.worker, 'rev-parse', head + '^')
        tree = self.git(self.worker, 'rev-parse', commit + '^{tree}')
        config = json.loads(self.config.read_text())
        names = sorted(self.git(self.worker, 'diff-tree', '-r', '--no-renames', '--name-only', commit, head).splitlines())
        descendant = subprocess.run(['git', '-C', str(self.worker), 'merge-base', '--is-ancestor', commit, head]).returncode == 0
        body = lambda sha: self.git(self.worker, 'cat-file', 'commit', sha).partition('\n\n')[2]
        changed = not descendant and body(commit) != body(head)
        for review in config['reviews'].values():
            review.pop('conditional', None)
        for axis in axes:
            config['reviews'][axis].update(commit=commit, tree=tree)
            report = self.orch / (axis + '.md')
            report.write_text((reports or {}).get(axis, 'Synthetic review of ' + commit + '; not authentic review qualification.\n'))
            config['reviews'][axis]['report'] = reference(report)
            value = (conditionals or {}).get(axis, self.conditional(commit, names, changed))
            if value is not None:
                path = self.orch / (axis + '-conditional.json')
                path.write_text(value if isinstance(value, str) else json.dumps(value))
                config['reviews'][axis]['conditional'] = reference(path)
        attestation = {**dict(version=1, kind='conditional-land', axes=sorted(axes), commit=commit, head=head,
                              relation='descendant' if descendant else 'amend', paths=names, message=changed,
                              check=check or dict(command='git -C WT log -1 --format=%B ' + self.reviewed, output='fixture check output',
                                                  commit=self.reviewed),
                              statement=self.STATEMENT, attestedBy='fixture-root'), **(attest or {})}
        self.attestation = self.orch / 'conditional-attestation.json'
        self.attestation.write_text(json.dumps({key: value for key, value in attestation.items() if key not in drop}))
        config['conditionalLand'] = dict(axes=sorted(axes), commit=commit, tree=tree, paths=names if paths is None else paths,
                                         message=changed if message is None else message, attestation=reference(self.attestation))
        self.write_config(config)
        return config

    def conditional(self, commit, paths, message, **override):
        """A reviewer's conditional file at COMMIT permitting exactly PATHS and, if MESSAGE, a message change."""
        return {**dict(version=1, verdict='land-once-fixed', reviewed=commit, paths=sorted(paths), message=message, check='cat value'),
                **override}

    def amended(self, tree=None, message='author step'):
        """E as the commit H amended: H's parent, with TREE (default H's) and MESSAGE (default H's)."""
        return self.git(self.worker, 'commit-tree', tree or self.tree, '-p', self.reviewed + '^', '-m', message)

    def refusal(self, message):
        with self.assertRaises(RuntimeError) as caught:
            self.core.authorization(self.v)
        self.assertEqual(str(caught.exception), message)

    # (a) pass cases
    def test_a_repair_after_the_reviewed_commit_passes_for_either_or_both_axes(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        for axes in (('spec',), ('standards',), ('spec', 'standards')):
            with self.subTest(axes=axes):
                self.authorize_fixture(prepared=False)
                self.bind(axes)
                self.assertEqual(self.core.authorization(self.v)['conditionalLand']['axes'], sorted(axes))
        self.assertEqual(self.core.conditional_proof(str(self.worker), self.base, first, self.git(self.worker, 'rev-parse', first + '^{tree}'),
                                                     self.reviewed),
                         dict(base=self.base, commit=first, head=self.reviewed, relation='descendant', paths=['value'], message=False))

    def test_an_amended_message_count_or_both_passes(self):
        self.authorize_fixture(prepared=False)
        before = self.git(self.worker, 'rev-parse', 'HEAD^^{tree}')
        cases = [('message', self.amended(message='stale message'), [], True),
                 ('count', self.amended(tree=before), ['value'], False),
                 ('both', self.amended(tree=before, message='stale message'), ['value'], True)]
        for name, commit, paths, message in cases:
            with self.subTest(name):
                self.bind(commit=commit)
                land = self.core.authorization(self.v)['conditionalLand']
                self.assertEqual((land['paths'], land['message']), (paths, message))
                proof = self.core.conditional_proof(str(self.worker), self.base, commit, land['tree'], self.reviewed)
                self.assertEqual((proof['relation'], proof['paths'], proof['message']), ('amend', paths, message))

    def curation_fixture(self):
        """One specialized-prepared curation commit H on BASE and the reviewed E it amends with a repaired message."""
        from workflow_evidence import reference
        self.authorize_fixture(prepared=False)
        self.git(self.worker, 'reset', '-q', '--soft', self.base)
        self.git(self.worker, 'commit', '-qm', 'Curate fixtures (#7)')
        self.rebind()
        config = json.loads(self.config.read_text())
        review = config['reviews'].pop('standards')
        config['reviews'].pop('spec')
        config.update(kind='curation', issue=7, reviews=dict(curation=review))
        self.write_config(config)
        return self.git(self.worker, 'commit-tree', self.tree, '-p', self.base, '-m', 'Curate fixtures (stale count)')

    def test_a_curation_prep_message_repair_passes(self):
        stale = self.curation_fixture()
        self.bind(('curation',), commit=stale)
        land = self.core.authorization(self.v)['conditionalLand']
        self.assertEqual((land['axes'], land['commit'], land['paths'], land['message']), (['curation'], stale, [], True))

    def test_fix_then_rebase_passes_with_one_or_every_axis_at_the_conditional_commit(self):
        self.rebase_fixture()
        for axes in (('spec',), ('spec', 'standards')):
            with self.subTest(axes=axes):
                self.prove()
                self.bind(axes, head=self.accepted)
                self.assertEqual(self.core.authorization(self.v)['conditionalLand']['commit'],
                                 self.git(self.worker, 'rev-parse', self.accepted + '^'))

    def test_every_periodic_integrity_pass_reverifies_the_binding(self):
        from unittest.mock import patch
        self.prepare_commit()
        self.authorize_fixture()
        self.bind()
        monitor = module('gate_monitor')
        with patch('gate_core.conditional_proof', wraps=__import__('gate_core').conditional_proof) as proof:
            integrity = monitor.run_integrity_checks(self.core.env())
        self.assertTrue(integrity['passed'], integrity)
        self.assertEqual(proof.call_count, 1)
        self.attestation.write_text(self.attestation.read_text().replace('fixture-root', 'someone-else'))
        integrity = monitor.run_integrity_checks(self.core.env())
        self.assertEqual((integrity['passed'], integrity['phase']), (False, 'authorization'))
        self.assertIn('Evidence/input changed: ' + str(self.attestation), integrity['error'])

    # (b) unchanged default
    def test_without_the_field_a_repaired_review_keeps_todays_refusal(self):
        self.authorize_fixture(prepared=False)
        self.bind()
        self.change(lambda config: (config.pop('conditionalLand'), config['reviews']['spec'].pop('conditional')))
        self.refusal('Wrong reviewed scope: spec')

    # (c) delta stops: broader, outside the named set, narrower, message not named or absent
    def test_a_broader_delta_or_a_path_outside_the_named_set_refuses(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        self.commit(self.worker, {'value': '2\n', 'other': 'unrelated\n'}, 'repair and more')
        self.rebind()
        mismatch = lambda changed, named: ('Conditional LAND path mismatch: the repair ' + first + '..' + self.reviewed + ' changes ' +
                                           str(changed) + ', not the named ' + str(named))
        cases = [('broader', dict(commit=first, paths=['value']), ['other', 'value'], ['value']),
                 ('outside', dict(commit=first, paths=['count.txt']), ['other', 'value'], ['count.txt']),
                 ('narrower', dict(commit=first, paths=['other', 'shared', 'value']), ['other', 'value'], ['other', 'shared', 'value'])]
        for name, change, changed, named in cases:
            with self.subTest(name):
                self.bind(**change)
                self.refusal(mismatch(changed, named))

    def test_a_message_the_conditional_did_not_name_or_a_named_message_left_unchanged_refuses(self):
        self.authorize_fixture(prepared=False)
        before = self.git(self.worker, 'rev-parse', 'HEAD^^{tree}')
        self.bind(commit=self.amended(tree=before, message='stale message'), message=False)
        self.refusal('Conditional LAND message mismatch: the repair changes the commit message, which the conditional did not name')
        self.bind(commit=self.amended(tree=before), message=True)
        self.refusal('Conditional LAND message mismatch: the named message repair is absent')
        self.bind(message=True)
        self.refusal('Conditional LAND message mismatch: the named message repair is absent')

    # (d) Git stops
    def test_a_conditional_commit_outside_the_chain_refuses(self):
        self.authorize_fixture(prepared=False)
        side = self.git(self.main, 'commit-tree', self.git(self.worker, 'rev-parse', 'HEAD^^{tree}'), '-p', self.base, '-m', 'side')
        outside = 'Conditional LAND commit is neither in the chain nor amended at its tip: ' + self.base + '..' + self.reviewed
        for name, commit in (('E is BASE', self.base), ('side commit', side)):
            with self.subTest(name):
                self.bind(commit=commit)
                self.refusal(outside)
        self.bind(commit=self.reviewed, paths=['value'])
        self.refusal('Conditional LAND needs a repair: its commit is the head ' + self.reviewed)
        missing = 'deadbeef' * 5
        self.bind()
        self.change(lambda config: config['conditionalLand'].update(commit=missing))
        self.refusal('Conditional LAND object missing: ' + missing)
        self.bind()
        self.change(lambda config: config['conditionalLand'].update(tree=self.tree))
        self.refusal('Conditional LAND tree mismatch')

    def test_a_merge_in_the_chain_or_an_amended_merge_refuses(self):
        self.authorize_fixture(prepared=False)
        merged = self.git(self.worker, 'commit-tree', self.tree, '-p', self.reviewed + '^', '-p', self.base, '-m', 'author step')
        self.bind(commit=merged, paths=['value'])
        self.refusal('Conditional LAND commit is neither in the chain nor amended at its tip: ' + self.base + '..' + self.reviewed)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        merge = self.git(self.worker, 'commit-tree', self.tree, '-p', self.reviewed, '-p', self.base, '-m', 'merge')
        self.git(self.worker, 'reset', '-q', '--hard', merge)
        self.rebind()
        self.bind(commit=first)
        self.refusal('Conditional LAND chain is empty or non-linear: ' + self.base + '..' + merge)

    # (e) attestation stops
    def test_a_missing_edited_or_disagreeing_attestation_refuses(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        cases = [('version', dict(attest=dict(version=2))), ('version', dict(attest=dict(version=True))),
                 ('kind', dict(attest=dict(kind='carried-review'))), ('axes', dict(attest=dict(axes=['spec', 'standards']))),
                 ('commit', dict(attest=dict(commit=self.base))), ('head', dict(attest=dict(head=first))),
                 ('relation', dict(attest=dict(relation='amend'))), ('paths', dict(attest=dict(paths=[]))),
                 ('message', dict(attest=dict(message=True))), ('message', dict(attest=dict(message=0))),
                 ('check', dict(check=dict(command='git log -1', output='x', commit=first))),
                 ('check', dict(check=dict(command='', output='x', commit=self.reviewed))),
                 ('check', dict(check=dict(command='git log -1', output='', commit=self.reviewed))),
                 ('check', dict(check=dict(command='git log -1', output='x', commit=self.reviewed, extra=1))),
                 ('statement', dict(attest=dict(statement=' '))), ('attestedBy', dict(attest=dict(attestedBy=''))),
                 ('keys', dict(attest=dict(extra='unexpected'))), ('keys', dict(drop=('check',)))]
        for key, change in cases:
            with self.subTest(key=key, change=change):
                self.bind(**change)
                self.refusal('Conditional LAND attestation mismatch: ' + key)
        self.bind()
        self.attestation.write_text(self.attestation.read_text() + '\n')
        self.refusal('Evidence/input changed: ' + str(self.attestation))
        self.bind()
        self.attestation.unlink()
        self.refusal('Conditional LAND attestation missing: ' + str(self.attestation))

    # (f) reviewer-scope stops: only the bound conditional files grant scope; config and attestation can only narrow it
    def test_a_broadened_config_and_attestation_cannot_widen_the_reviewed_scope(self):
        """Spec r1's counterexample: the file permits value; the repair, config and attestation say [other, value]."""
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        self.commit(self.worker, {'value': '2\n', 'other': 'unrelated\n'}, 'repair and more')
        self.rebind()
        self.bind(commit=first, conditionals=dict(spec=self.conditional(first, ['value'], False)))
        self.refusal(self.exceeds(first))
        self.bind(commit=first, conditionals=dict(spec=self.conditional(first, ['other', 'value'], False)))
        self.assertEqual(self.core.authorization(self.v)['conditionalLand']['paths'], ['other', 'value'])

    def exceeds(self, first, allowed="['value']"):
        return ("Conditional LAND exceeds the reviewed scope: the repair " + first + '..' + self.reviewed +
                " changes ['other'] beyond the conditional files' " + allowed)

    def test_a_message_change_no_file_permits_refuses_for_code_and_curation(self):
        self.authorize_fixture(prepared=False)
        before = self.git(self.worker, 'rev-parse', 'HEAD^^{tree}')
        commit = self.amended(tree=before, message='stale message')
        self.bind(commit=commit, conditionals=dict(spec=self.conditional(commit, ['value'], False)))
        self.refusal('Conditional LAND exceeds the reviewed scope: no conditional file permits a message change')
        stale = self.curation_fixture()
        self.bind(('curation',), commit=stale, conditionals=dict(curation=self.conditional(stale, ['value'], False)))
        self.refusal('Conditional LAND exceeds the reviewed scope: no conditional file permits a message change')

    def test_two_files_grant_the_union_and_a_listed_review_without_one_grants_nothing(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        self.commit(self.worker, {'value': '2\n', 'other': 'unrelated\n'}, 'repair and more')
        self.rebind()
        both = ('spec', 'standards')
        self.bind(both, commit=first, conditionals=dict(spec=self.conditional(first, ['value'], False),
                                                        standards=self.conditional(first, ['other'], False)))
        self.assertEqual(self.core.authorization(self.v)['conditionalLand']['axes'], ['spec', 'standards'])
        self.bind(both, commit=first, conditionals=dict(spec=self.conditional(first, ['value'], False), standards=None))
        self.refusal(self.exceeds(first))
        self.bind(both, commit=first, conditionals=dict(spec=self.conditional(first, ['other', 'value'], False), standards=None))
        self.assertEqual(self.core.authorization(self.v)['conditionalLand']['axes'], ['spec', 'standards'])
        self.bind(both, commit=first, conditionals=dict(spec=None, standards=None))
        self.refusal('Conditional LAND scope missing: no listed review binds a conditional file (spec, standards)')

    def test_a_conditional_file_on_an_unlisted_review_refuses(self):
        from workflow_evidence import reference
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        self.bind()
        stray = self.orch / 'standards-conditional.json'
        stray.write_text(json.dumps(self.conditional(first, ['value'], False)))
        self.change(lambda config: config['reviews']['standards'].update(conditional=reference(stray)))
        self.refusal('Conditional file bound to a review conditionalLand does not list: standards')
        self.change(lambda config: config.pop('conditionalLand'))
        self.refusal('Conditional file bound to a review conditionalLand does not list: spec, standards')

    REPORT_ROUTES = {
        'header and last line (r2 format)': 'LAND once fixed\nReviewed: {E}\n\nBody.\n\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'fence open at EOF': 'LAND once fixed\nReviewed: {E}\n\nExample only:\n```\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'tilde fence open at EOF': 'LAND once fixed\nReviewed: {E}\n\n~~~\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'longer opener, short closer': 'LAND once fixed\nReviewed: {E}\n\n````\nx\n```\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'lazy blockquote': 'LAND once fixed\nReviewed: {E}\n\n> Scope example:\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'open HTML comment': 'LAND once fixed\nReviewed: {E}\n\n<!-- example\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'FIX FIRST with a scope line': 'FIX FIRST\nReviewed: {E}\n\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'another commit naming E': 'LAND once fixed\nReviewed: {S}\n\nPrior accepted commit: {E}\n\nLAND once fixed: paths=other,value; message=yes; check=x\n',
        'JSON in the report': '{{"version": 1, "verdict": "land-once-fixed", "reviewed": "{E}", "paths": ["other", "value"], "message": true, "check": "x"}}\n'}

    def test_report_text_never_grants_scope_for_code_or_curation(self):
        """Every report-text route from rounds 2 and 3 is inert: with no conditional file the scope is missing, and
        with a narrow file the wide report text does not widen it."""
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        self.commit(self.worker, {'value': '2\n', 'other': 'unrelated\n'}, 'repair and more')
        self.rebind()
        for axis in ('spec', 'standards'):
            for name, text in self.REPORT_ROUTES.items():
                with self.subTest(axis=axis, route=name):
                    report = text.format(E=first, S=self.reviewed)
                    self.bind((axis,), commit=first, reports={axis: report}, conditionals={axis: None})
                    self.refusal('Conditional LAND scope missing: no listed review binds a conditional file (' + axis + ')')
                    self.bind((axis,), commit=first, reports={axis: report}, conditionals={axis: self.conditional(first, ['value'], False)})
                    self.refusal(self.exceeds(first))
        stale = self.curation_fixture()
        for name, text in self.REPORT_ROUTES.items():
            with self.subTest(axis='curation', route=name):
                report = text.format(E=stale, S=self.reviewed)
                self.bind(('curation',), commit=stale, reports=dict(curation=report), conditionals=dict(curation=None))
                self.refusal('Conditional LAND scope missing: no listed review binds a conditional file (curation)')
                self.bind(('curation',), commit=stale, reports=dict(curation=report),
                          conditionals=dict(curation=self.conditional(stale, ['value'], False)))
                self.refusal('Conditional LAND exceeds the reviewed scope: no conditional file permits a message change')

    def test_a_missing_changed_or_malformed_conditional_file_refuses(self):
        self.authorize_fixture(prepared=False)
        path = self.orch / 'spec-conditional.json'
        self.bind()
        path.unlink()
        self.refusal('Conditional file missing for spec: ' + str(path))
        self.bind()
        path.write_text(path.read_text() + ' ')
        self.refusal('Evidence/input changed: ' + str(path))
        invalid = 'Invalid conditional file for spec: '
        for name, text in (('not JSON', '{"version": 1,'), ('repeated key', '{"version": 1, "version": 1}'), ('empty', '')):
            with self.subTest(name):
                self.bind(conditionals=dict(spec=text))
                self.assertRaisesRegex(RuntimeError, '^' + invalid + 'not one JSON object', self.core.authorization, self.v)
        self.bind()
        self.change(lambda config: config['reviews']['spec']['conditional'].pop('sha256'))
        self.refusal(invalid + 'the review binds it as {path, sha256}')
        stale = self.curation_fixture()
        self.bind(('curation',), commit=stale)
        (self.orch / 'curation-conditional.json').unlink()
        self.refusal('Conditional file missing for curation: ' + str(self.orch / 'curation-conditional.json'))

    def test_wrong_extra_or_unknown_keys_and_values_refuse(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        invalid = 'Invalid conditional file for spec: '
        keys = invalid + 'exactly version, verdict, reviewed, paths, message and check'
        good = self.conditional(first, ['value'], False)
        cases = [('extra key', {**good, 'scope': 'all'}, keys), ('unknown key instead', {**{k: v for k, v in good.items() if k != 'check'}, 'command': 'x'}, keys),
                 ('missing key', {k: v for k, v in good.items() if k != 'message'}, keys), ('a list', [good], keys),
                 ('version 2', {**good, 'version': 2}, invalid + 'version must be 1'), ('version true', {**good, 'version': True}, invalid + 'version must be 1'),
                 ('verdict land', {**good, 'verdict': 'land'}, invalid + 'verdict must be "land-once-fixed"'),
                 ('verdict text', {**good, 'verdict': 'LAND once fixed'}, invalid + 'verdict must be "land-once-fixed"'),
                 ('short SHA', {**good, 'reviewed': first[:12]}, invalid + 'reviewed must be a full SHA'),
                 ('paths string', {**good, 'paths': 'value'}, invalid + 'paths must be a sorted list of unique repo paths'),
                 ('paths unsorted', {**good, 'paths': ['value', 'other']}, invalid + 'paths must be a sorted list of unique repo paths'),
                 ('paths repeated', {**good, 'paths': ['value', 'value']}, invalid + 'paths must be a sorted list of unique repo paths'),
                 ('empty path', {**good, 'paths': ['']}, invalid + 'paths must be a sorted list of unique repo paths'),
                 ('message string', {**good, 'message': 'no'}, invalid + 'message must be true or false'),
                 ('permits nothing', {**good, 'paths': [], 'message': False}, invalid + 'it permits nothing (no paths and message false)'),
                 ('empty check', {**good, 'check': ' '}, invalid + 'check must be a non-empty string'),
                 ('check list', {**good, 'check': ['x']}, invalid + 'check must be a non-empty string')]
        for name, value, message in cases:
            with self.subTest(name):
                self.bind(conditionals=dict(spec=value))
                self.refusal(message)

    def test_a_reviewed_commit_other_than_the_bound_commit_and_E_refuses(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        self.bind(conditionals=dict(spec=self.conditional(self.reviewed, ['value'], False)))
        self.refusal('Conditional file for spec reviewed ' + self.reviewed + ', not the bound commit ' + first + ' and E ' + first)
        self.bind()
        self.change(lambda config: config['reviews']['spec'].update(commit=self.reviewed, tree=self.tree))
        self.refusal('Conditional file for spec reviewed ' + first + ', not the bound commit ' + self.reviewed + ' and E ' + first)
        stale = self.curation_fixture()
        self.bind(('curation',), commit=stale, conditionals=dict(curation=self.conditional(self.base, [], True)))
        self.refusal('Conditional file for curation reviewed ' + self.base + ', not the bound commit ' + stale + ' and E ' + stale)

    # (g) shape and scope stops
    def test_malformed_combined_or_unbound_conditionals_refuse(self):
        self.authorize_fixture(prepared=False)
        first = self.git(self.worker, 'rev-parse', 'HEAD^')
        cases = [('extra key', lambda field: field.update(head=self.reviewed)), ('missing key', lambda field: field.pop('message')),
                 ('short SHA', lambda field: field.update(commit=first[:12])), ('no axes', lambda field: field.update(axes=[])),
                 ('curation axis', lambda field: field.update(axes=['curation'])), ('repeated axis', lambda field: field.update(axes=['spec', 'spec'])),
                 ('unsorted axes', lambda field: field.update(axes=['standards', 'spec'])),
                 ('unsorted paths', lambda field: field.update(paths=['value', 'other'])), ('empty path', lambda field: field.update(paths=[''])),
                 ('message type', lambda field: field.update(message='yes')), ('nothing named', lambda field: field.update(paths=[], message=False)),
                 ('attestation shape', lambda field: field['attestation'].update(mode='replace'))]
        for name, mutate in cases:
            with self.subTest(name):
                self.bind()
                self.change(lambda config: mutate(config['conditionalLand']))
                self.assertRaisesRegex(RuntimeError, '^Invalid conditional LAND', self.core.authorization, self.v)
        self.bind()
        self.change(lambda config: config.update(conditionalLand=[config['conditionalLand']]))
        self.assertRaisesRegex(RuntimeError, '^Invalid conditional LAND', self.core.authorization, self.v)
        self.bind()
        self.change(lambda config: config.update(carriedReview=dict(axis='standards', commit=first, tree=self.tree,
                                                                    attestation=config['conditionalLand']['attestation'])))
        self.refusal('Conditional LAND does not combine with a carried review')
        self.change(lambda config: config.pop('carriedReview'))
        self.bind(('spec', 'standards'), conditionals=dict(standards=None))
        self.change(lambda config: config['reviews']['standards'].update(commit=self.reviewed, tree=self.tree))
        self.refusal('Wrong conditional LAND scope: standards')
        self.bind()
        self.change(lambda config: config['reviews']['standards'].update(commit=first, tree=self.git(self.worker, 'rev-parse', first + '^{tree}')))
        self.refusal('Wrong reviewed scope: standards')

    # (h) completion scope
    def test_completion_scope_names_the_conditional_binding(self):
        self.remote_terminal(None)
        self.bind()
        self.assertTrue(self.operator.collect(self.v)['passed'])
        self.assertTrue(self.operator.complete(self.v)['passed'])
        first = self.git(self.worker, 'rev-parse', self.reviewed + '^')
        self.assertEqual(json.loads((self.run / 'completion.json').read_text())['scope'],
                         TODAYS_SCOPE + '; spec review accepted at ' + first + ' with a conditional LAND, repaired to ' + self.reviewed +
                         " (paths ['scripts/orchestration/cur-land.sh', 'scripts/orchestration/declarations.d.ts']) by attestation " +
                         str(self.attestation))

    def tooling_fixture(self):
        return GateTransitionTest.tooling_fixture(self)


class CurationRemoteTest(unittest.TestCase):
    """A curation gate with remote checks (curation-remote slice B): its candidate is the prep commit itself, the CI
    manifest binds that commit, and gate.json pins the remote-suite prep receipt cur-<n>-prep.remote.receipt, whose
    issue, commit, tree, base and integration head gate_core joins with REVIEWED, TREE and BASE at every authorization.
    Synthetic Git fixtures prove the contract only; nothing here launches an agent or a gate unit."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    authorize_fixture, update_fixture_config = GateTransitionTest.authorize_fixture, GateTransitionTest.update_fixture_config
    rebind, write_config = RebaseProofTest.rebind, RebaseProofTest.write_config
    bind, conditional = ConditionalLandTest.bind, ConditionalLandTest.conditional
    STATEMENT = ConditionalLandTest.STATEMENT

    def curation(self, mode='replace', prepared=False):
        """One specialized-prepared curation commit (#7) on BASE, reviewed on the curation axis, with a remote manifest
        of it and its pinned remote-suite prep receipt."""
        from workflow_evidence import reference
        self.authorize_fixture(prepared=False)
        self.git(self.worker, 'reset', '-q', '--soft', self.base)
        self.git(self.worker, 'commit', '-qm', 'Curate fixtures (#7)')
        self.rebind()
        if prepared:
            self.operator.prepare_commit(self.v, dict(kind='curation', preparation=dict(mode='squash', archive=self.archive,
                                         message=dict(path=str(self.message), sha256=digest(self.message)))))
            self.authorize_fixture()
        config = json.loads(self.config.read_text())
        review = config['reviews'].pop('standards')
        config['reviews'].pop('spec')
        config.update(kind='curation', issue=7, reviews=dict(curation=review))
        self.rc = remote_fixtures()
        self.rc.install(self.worker)
        self.addCleanup(self.rc.writable, self.root)
        self.receipt = self.orch / 'logs/cur-7-prep.remote.receipt'
        self.write_receipt()
        config['preservedEvidence'] = [reference(self.receipt)]
        self.write_config(config)
        if mode:
            self.publish(mode)
        return json.loads(self.config.read_text())

    def publish(self, mode='replace', mutate=None):
        self.remote_runs = getattr(self, 'remote_runs', 0) + 1
        path, sha256 = self.rc.publish(self.orch, self.worker, self.base, 'fixture-20261106-120000-%06x' % self.remote_runs, mutate)
        config = json.loads(self.config.read_text())
        config['remoteChecks'] = dict(path=str(path), sha256=sha256, mode=mode)
        self.write_config(config)
        return config['remoteChecks']

    def receipt_text(self, extra=(), **changes):
        """cur-prep.sh --remote-suite's receipt for REVIEWED on BASE; CHANGES replace a field's value (None drops it),
        EXTRA appends raw lines."""
        fields = dict(issue='7', result='ok', branch='implementation', worktree=str(self.worker), commit=self.reviewed, tree=self.tree,
                      base=self.base, integrationBase=self.base, lockfile='1' * 40 + ' ' + '2' * 40, scripts='3' * 64,
                      env='CI=true VITEST_MAX_WORKERS=2 VITEST_MIN_WORKERS=- VITEST_POOL=- TZ=-', mode='full', config='4' * 64,
                      identity='fixture', log='-', toolchain='node v22.0.0 pnpm 10.29.1', tests='remote', checks='5' * 64,
                      testLog='-', testLogSha256='-', sharedStoreCount='2 (pf1 2)', finishedAt='2026-11-06T10:00:00Z')
        fields.update(changes)
        return ''.join('%s=%s\n' % item for item in fields.items() if item[1] is not None) + ''.join(line + '\n' for line in extra)

    def write_receipt(self, extra=(), **changes):
        self.receipt.write_text(self.receipt_text(extra, **changes))

    def repin(self):
        """Pin the receipt as it now stands, as a gate.json written after it would."""
        from workflow_evidence import reference
        config = json.loads(self.config.read_text())
        config['preservedEvidence'] = [item for item in config['preservedEvidence'] if item['path'] != str(self.receipt)] + [reference(self.receipt)]
        self.write_config(config)

    def refusal(self, pattern):
        with self.assertRaisesRegex(RuntimeError, pattern):
            self.core.authorization(self.v, full_validation=True)

    # -- pass
    def test_a_curation_gate_with_remote_checks_authorizes_on_its_pinned_remote_receipt(self):
        self.curation(mode=None)
        for mode in ('replace', 'compare'):
            with self.subTest(mode=mode):
                self.publish(mode)
                config = self.core.authorization(self.v, full_validation=True)
                self.assertEqual((config['kind'], config['remoteChecks']['mode']), ('curation', mode))
                self.assertEqual(self.core.curation_remote_scope(self.v, config),
                                 dict(receipt=str(self.receipt), issue=7, commit=self.reviewed, tree=self.tree, base=self.base))

    def test_a_curation_gate_without_remote_checks_needs_no_remote_receipt(self):
        config = self.curation(mode=None)
        config['preservedEvidence'] = []
        self.write_config(config)
        self.assertIsNone(self.core.curation_remote_scope(self.v, self.core.authorization(self.v, full_validation=True)))

    def test_a_code_gate_with_remote_checks_is_unchanged(self):
        self.authorize_fixture(prepared=False)
        self.rc = remote_fixtures()
        self.rc.install(self.worker)
        self.addCleanup(self.rc.writable, self.root)
        self.publish('replace')
        config = self.core.authorization(self.v, full_validation=True)
        self.assertIsNone(self.core.curation_remote_scope(self.v, config))

    # -- refusals, each named
    def test_no_pinned_or_present_remote_receipt_refuses(self):
        from workflow_evidence import reference
        config = self.curation()
        local = self.orch / 'logs/cur-7-prep.receipt'
        local.write_text(self.receipt_text(tests='local'))
        for name, pinned in (('nothing pinned', []), ('only the local receipt pinned', [reference(local)]),
                             ('the receipt pinned twice', [reference(self.receipt), reference(self.receipt)])):
            with self.subTest(name):
                config['preservedEvidence'] = pinned
                self.write_config(config)
                self.refusal('Curation remote checks need the remote-suite prep receipt pinned once in preservedEvidence: ' + str(self.receipt))
        config['preservedEvidence'] = [reference(self.receipt)]
        self.write_config(config)
        self.receipt.unlink()
        self.refusal('Curation remote-suite prep receipt missing: ' + str(self.receipt))

    def test_a_receipt_edited_after_gate_json_was_written_refuses(self):
        self.curation()
        self.write_receipt(finishedAt='2026-11-06T11:00:00Z')
        self.refusal('Evidence/input changed: ' + str(self.receipt))

    def test_a_receipt_for_another_commit_tree_base_or_issue_refuses(self):
        self.curation()
        sibling = self.git(self.worker, 'commit-tree', self.tree, '-p', self.base, '-m', 'Curate fixtures (#7, amended)')
        for field, value in (('commit', sibling), ('commit', self.base), ('tree', self.git(self.main, 'rev-parse', 'HEAD^{tree}')),
                             ('base', self.reviewed), ('integrationBase', self.reviewed), ('issue', '8')):
            with self.subTest(field=field, value=value):
                self.write_receipt(**{field: value})
                self.repin()
                self.refusal('Curation remote-suite prep receipt mismatch: ' + field + ' ')

    def test_a_malformed_failed_or_local_mode_receipt_refuses(self):
        self.curation()
        cases = [('a repeated key, same value', dict(extra=['commit=' + self.reviewed]), 'repeated key commit'),
                 ('a repeated key, another value', dict(extra=['tests=local']), 'repeated key tests'),
                 ('a line without a key', dict(extra=['stray text']), 'line 23 is not key=value'),
                 ('an empty key', dict(extra=['=value']), 'line 23 is not key=value'),
                 ('a missing field', dict(integrationBase=None), 'missing integrationBase'),
                 ('a failed prep', dict(result='failed'), 'result is not ok'),
                 ('a local-mode receipt', dict(tests='local'), 'tests is not remote'),
                 ('a named test log', dict(testLog='/x/cur-7-prep-vitest.log'), 'tests=remote names a test log'),
                 ('a named test log hash', dict(testLogSha256='6' * 64), 'tests=remote names a test log')]
        for name, change, reason in cases:
            with self.subTest(name):
                self.write_receipt(**change)
                self.repin()
                self.refusal('Malformed curation remote-suite prep receipt ' + str(self.receipt) + ': ' + reason)
        self.receipt.write_bytes(b'issue=7\n\xff\n')
        self.repin()
        self.refusal('Malformed curation remote-suite prep receipt ' + str(self.receipt) + ': not UTF-8 text')

    def test_a_manifest_of_an_amended_sibling_with_the_same_tree_refuses(self):
        self.curation(mode=None)
        sibling = self.git(self.worker, 'commit-tree', self.tree, '-p', self.base, '-m', 'Curate fixtures (#7, amended)')
        self.publish('replace', lambda m, d: self.rc.retrail(m['source'], **{'Gate-Reviewed': sibling}))
        self.refusal('Remote Gate-Reviewed is not the reviewed or prepared commit')
        # A curation candidate is REVIEWED itself: a mapping that names the sibling never widens what CI may bind.
        create_json(self.run / 'mapping.json', dict(SQUASHED=sibling))
        self.refusal('Remote Gate-Reviewed is not the reviewed or prepared commit')

    def test_curation_with_remote_checks_keeps_refusing_lane_rebase_proof_and_carried_review(self):
        config = self.curation()
        lane = dict(mode='light', rule=module('light_lane').RULE, paths=['value'])
        proof = dict(oldBase=self.base, accepted=self.reviewed, acceptedTree=self.tree)
        carry = dict(axis='standards', commit=self.reviewed, tree=self.tree, attestation=dict(path=str(self.receipt), sha256='0' * 64))
        for key, value, reason in (('lane', lane, 'Light lane is supported for code gates only'),
                                   ('rebaseProof', proof, 'Rebase proof is supported for code gates only'),
                                   ('carriedReview', carry, 'Carried review is supported for code gates only')):
            with self.subTest(key):
                self.write_config({**config, key: value})
                self.refusal(reason)

    # -- conditional LAND (gate-repairs) under remote checks
    def test_a_conditional_land_message_repair_authorizes_on_the_repaired_prep_commit(self):
        self.curation()
        stale = self.git(self.worker, 'commit-tree', self.tree, '-p', self.base, '-m', 'Curate fixtures (stale count)')
        self.bind(('curation',), commit=stale)
        land = self.core.authorization(self.v, full_validation=True)['conditionalLand']
        self.assertEqual((land['commit'], land['message']), (stale, True))
        # The receipt and the CI run bind the repaired head; ones of the reviewed E are stale (v1: re-prep and re-push).
        self.write_receipt(commit=stale)
        self.repin()
        self.refusal('Curation remote-suite prep receipt mismatch: commit ')
        self.write_receipt()
        self.repin()
        self.publish('replace', lambda m, d: self.rc.retrail(m['source'], **{'Gate-Reviewed': stale}))
        self.refusal('Remote Gate-Reviewed is not the reviewed or prepared commit')

    # -- submit: the prep reuse mode follows remoteChecks
    def reuse_stub(self):
        """A paths.sh and prep-lib.sh pair whose prep_reusable records its arguments and accepts only remote mode."""
        stub = self.root / 'reuse-stub'
        stub.mkdir()
        (stub / 'paths.sh').write_text('')
        (stub / 'prep-lib.sh').write_text('prep_reusable() { printf "%s\\n" "$*" >> "$here/reuse.log"; '
                                          '[ "${4:-}" = remote ] && echo "receipt: remote suite" || { echo "no prep receipt"; return 1; }; }\n')
        return stub

    def submit_with(self, here):
        """Submit, running the operator's prep-reuse check against HERE's paths.sh and prep-lib.sh."""
        import io
        real = subprocess.run

        def run(argv, *args, **kwargs):
            if isinstance(argv, list) and argv[:2] == ['bash', '-c'] and 'prep_reusable' in argv[2]:
                argv = [*argv[:4], str(here), *argv[5:]]
            return real(argv, *args, **kwargs)
        invocation_id = 'fixture-20261106-010203-abcdef'
        log = str(self.orch / 'logs' / ('bounded-' + invocation_id + '.log'))

        class ReturnedLaunch:
            stdout = io.StringIO('unit: ep-fresh-' + invocation_id + '; log: ' + log + '; id: ' + invocation_id + '\n')

            def wait(self):
                return 0
        launched = []
        with mock.patch.object(self.operator.subprocess, 'run', run):
            self.operator.submit(self.v, launch=lambda argv, **kwargs: launched.append(argv) or ReturnedLaunch())
        return launched

    def test_submit_reuses_the_remote_receipt_only_under_remote_checks(self):
        self.curation(prepared=True)
        stub = self.reuse_stub()
        launched = self.submit_with(stub)
        self.assertEqual((stub / 'reuse.log').read_text().splitlines(), ['7 %s %s remote' % (self.worker, self.base)])
        self.assertEqual(len(launched), 1)
        self.assertIn('LAND_REMOTE_CHECKS_MODE=replace', launched[0])
        self.assertTrue(launched[0][-1].startswith('cur/7@implementation:'))

    def test_a_local_curation_gate_never_reuses_a_remote_receipt(self):
        import shutil
        config = self.curation(mode=None, prepared=True)
        # Only the remote-suite receipt exists, as a remote-mode prep leaves it.
        self.assertFalse((self.orch / 'logs/cur-7-prep.receipt').exists())
        config['preservedEvidence'] = []
        self.write_config(config)
        stub = self.reuse_stub()
        real = self.root / 'real-prep-lib'
        real.mkdir()
        for name in ('paths.sh', 'prep-lib.sh'):
            shutil.copyfile(HERE / name, real / name)
        for here, why in ((stub, 'no prep receipt'), (real, 'no prep receipt')):
            with self.subTest(here=here.name):
                with self.assertRaisesRegex(RuntimeError, 'Curation needs fresh specialized prep/review: ' + why):
                    self.submit_with(here)
                self.assertFalse((self.run / 'submission-claim.json').exists())
        self.assertEqual((stub / 'reuse.log').read_text().splitlines(), ['7 %s %s' % (self.worker, self.base)])


class ObserverDeactivationTest(unittest.TestCase):
    """Collection after the r4 sequence (observer-deactivation-race): the landed unit deactivated with its
    counters gone, then systemd unloaded it. Synthetic rows; no live unit."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    terminal_fixture, remote_config, remote_terminal, tooling_fixture = (GateTransitionTest.terminal_fixture, GateTransitionTest.remote_config,
                                                                         GateTransitionTest.remote_terminal, GateTransitionTest.tooling_fixture)
    host_audit = GateTransitionTest.host_audit

    def terminal_rows(self, **deactivating):
        """The fixture's counted row, then the unit deactivating without counters, then the unloaded unit."""
        progress = self.run / 'resource-progress.jsonl'
        counted = json.loads(progress.read_text().splitlines()[0])
        caps = dict(MemoryMax=str(15 * 1024**3), MemoryHigh='infinity', MemorySwapMax='0', CPUQuotaPerSecUSec='6s', TasksMax='1024',
                    CPUWeight='20', Nice='10', Restart='no', LimitCORE='0', TimeoutStopUSec='5min')
        counted['unit'] = {**counted['unit'], 'systemd': dict(ActiveState='active', Result='success', ExecMainStatus='0', MainPID='4242', **caps)}
        gone = dict(systemctlExit=0, error='', unavailable=['memory.events', 'memory.current', 'memory.stat'])
        systemd = {**caps, **dict(ActiveState='deactivating', Result='success', ExecMainStatus='0', MainPID='0'), **deactivating}
        rows = [counted, {**counted, 'unit': {**gone, 'systemd': {key: value for key, value in systemd.items() if value is not None}}},
                {**counted, 'unit': {**gone, 'systemd': dict(ActiveState='inactive', LoadState='not-found')}}]
        progress.write_text(''.join(json.dumps(row) + '\n' for row in rows))
        return rows

    def violations(self, row):
        invocation = self.operator.owned_invocation(self.v)
        monitor = module('gate_monitor')
        return monitor.violations(self.v, invocation, self.operator.mapping(self.v),
                                  json.loads((self.run / 'resource-baseline.json').read_text()), row, monitor.RefLedger())

    def test_a_landed_gate_collects_and_completes_after_the_r4_sequence(self):
        self.remote_terminal(None)
        self.assertEqual([self.violations(row) for row in self.terminal_rows()], [[], [], []])
        result = self.operator.collect(self.v)
        self.assertTrue(result['passed'], result)
        self.assertTrue(result['checks']['resources'])
        self.assertTrue(self.operator.complete(self.v)['passed'])

    def test_counters_lost_while_the_main_process_runs_still_fail_collection(self):
        for name, props in (('active', dict(ActiveState='active')), ('main process', dict(MainPID='4242')),
                            ('r4 row without MainPID', dict(MainPID=None))):
            with self.subTest(name):
                self.remote_terminal(None) if not (self.run / 'resource-progress.jsonl').exists() else None
                (self.run / 'result.json').unlink(missing_ok=True)
                (self.run / 'cleanup.json').unlink(missing_ok=True)
                rows = self.terminal_rows(**props)
                self.assertEqual(self.violations(rows[1]), [dict(observerMissingCounters='unit')])
                result = self.operator.collect(self.v)
                self.assertEqual((result['passed'], result['checks']['resources']), (False, False))


class CollectionMemoryTest(unittest.TestCase):
    """Collection streams resource-progress.jsonl: every observer row carries every protected ref (about 1 MB
    on the real repository), so a long local suite's file runs to gigabytes (2.59 GB for the waves 1-2
    correction gate) and never fits the 2 GiB driver unit whole. Synthetic rows; no live unit."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    terminal_fixture, remote_config, remote_terminal, tooling_fixture = (GateTransitionTest.terminal_fixture, GateTransitionTest.remote_config,
                                                                         GateTransitionTest.remote_terminal, GateTransitionTest.tooling_fixture)
    host_audit = GateTransitionTest.host_audit
    ROWS, PAD = 24, 1024 * 1024

    def large_row(self):
        """The terminal fixture's observer row grown to about 1 MB, like the real ones before 2026-11-07, whose bulk was
        T3 checkpoints: the extra refs are unprotected, so it passes."""
        self.remote_terminal(None)
        row = json.loads((self.run / 'resource-progress.jsonl').read_text().splitlines()[0])
        row['refs'] = {**row['refs'], **{'refs/t3/pad/%06d' % index: '0' * 40 for index in range(self.PAD // 64)}}
        return row

    def large_progress(self, row, last=None):
        """ROWS copies of the row; `last` replaces the final one."""
        progress = self.run / 'resource-progress.jsonl'
        with progress.open('w') as stream:
            for index in range(self.ROWS):
                stream.write(json.dumps(last if last is not None and index == self.ROWS - 1 else row) + '\n')
        self.assertGreater(progress.stat().st_size, self.ROWS * self.PAD)

    def collect_peak(self):
        import tracemalloc
        tracemalloc.start()
        try:
            result = self.operator.collect(self.v)
            return result, tracemalloc.get_traced_memory()[1]
        finally:
            tracemalloc.stop()

    def test_collection_holds_one_observer_row_at_a_time(self):
        self.large_progress(self.large_row())
        result, peak = self.collect_peak()
        self.assertTrue(result['passed'], result)
        self.assertTrue(result['checks']['resources'])
        self.assertTrue(result['checks']['observedCleanup'])
        self.assertLess(peak, 8 * self.PAD, 'peak %.1f MiB: collection held the whole %d-row file' % (peak / 2**20, self.ROWS))

    def test_a_violation_in_a_late_row_still_fails_and_a_malformed_row_is_reported(self):
        row = self.large_row()
        protected = next(iter(json.loads((self.run / 'protected-refs.json').read_text())))
        self.large_progress(row, last={**row, 'refs': {**row['refs'], protected: '1' * 40}})
        result = self.operator.collect(self.v)
        self.assertEqual((result['passed'], result['checks']['resources']), (False, False))
        (self.run / 'result.json').unlink()
        (self.run / 'cleanup.json').unlink()
        with (self.run / 'resource-progress.jsonl').open('a') as stream:
            stream.write('{"truncated": \n')
        result = self.operator.collect(self.v)
        self.assertEqual((result['checks']['resources'], result['checks']['observedCleanup']), (False, True))
        self.assertEqual([error['check'] for error in result['errors'] if error['check'] == 'resourceObservations'], ['resourceObservations'])


def whole_file_scan(operator, v, invocation, target):
    """Test-only reference: collection's resource scan before streaming (175a3f5b), the whole file read and every
    row parsed and kept, in scan_resources' shape: the `resources` check and the rows guard_cleanup reads."""
    from gate_monitor import RefLedger, violations
    rows = [operator.load_line(line) for line in (target / 'resource-progress.jsonl').read_text().splitlines()]
    ledger = RefLedger()  # one ledger over the rows in order, as the monitor judges them (fix r1)
    return (lambda: all(not violations(v, invocation, operator.mapping(v), operator.load(target / 'resource-baseline.json'), row, ledger)
                        for row in rows if row.get('invocationId')) and any('memory.events' in row.get('unit', {}) for row in rows)), rows


class CollectionEquivalenceTest(unittest.TestCase):
    """The streamed scan returns what the whole-file read did: the same checks, errors and cleanup record over
    normal rows, every input that changes a verdict and every unreadable shape (fix r1, Spec #4). The observer
    writes json.dumps rows, one per line, so the readers agree on line boundaries."""
    setUp, tearDown, git = GateTransitionTest.setUp, GateTransitionTest.tearDown, GateTransitionTest.git
    prepare_commit, authorize_fixture = GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    terminal_fixture, remote_config, remote_terminal, tooling_fixture = (GateTransitionTest.terminal_fixture, GateTransitionTest.remote_config,
                                                                         GateTransitionTest.remote_terminal, GateTransitionTest.tooling_fixture)
    host_audit = GateTransitionTest.host_audit

    def cases(self, row):
        protected = next(iter(json.loads((self.run / 'protected-refs.json').read_text())))
        moved = {**row, 'refs': {**row['refs'], protected: '1' * 40}}
        uncounted = {**row, 'unit': {key: value for key, value in row['unit'].items() if key != 'memory.events'}}
        foreign = {key: value for key, value in row.items() if key != 'invocationId'}
        scratch = self.root / 'left-scratch'
        scratch.mkdir()
        left = {**row, 'guard': {**row['guard'], 'ownedScratch': [str(scratch), str(self.root / 'gone-scratch')]}}
        unguarded = {key: value for key, value in row.items() if key != 'guard'}
        archive = 'refs/archive/fixture/added-during-the-gate'
        added = lambda value: {**row, 'refs': {**row['refs'], archive: value}} if value else row
        reading = row['maintenance']
        worker = {**reading['worktrees'][1], 'maintenance.auto': dict(exitCode=0, value='true')}  # a worker worktree's override
        maintained = {**row, 'maintenance': {**reading, 'worktrees': [reading['worktrees'][0], worker]}}
        line = lambda value: json.dumps(value) + '\n'
        monitor = module('gate_monitor')

        def digested(*rows, tamper=None):
            """ROWS (which list every ref) as the observer writes them since gate-ref-digest: per row, the digests and
            the refs that moved since the previous row (the first: since the snapshot). TAMPER edits the last one."""
            before, text = json.loads((self.run / 'protected-refs.json').read_text()), ''
            for index, listed in enumerate(rows):
                written = {**{key: value for key, value in listed.items() if key != 'refs'}, **monitor.ref_record(self.v, before, listed['refs'])}
                if tamper is not None and index == len(rows) - 1:
                    tamper(written)
                text, before = text + line(written), listed['refs']
            return text
        cases = {'digest rows': digested(row, row, row), 'digest rows: a protected ref moved in a later row': digested(row, moved, row),
                 'digest rows: an archive added during the gate and kept': digested(row, added('2' * 40), added('2' * 40)),
                 'digest rows: an archive added during the gate, then rewritten': digested(row, added('2' * 40), added('3' * 40)),
                 'digest rows: a digest that does not match its refs (a judging error)':
                     digested(row, added('2' * 40), tamper=lambda written: written['protectedRefs'].update(sha256='0' * 64)),
                 'digest rows: a dropped move (a judging error)':
                     digested(row, added('2' * 40), tamper=lambda written: written.pop('protectedRefMoves')),
                 'digest rows after a row that lists its refs (a judging error)': line(row) + digested(row)}
        return {**cases, 'normal rows': line(row) * 3, 'a protected ref moved in a later row': line(row) + line(moved) + line(row),
                'an archive added during the gate and kept': line(row) + line(added('2' * 40)) * 2,
                'an archive added during the gate, then rewritten': line(row) + line(added('2' * 40)) + line(added('3' * 40)),
                'an archive added during the gate, then deleted': line(row) + line(added('2' * 40)) + line(added(None)),
                'automatic maintenance turned on in a later row': line(row) + line(maintained),
                'no row counted memory events': line(uncounted) * 2, 'only rows of another invocation': line(foreign) * 2,
                'a counted row of another invocation beside an uncounted own row': line(foreign) + line(uncounted),
                'scratch left behind': line(row) + line(left), 'a row without its guard record': line(unguarded) + line(row),
                'a malformed row': line(row) + '{"broken": [1, 2\n' + line(row), 'an empty file': '',
                'a blank line': line(row) + '\n' + line(row), 'a truncated last line': line(row) + '{"truncated": ',
                'a last line without its newline': line(row) + json.dumps(row), 'a row that is not an object': line(row) + '[1, 2]\n',
                'no file': None, 'no resource baseline (a judging error)': line(row) * 2}

    def collected(self, scan):
        for name in ('result.json', 'cleanup.json'):
            (self.run / name).unlink(missing_ok=True)
        original = self.operator.scan_resources
        self.operator.scan_resources = scan
        try:
            result = self.operator.collect(self.v)
        finally:
            self.operator.scan_resources = original
        cleanup = self.run / 'cleanup.json'
        return dict(checks=result['checks'], errors=result['errors'], passed=result['passed'],
                    cleanup=json.loads(cleanup.read_text()) if cleanup.is_file() else None)

    def test_the_streamed_scan_matches_the_whole_file_read(self):
        self.remote_terminal(None)
        progress, baseline = self.run / 'resource-progress.jsonl', self.run / 'resource-baseline.json'
        row = json.loads(progress.read_text().splitlines()[0])
        saved = baseline.read_bytes()
        verdicts = {}
        for name, text in self.cases(row).items():
            with self.subTest(name):
                progress.unlink(missing_ok=True)
                if text is not None:
                    progress.write_text(text)
                baseline.write_bytes(saved)
                if name.startswith('no resource baseline'):
                    baseline.unlink()
                reference = self.collected(lambda v, invocation, target: whole_file_scan(self.operator, v, invocation, target))
                streamed = self.collected(self.operator.scan_resources)
                self.assertEqual(streamed, reference)
                verdicts[name] = (reference['checks']['resources'], reference['checks']['observedCleanup'],
                                  sorted({error['check'] for error in reference['errors']} & {'resources', 'resourceObservations'}))
        # The corpus reaches every outcome: passing, each failing check, and both error kinds.
        self.assertEqual(verdicts['normal rows'], (True, True, []))
        self.assertEqual(verdicts['a protected ref moved in a later row'], (False, True, []))
        self.assertEqual(verdicts['an archive added during the gate and kept'], (True, True, []))
        self.assertEqual(verdicts['an archive added during the gate, then rewritten'], (False, True, []))
        self.assertEqual(verdicts['an archive added during the gate, then deleted'], (False, True, []))
        self.assertEqual(verdicts['automatic maintenance turned on in a later row'], (False, True, []))
        self.assertEqual(verdicts['no row counted memory events'], (False, True, []))
        self.assertEqual(verdicts['scratch left behind'], (True, False, []))
        self.assertEqual(verdicts['a malformed row'], (False, True, ['resourceObservations']))
        self.assertEqual(verdicts['a truncated last line'], (False, True, ['resourceObservations']))
        self.assertEqual(verdicts['an empty file'], (False, True, []))
        self.assertEqual(verdicts['no resource baseline (a judging error)'], (False, True, ['resources']))
        # Digest rows (gate-ref-digest) reach the same verdicts, and a ref record that does not rebuild refuses collection.
        self.assertEqual(verdicts['digest rows'], (True, True, []))
        self.assertEqual(verdicts['digest rows: a protected ref moved in a later row'], (False, True, []))
        self.assertEqual(verdicts['digest rows: an archive added during the gate and kept'], (True, True, []))
        self.assertEqual(verdicts['digest rows: an archive added during the gate, then rewritten'], (False, True, []))
        for name in ('a digest that does not match its refs', 'a dropped move', 'after a row that lists its refs'):
            self.assertEqual(verdicts[next(case for case in verdicts if name in case)], (False, True, ['resources']), name)


def light_fixtures():
    spec = importlib.util.spec_from_file_location('light_lane_fixtures', HERE / 'light-lane.test.py')
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


LIGHT_SCOPE = ("Authorized light landing lane (every changed path is outside the full queue's pinned inputs under rule light-lane-v1, "
               'bounded risk, owner 2026-11-01; codegen, pin, typecheck, lint, the full suite and the e2e preflight not run) '
               'and checked completion only; no Cloud/GitHub/promotion qualification')


class LightLaneTest(unittest.TestCase):
    """The optional gate field lane (light-lane-v1, owner decision 2026-11-01). Synthetic Git fixtures:
    a base with the pinned readers and a candidate that changes one orchestration doc."""
    git, prepare_commit, authorize_fixture = GateTransitionTest.git, GateTransitionTest.prepare_commit, GateTransitionTest.authorize_fixture
    update_fixture_config, record_owned_fixture = GateTransitionTest.update_fixture_config, GateTransitionTest.record_owned_fixture
    terminal_fixture, submitted_argv, todays_argv = GateTransitionTest.terminal_fixture, GateTransitionTest.submitted_argv, GateTransitionTest.todays_argv
    tearDown, commit, rebind, write_config = GateTransitionTest.tearDown, RebaseProofTest.commit, RebaseProofTest.rebind, RebaseProofTest.write_config
    PATH = 'docs/agents/lane-fixture.md'

    def setUp(self):
        GateTransitionTest.setUp(self)
        light_fixtures().install(self.main)
        # The pinned workspace.ts imports it; the frozen runtime resolves every local import.
        (self.main / 'e2e/support/diagnostics.ts').write_text('export class HarnessFailure extends Error {}\n')
        # The pinned triage-failures.sh sources these; the freeze loads every sourced helper.
        for helper in ('paths.sh', 'triage-lib.sh'):
            (self.main / 'scripts/orchestration' / helper).write_text('# fixture helper\n')
        # The pinned codegen entry imports it; the freeze resolves every local import.
        (self.main / 'scripts/local-convex/generate.ts').write_text('export {};\n')
        # The pinned vitest.config.ts imports its shard sequencer (speed-ci-shards fix r1).
        (self.main / 'tests/shard-plan.ts').write_text('export class WeightedSequencer {}\n')
        self.git(self.main, 'add', '-A')
        self.git(self.main, 'commit', '-qm', 'pinned readers')
        self.git(self.worker, 'reset', '-q', '--hard', 'feature')
        (self.worker / self.PATH).parent.mkdir(parents=True)
        self.commit(self.worker, {self.PATH: '# Lane fixture\n'}, 'author step')
        self.commit(self.worker, {self.PATH: '# Lane fixture\n\nReviewed.\n'}, 'author step')

    def lane(self, **change):
        config = json.loads(self.config.read_text())
        config['lane'] = {**dict(mode='light', rule='light-lane-v1', paths=[self.PATH]), **change}
        self.write_config(config)
        return config

    def test_claim_argv_with_a_lane_adds_exactly_the_two_bindings(self):
        self.rebind(prepared=True)
        self.lane()
        self.assertTrue(self.core.authorization(self.v, full_validation=True))
        expected = self.todays_argv()
        expected[-2:-2] = ['LAND_LANE=light', 'LAND_LIGHT_EVIDENCE=' + str(self.run) + '/light-evidence']
        self.assertEqual(self.submitted_argv()['argv'], expected)

    def test_each_lane_refusal_comes_before_the_attempt_directory(self):
        self.rebind()
        self.run.rmdir()
        original = self.config.read_text()
        cases = [('shape', 'Invalid lane: exactly mode "light", rule and paths', lambda c: c['lane'].pop('paths')),
                 ('mode', 'Invalid lane', lambda c: c['lane'].update(mode='heavy')),
                 ('extra key', 'Invalid lane', lambda c: c['lane'].update(commit=self.reviewed)),
                 ('paths type', 'Invalid lane', lambda c: c['lane'].update(paths=self.PATH)),
                 ('rule', 'Light lane rule mismatch: light-lane-v0', lambda c: c['lane'].update(rule='light-lane-v0')),
                 ('curation', 'Light lane is supported for code gates only', lambda c: c.update(kind='curation')),
                 ('remote checks', 'Light lane does not combine with remote checks',
                  lambda c: c.update(remoteChecks=dict(path=str(self.orch / 'manifest.json'), sha256='0' * 64, mode='replace'))),
                 ('path list', 'Light lane path list mismatch', lambda c: c['lane'].update(paths=[self.PATH, self.PATH]))]
        for name, message, mutate in cases:
            with self.subTest(name):
                self.config.write_text(original)
                config = self.lane()
                mutate(config)
                self.write_config(config)
                with self.assertRaisesRegex(RuntimeError, '^' + message.replace('(', r'\(')):
                    self.core.authorization(self.v)
                with self.assertRaisesRegex(RuntimeError, '^' + message.replace('(', r'\(')):
                    self.operator.prepare(self.v)
                self.assertFalse(self.run.exists())
        self.commit(self.worker, {'value': 'code\n'}, 'a code path')
        self.rebind()
        self.lane(paths=[self.PATH, 'value'])
        for operation in (self.core.authorization, self.operator.prepare):
            with self.assertRaisesRegex(RuntimeError, '^Light lane refused: value is outside light-lane-v1$'):
                operation(self.v)
        self.assertFalse(self.run.exists())

    def light_terminal(self, record=True, proof=False):
        """A landed light candidate on the frozen runtime, optionally carried by a rebase proof;
        with record, the queue's light verification of the squashed candidate."""
        if proof:
            self.old_base, self.accepted = self.git(self.main, 'rev-parse', 'HEAD'), self.git(self.worker, 'rev-parse', 'HEAD')
            self.accepted_tree = self.git(self.worker, 'rev-parse', 'HEAD^{tree}')
            self.commit(self.main, {'upstream': 'base movement\n'}, 'unrelated upstream change')
            self.git(self.worker, 'rebase', '-q', 'feature')
        self.rebind(prepared=True)
        prepared = json.loads((self.run / 'mapping.json').read_text())
        frozen = Path(self.v['SNAP'])
        (frozen / 'queue.log').unlink();frozen.rmdir()
        (self.run / 'snapshot.json').unlink()
        installed = self.worker / 'node_modules/.pnpm/lock.yaml'
        installed.parent.mkdir(parents=True);installed.write_text('installed fixture\n')
        for name in ('bounded.sh', 'capped.sh', 'bounded-resources.sh', 'bounded-receipt.sh', 'slice-sampler.sh'):
            (self.orch / name).write_text('# fixture wrapper\n')
        config = self.lane()
        self.operator.freeze(self.v)
        self.assertIn('light_lane.py', json.loads((self.run / 'snapshot.json').read_text())['operatorRuntime'])
        from workflow_evidence import reference
        prior = json.loads((self.run / 'prepared.json').read_text())
        prior['bindings'] = [reference(self.run / name) for name in ('mapping.json', 'snapshot.json')]
        (self.run / 'prepared.json').write_text(json.dumps(prior))
        refs = dict(line.split(' ', 1)[::-1] for line in self.git(self.main, 'for-each-ref', '--format=%(objectname) %(refname)').splitlines())
        create_json(self.run / 'protected-refs.json', refs)
        if proof:
            config['rebaseProof'] = dict(oldBase=self.old_base, accepted=self.accepted, acceptedTree=self.accepted_tree)
            config['reviews']['standards'].update(commit=self.accepted, tree=self.accepted_tree)
            self.write_config(config)
        self.git(self.main, 'merge', '--ff-only', prepared['SQUASHED'])
        integrity = module('gate_monitor').run_integrity_checks(self.core.env())
        self.assertTrue(integrity['passed'], integrity)
        self.terminal_fixture(prepared, integrity)
        import shutil
        shutil.rmtree(self.run / 'triage-evidence')
        if record:
            subprocess.run([sys.executable, '-B', str(HERE / 'light_lane.py'), 'verify', str(self.worker), self.base, prepared['SQUASHED'],
                            str(self.run / 'light-evidence')], check=True, capture_output=True)
        return prepared

    def test_without_a_lane_the_frozen_operator_runtime_is_todays(self):
        self.base = self.git(self.main, 'rev-parse', 'HEAD')
        self.v.update(BASE=self.base)
        GateTransitionTest.tooling_fixture(self)
        self.assertEqual(set(json.loads((self.run / 'snapshot.json').read_text())['operatorRuntime']),
                         {'gate-operator.py', 'gate_operator.py', 'gate_core.py', 'gate_monitor.py', 'validation.py',
                          'workflow_evidence.py', 'remote_checks.py'})

    def test_collect_with_a_lane_checks_the_light_record_instead_of_the_suite(self):
        self.light_terminal()
        result = self.operator.collect(self.v)
        self.assertTrue(result['passed'], result)
        self.assertTrue(result['checks']['lightLane'])
        self.assertNotIn('originalSuite', result['checks'])
        self.assertEqual(result['suite'], dict(source='none', lane='light', rule='light-lane-v1'))
        self.assertIn(str(self.run / 'light-evidence/light-verification.json'), {item['path'] for item in result['evidence']})
        self.assertTrue(self.operator.complete(self.v)['passed'])
        self.assertEqual(json.loads((self.run / 'completion.json').read_text())['scope'], LIGHT_SCOPE)

    def test_collect_fails_without_or_with_a_mismatched_light_record(self):
        import shutil
        prepared = self.light_terminal(record=False)
        record = self.run / 'light-evidence/light-verification.json'
        good = None
        cases = [('missing', None, 'No such file'),
                 ('candidate', dict(commit=self.reviewed), 'does not bind this candidate'),
                 ('failed', dict(passed=False), 'does not bind this candidate'),
                 ('rule', dict(rule='light-lane-v0'), 'does not bind this candidate'),
                 ('paths', dict(paths=[]), 'Light verification path list mismatch')]
        for name, change, error in cases:
            with self.subTest(name):
                (self.run / 'result.json').unlink(missing_ok=True)
                shutil.rmtree(self.run / 'light-evidence', ignore_errors=True)
                if change is not None:
                    if good is None:
                        subprocess.run([sys.executable, '-B', str(HERE / 'light_lane.py'), 'verify', str(self.worker), self.base,
                                        prepared['SQUASHED'], str(self.run / 'light-evidence')], check=True, capture_output=True)
                        good = json.loads(record.read_text())
                        shutil.rmtree(self.run / 'light-evidence')
                    (self.run / 'light-evidence').mkdir()
                    create_json(record, {**good, **change})
                result = self.operator.collect(self.v)
                self.assertFalse(result['passed'])
                self.assertFalse(result['checks']['lightLane'])
                self.assertNotIn('originalSuite', result['checks'])
                self.assertEqual(result['suite'], dict(source='none', lane='light', rule='light-lane-v1'))
                self.assertIn(error, json.dumps(result['errors']))
        with self.assertRaisesRegex(RuntimeError, 'Failed result'):
            self.operator.complete(self.v)

    def test_completion_scope_composes_the_lane_with_the_rebase_proof(self):
        self.light_terminal(proof=True)
        self.assertTrue(self.operator.collect(self.v)['passed'])
        self.assertTrue(self.operator.complete(self.v)['passed'])
        self.assertEqual(json.loads((self.run / 'completion.json').read_text())['scope'], LIGHT_SCOPE + '; reviews accepted at ' +
                         self.accepted + ' on ' + self.old_base + ' carried by the mechanical-rebase proof')


MISSING = "import('./missing')"
CODE_IMPORT = 'export {};\n' + MISSING + ';\n'  # The import is at UTF-16 [11, 30]; the text is 32 long.
# Malformed comment ranges for one file, each built around a well-formed lie [start, length] that
# would cover a code import ending the file. Any fault untrusts that file, so the import is refused.
RANGE_FAULTS = {
    'float bounds': lambda start, length: [[float(start), float(length)]],
    'fractional bounds': lambda start, length: [[start - 0.5, length + 0.5]],
    'string bounds': lambda start, length: [[str(start), str(length)]],
    'boolean start': lambda start, length: [[False, length]],
    'negative start': lambda start, length: [[-1, length]],
    'end beyond the text': lambda start, length: [[start, length + 1]],
    'start equal to end': lambda start, length: [[start, length], [length, length]],
    'start after end': lambda start, length: [[1, 0], [start, length]],
    'overlapping': lambda start, length: [[start, length - 1], [start + 1, length]],
    'duplicate range': lambda start, length: [[start, length], [start, length]],
    'unsorted': lambda start, length: [[start, length], [0, start]],
    'three bounds': lambda start, length: [[start, length, length]],
    'a flat pair': lambda start, length: [start, length],
}


def _duplicated(payload, victim):
    text = json.dumps(payload)
    return text[:-1] + ', ' + json.dumps(victim) + ': ' + json.dumps(payload[victim]) + '}'


# Malformed payloads, as helper stdout, from a well-formed `payload` and one `victim` path in it.
# Any fault untrusts every file, so even the files whose own ranges are well formed refuse.
PAYLOAD_FAULTS = {
    'missing path': lambda payload, victim: json.dumps({name: spans for name, spans in payload.items() if name != victim}),
    'extra path': lambda payload, victim: json.dumps({**payload, 'scripts/ghost.ts': []}),
    'duplicate path': _duplicated,
    'string value': lambda payload, victim: json.dumps({**payload, victim: '01'}),
    'object value': lambda payload, victim: json.dumps({**payload, victim: {'01': None}}),
    'number value': lambda payload, victim: json.dumps({**payload, victim: 1}),
    'not an object': lambda payload, victim: json.dumps(list(payload.values())),
}
# The comment that stopped retro W2's gate r1 (candidate scripts/affected-tests/scan.ts:125).
W2_COMMENT = "  // `vi.mock(import('./x'))`: the inner import is its own call.\n"


def old_bound_files(root):
    """The scanner before gate-import-scan, binding only: every resolving match, refusals skipped."""
    import re
    tracked = set(subprocess.run(['git', '-C', str(root), 'ls-files'], check=True, capture_output=True, text=True).stdout.splitlines())
    roots = {name for name in tracked if (name.startswith(('scripts/', 'e2e/')) or
             '/' not in name and Path(name).suffix in ('.json', '.js', '.mjs', '.ts', '.yaml', '.yml'))
             and not any(part == '.private' or part.startswith('.env') for part in Path(name).parts)}
    pending, seen, refused = list(roots), set(), []
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        source = Path(root) / name
        if source.suffix not in ('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'):
            continue
        for imported in re.findall(r"(?:from\s*|import\s*\(\s*|require\s*\(\s*|import\s*)['\"]([^'\"]+)['\"]", source.read_text()):
            if imported.startswith('.'):
                target = os.path.normpath(str(Path(name).parent / imported))
            elif imported.startswith('~/'):
                target = 'src/' + imported[2:]
            else:
                continue
            variants = [target] + [target + suffix for suffix in ('.ts', '.tsx', '.d.ts', '.js', '.jsx', '.mjs', '.cjs', '.json')]
            variants += [target + '/index' + suffix for suffix in ('.ts', '.tsx', '.js')]
            if target.endswith('.js'):
                variants += [target[:-3] + suffix for suffix in ('.ts', '.tsx', '.d.ts')]
            found = set(variants) & tracked
            if not found:
                refused.append(name + ' -> ' + imported)
            pending.extend(found)
    return seen, refused


class ImportScanTest(unittest.TestCase):
    """The freeze's local-import scan: every resolving match binds; only an unresolved one in code refuses."""

    def setUp(self):
        self.operator = module('gate-operator')
        self.root = Path(tempfile.mkdtemp(prefix='import-scan-', dir=os.environ.get('TMPDIR')))
        subprocess.run(['git', 'init', '-q', str(self.root)], check=True)
        self.addCleanup(lambda: __import__('shutil').rmtree(self.root))
        # The scanned tree's own committed helper and installed typescript, as in a gate worktree.
        helper = self.root / 'scripts/orchestration/comment-ranges.mjs'
        helper.parent.mkdir(parents=True)
        helper.write_bytes((HERE / 'comment-ranges.mjs').read_bytes())
        (self.root / 'node_modules').symlink_to(HERE.parent.parent / 'node_modules')
        (self.root / '.git/info/exclude').write_text('node_modules\n')

    def scan(self, source, name='scripts/entry.ts', extra=None):
        for path, text in {name: source, **(extra or {})}.items():
            (self.root / path).parent.mkdir(parents=True, exist_ok=True)
            (self.root / path).write_text(text)
        subprocess.run(['git', '-C', str(self.root), 'add', '-A'], check=True)
        return self.operator.local_runtime_files(str(self.root))

    def assert_ignored(self, source, **options):
        self.assertIn(options.get('name', 'scripts/entry.ts'), self.scan(source, **options))

    def assert_refused(self, source, **options):
        with self.assertRaisesRegex(RuntimeError, r"Unresolved local import: (.*; )?scripts/entry\.[a-z]+ -> \./missing(;|$)"):
            self.scan(source, **options)

    def assert_batch(self, cases, refused, suffix='.ts'):
        """Every case, each its own file, through one run of the real helper (`code_imports`), with the
        unresolved matches the scan would collect: refused, its `./missing` import is still code; otherwise
        none of its imports is."""
        files = {'scripts/case-%d%s' % (index, suffix): (label, source)
                 for index, (label, source) in enumerate(cases.items())}
        unresolved = [(name, source, match) for name, (_, source) in files.items()
                      for match in self.operator.LOCAL_IMPORT.finditer(source) if match.group(1).startswith(('.', '~/'))]
        code = {(name, match.group(1)) for name, _, match in self.operator.code_imports(str(self.root), unresolved)}
        for name, (label, _) in files.items():
            with self.subTest(label):
                if refused:
                    self.assertIn((name, './missing'), code)
                else:
                    self.assertEqual({item for item in code if item[0] == name}, set())

    def test_an_unresolved_import_in_a_comment_is_ignored(self):
        cases = {
            'line comment': 'export {};\n// see ' + MISSING + '\n',
            'trailing line comment': 'export const half = total / 2; // ' + MISSING + '\n',
            'block comment': 'export {};\n/* ' + MISSING + ' */\n',
            'multi-line block comment': '/**\n * Loads it like `' + MISSING + '`.\n */\nexport {};\n',
            'after a regex literal': "if (ok) /x\\//.test(s); // " + MISSING + '\n',
            'after a string holding a quote': "const s = 'it\\'s'; // " + MISSING + '\n',
            'after a template with nesting': 'const t = `a${ {b: `c${1}`}.b }d`; // ' + MISSING + '\n',
            'after a keyword before a regex': 'function f(s) { return /\'/.test(s); } // ' + MISSING + '\n',
            'second comment of a run': 'export {};\n// first\n// ' + MISSING + '\n',
            'second comment on one line': 'export {}; /* first */ // ' + MISSING + '\n',
            'after a shebang': '#!/usr/bin/env node\n// ' + MISSING + '\n',
            'end of file without a newline': 'export {};\n// ' + MISSING,
            'W2 comment': 'export function f() {\n' + W2_COMMENT.replace("'./x'", "'./missing'") + '}\n',
        }
        self.assert_batch(cases, refused=False)

    def test_the_w2_comment_itself_no_longer_refuses(self):
        # It still binds what a resolving import in a comment names, and the helper as a runtime file.
        bound = self.scan('export function loadedModule() {\n' + W2_COMMENT + '  return undefined;\n}\n' +
                          "// import('../../lib/x')\n", name='scripts/affected-tests/scan.ts',
                          extra={'lib/x.ts': 'export {};\n'})
        self.assertLessEqual({'scripts/affected-tests/scan.ts', 'lib/x.ts', 'scripts/orchestration/comment-ranges.mjs'},
                             bound)

    def test_the_same_text_in_code_is_still_refused(self):
        cases = {
            'code': 'export {};\n' + MISSING + ';\n',
            'static import': "import { a } from './missing';\n",
            'a string after real code': 'const a = 1; const s = "see ' + MISSING + '";\n',
            'a template after real code': 'const a = 1; const s = `see ' + MISSING + '`;\n',
            'after // inside a string': "const url = 'http://host'; " + MISSING + ';\n',
            'after // inside a template': 'const url = `http://${host}//`; ' + MISSING + ';\n',
            'after // inside a regex literal': 'const re = /[//]/; ' + MISSING + ';\n',
            'after an escaped // inside a regex literal': 'const re = /https:\\/\\//; ' + MISSING + ';\n',
            'after /* inside a string': "const glob = 'src/*'; " + MISSING + ";\n",
            'after a comment closes': '/* note */ ' + MISSING + ';\n',
            'next line after a line comment': '// note\n' + MISSING + ';\n',
            'inside a template expression': 'const t = `${' + MISSING + '}`;\n',
            'division after an object literal': 'x = {} / 2 + "a/b // ' + MISSING + '";\n',
            'syntax error: unterminated block comment': 'export {};\n/* ' + MISSING + '\n',
        }
        self.assert_batch(cases, refused=True)
        # The same refusal end to end: Git, the scan and the helper.
        self.assert_refused(cases['static import'])

    def test_the_review_reproductions_are_refused(self):
        # Review r1: Unicode line terminators, TypeScript generic closers, division read as a regex,
        # and statement-position regexes (after `for await (…)`, `debugger`, a block, `else`).
        cases = {
            'U+2028 ends a line comment': '// note ' + MISSING + ';\n',
            'U+2029 ends a line comment': '// note ' + MISSING + ';\n',
            'U+2028 after a shebang line comment': '#!/usr/bin/env node\n// note ' + MISSING + ';\n',
            'generic closer then division': 'type N<T> = number; const n = 1 as N<unknown> / 2 + "a/b //"; ' + MISSING + ';\n',
            'instantiation expression then division': 'const x = foo<T> / 2 + "a/b // ' + MISSING + '";\n',
            'division after a trailing decimal point': 'const n = 1. / 2 + "a/b //"; ' + MISSING + ';\n',
            'regex after for await (…)': ('async function f(xs) {\n  for await (const x of xs) /[//]/.test(x); ' + MISSING +
                                         '; const a = [\n  ];\n}\n'),
            'regex after debugger': 'function f(x) {\n  debugger\n  /[//]/.test(x); ' + MISSING + '; const a = [\n  ];\n}\n',
            'regex after a block': 'if (x) {}\n/[//]/.test(s); ' + MISSING + '; const a = [\n];\n',
            'regex after else': 'if (x) f(); else /[//]/.test(s); ' + MISSING + '; const a = [\n];\n',
        }
        self.assert_batch(cases, refused=True)

    def test_jsx_text_is_code_and_jsx_comments_are_comments(self):
        # The extension picks the script kind, so each case keeps its own.
        self.assert_batch({'.tsx text': 'export const A = () => <p>// ' + MISSING + '</p>;\n'}, refused=True, suffix='.tsx')
        self.assert_batch({'.jsx expression': 'export const A = () => <a href="//x">{' + MISSING + '}</a>;\n'},
                          refused=True, suffix='.jsx')
        self.assert_batch({'.js comments': 'export const A = () => <p>{/* ' + MISSING + ' */}x</p>;\n// ' + MISSING + '\n'},
                          refused=False, suffix='.js')

    def test_without_trusted_comment_ranges_every_match_is_code(self):
        comment = 'export {};\n// ' + MISSING + '\n'
        helper = self.root / 'scripts/orchestration/comment-ranges.mjs'
        working = helper.read_bytes()
        cases = {
            'helper fails': lambda: helper.write_text('process.exit(1);\n'),
            'helper prints malformed ranges': lambda: helper.write_text('console.log(JSON.stringify({"scripts/entry.ts": [["a"]]}));\n'),
            'helper omits the file': lambda: helper.write_text('console.log("{}");\n'),
            'helper missing': helper.unlink,
            'typescript missing': (self.root / 'node_modules').unlink,
        }
        for label, breaks in cases.items():
            with self.subTest(label):
                helper.write_bytes(working)
                breaks()
                self.assert_refused(comment)
        with self.subTest('node missing'), mock.patch.object(self.operator, 'execution_tools',
                                                             side_effect=RuntimeError('Missing runtime tool: node')):
            self.assert_refused(comment)

    def test_malformed_comment_ranges_are_untrusted(self):
        # The helper's lie [11, 32] covers the code import in entry.ts; each fault must untrust it.
        entry, other = 'scripts/entry.ts', 'scripts/other.ts'
        files = {other: '// ' + MISSING + '\n'}
        sources = {entry: CODE_IMPORT, **files}
        valid = {entry: [[11, 32]], other: [[0, 22]]}

        def trusted(output):
            # `code_imports` trusts no file when reading the output raises, as on a repeated key.
            try:
                return self.operator.trusted_ranges(sources, output)
            except ValueError:
                return {}
        with self.subTest('control: well-formed ranges are trusted'):
            self.assertEqual(trusted(json.dumps(valid)), {entry: [(11, 32)], other: [(0, 22)]})
        for label, fault in RANGE_FAULTS.items():
            with self.subTest(label):
                self.assertEqual(trusted(json.dumps({**valid, entry: fault(11, 32)})), {other: [(0, 22)]})
        for label, fault in PAYLOAD_FAULTS.items():
            with self.subTest(label):
                self.assertEqual(trusted(fault(valid, other)), {})
        # End to end through the scan, with a helper that prints the output: the lie is trusted when well
        # formed, and a malformed range or payload leaves the import refused.
        helper = self.root / 'scripts/orchestration/comment-ranges.mjs'

        def prints(output):
            helper.write_text('process.stdout.write(' + json.dumps(output) + ');\n')
        prints(json.dumps(valid))
        self.assert_ignored(CODE_IMPORT, extra=files)
        prints(json.dumps({**valid, entry: RANGE_FAULTS['end beyond the text'](11, 32)}))
        self.assert_refused(CODE_IMPORT, extra=files)
        prints(PAYLOAD_FAULTS['duplicate path'](valid, other))
        self.assert_refused(CODE_IMPORT, extra=files)

    def test_one_helper_run_serves_every_file(self):
        files = {'scripts/a.ts': '// ' + MISSING + '\n', 'scripts/b.ts': '/* ' + MISSING + ' */\n'}
        with mock.patch.object(self.operator.subprocess, 'run', wraps=subprocess.run) as run:
            self.scan('// ' + MISSING + '\n', extra=files)
        self.assertEqual(len([call for call in run.call_args_list if call.args[0][0] == 'node']), 1)

    def test_a_resolving_import_inside_a_comment_is_still_bound(self):
        # Targets outside the root families bind only by following imports, including through a comment.
        bound = self.scan("export {};\n// import('../lib/helper')\n/* require('../lib/other.js') */\n",
                          extra={'lib/helper.ts': "export {};\n// see import('./deeper')\n",
                                 'lib/other.ts': 'export {};\n', 'lib/deeper.ts': 'export {};\n'})
        self.assertLessEqual({'scripts/entry.ts', 'lib/helper.ts', 'lib/other.ts', 'lib/deeper.ts'}, bound)

    def test_corpus_bound_set_equals_the_old_scanner(self):
        repository = HERE.parent.parent
        old, refused = old_bound_files(repository)
        new = self.operator.local_runtime_files(str(repository))
        self.assertEqual(refused, [])
        self.assertEqual(old - new, set())
        self.assertEqual(new - old, set(), 'extras over the old scanner')

    def test_corpus_an_import_appended_in_code_is_refused_for_every_file(self):
        # Fail-open probe over every bound JS/TS file: the same import after its text is code, inside a fresh
        # line comment it is a comment, so no file's text leaves the scan in a comment or untrusted state.
        repository = HERE.parent.parent
        names = sorted(name for name in self.operator.local_runtime_files(str(repository))
                       if Path(name).suffix in ('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'))
        self.assertGreater(len(names), 600)
        for label, probe, expected in (('code', '\n;' + MISSING + ';\n', set(names)), ('comment', '\n// ' + MISSING + '\n', set())):
            unresolved = []
            for name in names:
                text = (repository / name).read_text() + probe
                unresolved.append((name, text, self.operator.LOCAL_IMPORT.search(text, len(text) - len(probe))))
            with self.subTest(label):
                self.assertEqual({name for name, _, _ in self.operator.code_imports(str(repository), unresolved)}, expected)


if __name__ == '__main__':
    unittest.main()
