# Standing owner decisions

## Workflow

Use [implementation and review](../orchestration.md) for current work. For work started or resumed from 2026-12-12, treat `$EP_ORCH/open-decisions.md`, old execution policies and role assignments as run history. Verify outstanding changes against the checkout. Preserve the original models, commits and review evidence. For an existing gate, consult the instructions at its recorded revision. The last queue instructions are available through `git show fc695f628:docs/agents/orchestration.md` and `git show fc695f628:docs/agents/orchestration/decisions.md`.

The [per-book licensing decision](#sources) and [record review rules](#curation-lane) still apply.

## Launch and admission (2026-11-10)

The [campaign milestone](https://github.com/EverythingPath/EverythingPath/issues/767#issuecomment-6781563210) is for the party to build and level its characters in production. Keep the broader [builder PRD](https://github.com/EverythingPath/EverythingPath/issues/251) and catalog of 21 class variants and eight races as longer-term work. Preserve [settled behaviour](../../product/settled-behaviour.md), one editable Character, advisory rules, access control, permanent militia facts and frozen history.

- Use the [party builds](../../../scripts/catalog/party/party-builds.json) and [party scope](../../catalog-import/party-scope.md). Identify characters by number. Confirm unclear paper-sheet choices with the owner. Preserve gaps and record any agreed one-offs explicitly.
- `pnpm -s catalog:party-scope --status` measures catalog availability. Track saved choices and advancement, browser results and manual gaps separately. `pnpm -s mvp:status` describes the broader inventory.
- Use the [local trial](../../owner-trial.md) when authorized. Check the release matches the code. Protect existing trial data. A failed scope is usable only under fixture isolation. Production requires a qualified release.
- Keep code and isolated tests separate from publication. Deploying, rehearsing with Cloud data (#714), production activation (#413), legacy cleanup (#715), and changes to retention or purge policy each need the owner's authorization. Follow the [Character migration procedure](../../initial-character-migration-write-gate.md) and [backfill procedure](../../initial-character-backfill.md). After activation, repair forward.

## Sources

Use the [pinned checkouts](../../owner-trial.md#before-you-start) read-only. Check rules against primary sources before implementing or reviewing them. Verify examples before using them in tickets. Use published examples or homebrew players can create. Compare the PRD, PCGen and available books. Use individual Archives of Nethys pages without scraping, and d20pfsrd only to locate a name. Archetypes and prestige classes come from the PRD and PCGen (#716).

Follow the [admission rule](../../catalog-import/curation.md#the-227-admission-rule) and the 2026-11-25 per-book licensing decision. Keep reviewed registry notices, source matching, Product Identity exclusions, holds, dependent omissions and exception reviews. A matched, checked PCGen OGL block can provide notice evidence for its book. The owner supplies any missing notice text before final merge. Never invent notice text or remove a hold to pass qualification.

## Curation lane

Follow [curation](../../catalog-import/curation.md) when changing content. Keep shared Situations and full-corpus compatibility. Hold record-level 3.5 tags. Trim notice text consistently before hashing. Check the writer, `pnpm -s catalog:pin`, affected import results and relevant tests.

- Batch related changes before the integrated tests. Run `pnpm -s catalog:refresh` once if only verification inputs changed. Use `pnpm -s catalog:refresh --catalog` for changes to attribution, imported content or scope. It rebuilds the linked inventories, party scope, verification, test counts and digest in order.
- Inspect the changed keys and reasons for holds. Include `--verify` when checking inventory freshness. Plain `--check` misses stale projections.

Write new records as drafted. Unverified mechanics may ship as labelled, with personal adjustments or homebrew where appropriate. A rule-value record marked `held` applies nothing. Identity decisions and book or notice evidence apply only when checked. Keep a current receipt for each checked record. [Promotion review](t3-reviews.md) is required only when raising a record to `checked`. Changes to a checked payload or its sources require fresh evidence. A scripted curation gate still requires its sample review.

## Hygiene

- Keep credentials, private fixtures and player identities out of notes and commits. Leave environment files and `e2e/.private` alone. Let authorized tools load credentials themselves.
- On the shared machine, use a unique `TMPDIR` under `~/repos/everythingpath/.ep-tmp/`, outside checkouts. Some tests execute scripts whose module resolution depends on this location.
- Use the shared `$EP_ORCH` (default `~/repos/everythingpath/ep-orch`). Read `$EP_ORCH/resource-policy.md` before heavy work. Hold a free curator slot only for the duration of a `$EP_ORCH/capped.sh` command. Run typecheck separately so it gets the correct memory limit. Keep the existing memory, disk and lock limits. Run one heavy job at a time while the owner is using the machine. Diagnose resource failures before retrying.
- Preserve other sessions' work, parked branches, worktrees, failed runs and frozen evidence. Cleanup of unlanded work needs the owner's approval.
