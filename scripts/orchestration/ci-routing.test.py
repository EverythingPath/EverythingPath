"""Exercise the hosted workflow definitions with offline GitHub API fixtures."""
from contextlib import redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]


def workflow(name):
    # Use the app's YAML 1.2 parser, including for the "on" key.
    script = "console.log(JSON.stringify(require('yaml').parse(require('fs').readFileSync(process.argv[1], 'utf8'))))"
    return json.loads(subprocess.check_output(
        ['node', '-e', script, '.github/workflows/' + name], cwd=ROOT))


CI = workflow('ci.yaml')
RULES = workflow('rules-coverage.yml')
CHECKS = CI['jobs']['checks']
STEPS = CHECKS['steps']
REPO = 'org/app'
BRANCH = 'release/one&two'
SHA = 'a' * 40


class BranchChecks(unittest.TestCase):
    def setUp(self):
        self.pr = dict(number=4, state='open', base=dict(sha='b' * 40),
                       head=dict(repo=dict(full_name=REPO), ref=BRANCH, sha=SHA))
        self.run_info = dict(event='pull_request', head_branch=BRANCH, head_sha=SHA,
                             head_repository=dict(full_name=REPO), status='in_progress',
                             conclusion=None, pull_requests=[dict(number=4, base=self.pr['base'])])
        self.open = json.dumps([self.pr])
        self.active = json.dumps(dict(workflow_runs=[self.run_info]))

    def route(self, responses=(), **overrides):
        step = STEPS[0]
        self.assertEqual(step['id'], 'route')
        self.assertEqual(step['shell'], 'python')
        self.assertEqual(step['if'], "github.event_name == 'push'")
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp, 'output')
            output.touch()
            env = dict(GITHUB_REPOSITORY=REPO, GITHUB_REF='refs/heads/' + BRANCH,
                       GITHUB_SHA=SHA, GITHUB_OUTPUT=str(output), GITHUB_REF_PROTECTED='false',
                       GITHUB_RUN_ATTEMPT='1', GH_TOKEN='fixture')
            env.update(overrides)
            with patch.dict(os.environ, env, clear=True), redirect_stdout(StringIO()), patch(
                'subprocess.check_output', side_effect=responses
            ) as api:
                exec(step['run'], {})
            self.calls = [call.args[0] for call in api.call_args_list]
            return output.read_text().splitlines()

    def test_only_a_matching_pair_of_pr_workflows_takes_over(self):
        queued = json.dumps(dict(workflow_runs=[dict(self.run_info, status='queued')]))
        self.assertEqual(self.route([self.open, queued, self.active]), ['duplicate=true'])
        prefix = ['gh', 'api', '--method', 'GET']
        self.assertEqual(self.calls, [
            prefix + ['repos/org/app/pulls', '--raw-field', 'state=open', '--raw-field', 'head=org:' + BRANCH],
            *[prefix + [f'repos/org/app/actions/workflows/{file}/runs', '--raw-field', 'event=pull_request',
                        '--raw-field', 'head_sha=' + SHA] for file in ('ci.yaml', 'rules-coverage.yml')]
        ])

    def test_first_push_before_open_and_unrelated_pr_heads_run_everything(self):
        for prs in ([], [self.pr, self.pr], [dict(self.pr, state='closed')],
                    [dict(self.pr, head=dict(self.pr['head'], sha='old'))],
                    [dict(self.pr, head=dict(self.pr['head'], ref=BRANCH.upper()))],
                    [dict(self.pr, head=dict(self.pr['head'], repo=dict(full_name='fork/app')))]):
            with self.subTest(prs=prs):
                self.assertEqual(self.route([json.dumps(prs)]), [])

    def test_missing_stale_or_cancelled_pr_run_keeps_full_push(self):
        for changes in (dict(head_sha='old'), dict(head_repository=dict(full_name='fork/app')),
                        dict(head_branch='other'), dict(event='push'), dict(pull_requests=[]),
                        dict(pull_requests=[dict(number=5, base=self.pr['base'])]),
                        dict(pull_requests=[dict(number=4, base=dict(sha='old'))]),
                        dict(status='completed', conclusion='cancelled'), dict(status='waiting')):
            with self.subTest(changes=changes):
                stale = json.dumps(dict(workflow_runs=[dict(self.run_info, **changes)]))
                self.assertEqual(self.route([self.open, self.active, stale]), [])

    def test_lookup_failures_leave_all_push_checks_enabled(self):
        for failure in (FileNotFoundError(), subprocess.TimeoutExpired('gh', 10),
                        subprocess.CalledProcessError(1, 'gh'), 'not JSON', '{}', 'null', '[{}]'):
            with self.subTest(failure=failure):
                self.assertEqual(self.route([failure]), [])
                self.assertEqual(self.route([self.open, self.active, failure]), [])
        self.assertEqual(self.route([self.open, '{"workflow_runs":[]}']), [])

    def test_special_refs_and_manual_retries_do_not_consult_the_api(self):
        self.assertEqual(self.route(GITHUB_REF='refs/heads/main'), ['main=true'])
        for branch in ('gate/a', 'wip/a', 'Main'):
            self.assertEqual(self.route(GITHUB_REF='refs/heads/' + branch), [])
        self.assertEqual(self.route(GITHUB_REF='refs/tags/v1'), [])
        self.assertEqual(self.route(GITHUB_REF_PROTECTED='true'), [])
        self.assertEqual(self.route(GITHUB_RUN_ATTEMPT='2'), [])


