# Hosted verification

[CI](../../.github/workflows/ci.yaml) listens for every push and pull request. [Rules coverage](../../.github/workflows/rules-coverage.yml) listens for pull requests to any base and pushes to `main`. Both check out the event revision with full history.

The [Main verification ruleset](https://github.com/EverythingPath/EverythingPath/rules/29783359) requires `checks`, `catalog` and `E2E required` from GitHub Actions on `main`. Keep all three required. The full PR suite runs in `catalog`. When renaming a job, update the ruleset and verify the replacement on a PR before removing the old check.

| Event | CI | Full suite | Browser verification |
| --- | --- | --- | --- |
| Same-repository or fork PR opened, synchronized or reopened | `checks` on GitHub's proposed merge | `catalog` runs `pnpm -s rules:check` | On PRs to `main`, the existing owner and origin checks apply |
| Push to `main` | `checks` on the pushed commit | `catalog` runs `pnpm -s rules:check` | Existing trusted `main` policy |
| Ordinary branch push with both matching PR runs active | `branch checks` keeps the push artifact guard and its tests | The PR's `catalog` run | None on this push |
| Other branch push | Full verification on the pushed commit | `pnpm test` in CI | None on this push |

Full CI checks artifact budgets, generated bindings, calculator packages and pin, migration writers, workflow fixtures, types, lint, deployment boundaries, the web build and its identity. The push budget compares against the previous tip or the default branch merge base. A PR has a different baseline, so both budget checks matter. Each suite installs Chromium first. [The rules checker](../../scripts/check-rules-coverage.ts) runs the full suite, reads fresh results, and propagates failures. The `catalog` job uploads the report, test results and evidence. Hosted verification uses committed app inputs only. Keep the private catalog on trusted hosts.

## How a push defers to a PR

Before checkout, the push step uses the read-only GitHub token to [list open PRs by head](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests) and [list runs for each workflow](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow). It requires a single open PR from the exact repository, branch and SHA, and queued or running `pull_request` runs of both workflows for that PR and base SHA. No branch text enters shell code. Checkout does not persist credentials. The lookup never runs on a PR.

Ordinary unprotected branch pushes, including `release/*`, use the distinct display name `branch checks` even when they run in full. A successful handoff cannot satisfy the required `checks` name. Protected refs, `main`, `gate/*` and `wip/*` keep `checks` and bypass the lookup. Rerunning a push also forces full verification.

- A first push can start before the PR opens or before GitHub lists both runs. That push runs in full. Opening or reopening the PR still verifies the merge candidate. The same conservative fallback covers permission errors, timeouts, missing associations, ambiguous matches and stale or cancelled runs. [Conflicting PRs may receive no workflow run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request).
- The lookup is a point-in-time check. Always require successful PR results. If a PR run later fails or is cancelled, rerun the missing verification on the current candidate. A green push alone provides no merge evidence.
- Each workflow has its own [concurrency group](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) per PR ref for first attempts. A new PR run can cancel superseded work. Pushes and manual retries use distinct run IDs. GitHub does not guarantee dispatch order, so sharing a group across events could cancel the only merge verification. Overlap is preferable in that race.

The [E2E access workflow](../../.github/workflows/e2e.yaml) retains `access / browser` and `E2E required`. Forks and untrusted actors cannot reach service credentials. The aggregate fails unless the first attempt explicitly passes. Mandatory and nightly jobs retain their shared isolated slot and cancellation policy. See [trusted CI configuration](../../e2e/README.md#trusted-ci-configuration).

## Local checks

With app dependencies installed, run `python3 -B scripts/orchestration/ci-routing.test.py` for offline event and API fixtures. The `pnpm -s test:workflow` suite includes these fixtures and the [local verification](local-verification.md) and [catalog compatibility](catalog-compatibility.md) regressions. They use disposable repositories and synthetic catalog inputs. Run `pnpm -s test e2e/support/ci-workflow.test.ts tests/initial-migration-writers.test.ts` for browser provisioning, permissions and migration checks. Run `actionlint` on the workflow files. These checks do not dispatch Actions.
