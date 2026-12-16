# Implementation and review

The agent handling the request owns delivery. Work directly by default, including when a task spans the UI, backend, catalog and tests. These instructions supersede earlier staffing, queue and review policies in run notes, issues and templates.

## Work from the outcome

Identify what someone must be able to do and how to observe success. Use the user's latest decisions, the relevant spec and the current checkout. When resuming, check the branch, diff and work already in progress. A queued item or an open issue may already be implemented.

Choose a complete path a user can exercise. Implement, inspect the result and fix what fails. Choose the simplest existing public interface that exposes the behaviour. Handle technical decisions yourself. Continue independent work when blocked, but ask before changing a product requirement, substituting a different outcome or expanding authority.

For the PF1 builder, follow the [party and release decisions](orchestration/decisions.md). When a character fails, follow the failure through the layers that cause it. Defer unrelated coverage, tooling and cleanup. An in-progress branch or the old queue supplies context, never a new assignment.

## Verify the change

- While editing, reproduce the failure or demonstrate the desired behaviour and run the relevant tests. For unfamiliar dependencies, `pnpm -s test:affected --base <base>` can help select tests. Exit 3 means the selection is incomplete. Use the full suite for that candidate.
- Before finishing a feature change, run `pnpm -s typecheck`, `pnpm -s lint` and relevant tests. Follow the [artifact rules](generated-artifacts.md) for generated data.
- When Convex modules or generated interfaces change, regenerate bindings against disposable local Convex with [`bash scripts/orchestration/codegen.sh "$PWD"`](../../scripts/orchestration/codegen.sh) from the repo root. Inspect the generated diff and include required changes. On a committed candidate, regenerate and run `pnpm -s check:convex-generated` to detect drift. That check alone only compares files with Git.
- For UI changes, exercise the affected journey in a browser against an authorized local or isolated target. Verify persisted behaviour after reload. Report anything you couldn't exercise.
- Run the full suite (`pnpm -s test`) on the integrated code candidate before landing. Include the relevant build, browser, workflow and host checks. Retain all required release and migration checks. Reuse passing checks for the same tree, inputs and environment. Rerun what a fix invalidates. For instructions alone, validate the changed skills, links and affected tooling.
- On the shared host, use the [resource and workspace rules](orchestration/decisions.md#hygiene). Leave active locks and evidence intact.

## Review and finish

Review the completed diff against the outcome and [engineering standards](../standards.md) together. Fix defects directly and rerun affected checks. Reserve independent review before landing for changes to access control, persisted data integrity, calculations feeding the militia, catalog publication or migration. Give the reviewer the actual diff, the risk and the behaviour to preserve. If independent review is unavailable, finish the local work and identify the remaining review. Revisit only unresolved or changed risks.

Report the observed result, checks, relevant assumptions and remaining blockers. When interrupted, leave one short restart note with the current revision, unfinished work and next check. Stop when the requested work is verified or all remaining work needs an outside decision or access. Publication, a new ticket and production activation are separate actions.

For ongoing private catalog work, follow [continuous catalog integration](catalog-integration.md) for handoffs, engine adoption and candidate checks.

## Optional coordination

When explicitly requested, split independent outcomes with disjoint edits. Keep shared changes together. Use [runtime guidance](../../.agents/skills/orchestrate-spec/RUNTIMES.md) for delegated work. One owner integrates and verifies the result. A review request alone does not start a team.

For recovery of a previously started scripted gate, consult the [queue runbook](orchestration/runbook.md) and [gate operations](orchestration/operations.md) only for the operation involved. Preserve its original evidence and safety checks. Ordinary work does not enter that queue or require its receipts. [Record promotion](orchestration/t3-reviews.md) has its own evidence rules.