class WorkflowContracts(unittest.TestCase):
    def test_all_pr_targets_and_main_get_checks_and_fresh_rules(self):
        self.assertEqual(CI['on'], dict(push=None, pull_request=None))
        self.assertEqual(RULES['on'], dict(push=dict(branches=['main']), pull_request=None))
        self.assertNotIn('if', CHECKS)
        self.assertTrue(CHECKS['name'].startswith("${{ github.event_name == 'push' &&"))
        self.assertTrue(CHECKS['name'].endswith("'branch checks' || 'checks' }}"))
        catalog = RULES['jobs']['catalog']
        self.assertNotIn('if', catalog)
        self.assertNotIn('name', catalog)
        self.assertEqual([s['run'] for s in catalog['steps'] if 'run' in s and 'if' not in s], [
            'pnpm install --frozen-lockfile', 'pnpm exec playwright install --with-deps --only-shell chromium',
            'pnpm -s rules:check'])
        for job in (CHECKS, catalog):
            checkout = next(s for s in job['steps'] if s.get('uses') == 'actions/checkout@v4')
            self.assertEqual(checkout['with'], {'fetch-depth': 0, 'persist-credentials': False})
            self.assertFalse(any('continue-on-error' in s for s in job['steps']))

    def test_only_explicit_handoff_skips_build_and_suite(self):
        full = "steps.route.outputs.duplicate != 'true'"
        suite = "github.event_name == 'push' && steps.route.outputs.main != 'true' && " + full
        commands = {line.strip(): step.get('if') for step in STEPS[1:] for line in step.get('run', '').splitlines()}
        self.assertIsNone(commands['node scripts/check-artifacts.mjs --ci'])
        for command in ('pnpm install --frozen-lockfile', 'pnpm check:convex-generated', 'pnpm -s packages:check',
                        'pnpm -s catalog:pin', 'pnpm -s check:initial-migration-writers', 'pnpm -s test:workflow',
                        'pnpm typecheck', 'pnpm lint', 'pnpm test:build', 'pnpm build', 'test -s public/build-identity.json'):
            self.assertEqual(commands[command], full)
        self.assertEqual(commands['pnpm test'], suite)
        self.assertEqual(commands['pnpm exec playwright install --with-deps --only-shell chromium'], suite)

    def test_untrusted_or_incomplete_browser_verification_fails_closed(self):
        access = workflow('e2e.yaml')
        self.assertEqual(access['on']['pull_request'], dict(branches=['main']))
        self.assertNotIn('pull_request_target', access['on'])
        self.assertEqual(access['concurrency'], {'group': 'e2e-ci-slot-0', 'cancel-in-progress': False})
        self.assertEqual(workflow('e2e-nightly.yaml')['concurrency'], access['concurrency'])
        browser = access['jobs']['access']
        self.assertEqual(browser['uses'], './.github/workflows/e2e-runner.yaml')
        self.assertEqual(workflow('e2e-runner.yaml')['jobs']['browser']['environment'], 'e2e')
        for guard in ('github.actor', 'github.triggering_actor', 'github.event.pull_request.user.login'):
            self.assertIn(guard + " == 'AndreasUnunger'", browser['if'])
        self.assertIn('github.event.pull_request.head.repo.full_name == github.repository', browser['if'])
        required = access['jobs']['required']
        self.assertEqual(required['name'], 'E2E required')
        self.assertEqual(required['needs'], ['access'])
        self.assertEqual(required['if'], '${{ always() }}')
        step, = required['steps']
        self.assertEqual(step['env'], dict(JOB_RESULT='${{ needs.access.result }}',
                                           REQUIRED_RESULT='${{ needs.access.outputs.required_result }}'))
        for job in ('success', 'failure', 'skipped', 'cancelled', ''):
            for result in ('passed', 'failed', ''):
                status = subprocess.run(['bash', '-ec', step['run']], capture_output=True,
                                        env=dict(JOB_RESULT=job, REQUIRED_RESULT=result))
                self.assertEqual(status.returncode == 0, (job, result) == ('success', 'passed'))

    def test_separate_pr_cancellation_and_read_only_permissions(self):
        self.assertEqual(CI['permissions'], {'contents': 'read', 'pull-requests': 'read', 'actions': 'read'})
        self.assertEqual(RULES['permissions'], {'contents': 'read'})
        self.assertEqual(STEPS[0]['env'], {'GH_TOKEN': '${{ github.token }}'})
        pr = "github.event_name == 'pull_request' && github.run_attempt == 1"
        for definition, prefix in ((CI, 'ci-'), (RULES, 'rules-')):
            self.assertEqual(definition['concurrency'], {
                'group': prefix + '${{ ' + pr + ' && github.ref || github.run_id }}',
                'cancel-in-progress': '${{ ' + pr + ' }}'})
            self.assertNotIn('secrets.', json.dumps(definition))
            for job in definition['jobs'].values():
                self.assertNotIn('permissions', job)
                self.assertNotIn('environment', job)


if __name__ == '__main__':
    unittest.main()
