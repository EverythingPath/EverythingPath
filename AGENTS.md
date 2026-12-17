# Agent guidance

Own the requested outcome through implementation, verification and fixes. Work directly in the assigned checkout. Choose reversible technical details and existing test interfaces yourself. If a decision needs the owner, finish independent work in scope and explain exactly what remains. Stop at the requested outcome.

- For implementation and review, follow [the project workflow](docs/agents/orchestration.md). The old queue, role briefs and review rounds are historical. Parallel work is opt-in.
- For new calculations, consequential changes to mechanics or ambiguous rules, use the [behavior specification](docs/agents/behavior-spec.md) before coding.
- For a catalog or engine handoff, start with [continuous catalog integration](docs/agents/catalog-integration.md). Check the private batch record and run `pnpm -s catalog:status --catalog "$EP_CATALOG_DIR"` against a trusted checkout before changing pins.
- Keep local work local. Preserve uncommitted changes, other worktrees and the shared stash. Obtain authorization for publishing, tracker writes, destructive changes, spending and live operations.
- For PF1 launch work, use [party scope](docs/catalog-import/party-scope.md) and [standing decisions](docs/agents/orchestration/decisions.md). Check a real character through save, edit, reload and level-up. Catalog coverage alone cannot show that a sheet works.
- For GitHub issues use [the tracker conventions](docs/agents/issue-tracker.md). See [triage labels](docs/agents/triage-labels.md) for triage and [Wayfinder](docs/agents/wayfinder.md) for shared decision maps.
- Use the [glossary](GLOSSARY.md) in code and copy. Follow the [domain documentation layout](docs/agents/domain.md) and [engineering standards](docs/standards.md).
- For product context, consult the [militia board and rules corpus](docs/product/militia-board.md#militia-rules-corpus), [PF1 builder data model](docs/pf-character-sheet-data-model.md), [settled behaviour](docs/product/settled-behaviour.md) or [owner trial](docs/owner-trial.md) as needed.
- Read [generated artifact guidance](docs/agents/generated-artifacts.md) before expanding datasets, snapshots, manifests or reports.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
