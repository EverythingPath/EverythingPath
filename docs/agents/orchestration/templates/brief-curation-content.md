# Curation: #<N> <TITLE>

Deliver reviewed data rows, shared-store records, a report and cases in the tests on released entries for an exact set of candidates (`docs/catalog-import/curation.md#what-a-curation-change-delivers`).

- **Ticket:** `gh issue view <N>`. It lists the exact keys and the acceptance criteria.
- **Precedent:** the races batch #328 (`git log --oneline --grep '#328'`; report `docs/catalog-import/races-328.md`) and its correction commit. Follow their conventions for the overlay, the `--candidates` tooling and the report layout; its inventory and attribution records are no longer delivered.

## Read first
- PRD `gh issue view 251`: Implementation Decision 17 and the decisions for this content type, plus the acceptance appendix comment.
- Attribution policy: `gh issue view 224`, `227` and `241`.
- The consuming feature contract for this content type: find it under `docs/character-sheet/` and `docs/catalog-import/`.
- The curation workflow: `docs/catalog-import/curation.md`, `README.md` and `releases.md`.

## What to do
1. **Draft.** Run `pnpm -s catalog:curate --candidates …` for exactly this batch. Keep output in a git-ignored scratch folder inside the worktree.
2. **Disposition.** Give every key exactly one disposition, using the PRD's categories: supported/admitted, specifically held / dependently omitted, explicitly unsupported / prose-only, or excluded with the contract reason. Add no new scope. Admission is the gate's, on the reviewed notices of an entry's books; the admission policies in `docs/catalog-import/curation.md#admission-policies` are history.
3. **Books and notices.** Write no Attribution Assessment, evidence, legal record or notice hold. An entry requires the notice of every book it declares, or that the #227 scripted match or a reviewed book override gives it (`docs/catalog-import/curation.md#the-227-admission-rule`); `pnpm -s catalog:notice-coverage` names the books whose notice the register still lacks. Report them; never invent coverage.
4. **Records.** Complete the required Modifiers, Sources, prerequisite and proficiency facts, and the note, action-conditional and Item Ability records. Do the separate prose-only description pass too. **Use the shared Situations from `curation.md` wherever they apply**, and use local labels only when no shared Situation fits. Preserve exact rule identity and stable remaps. For class batches, validate schedules through level 20. For gear, validate Base Items, defaults and end state. For companions, validate version-specific sources. Calculations that can't be done stay outstanding. Never turn them into attribution holds. Put armor, shield and natural armor bonuses on `ac` (or their own leaf), never on `ac.other`, where they would stack with a real armor, shield or natural armor bonus; `tests/catalog/ac-other-defense-bonuses.test.ts` fails on a new one (#734).
5. **Demonstrate.** Show representative output through the public resolver and an isolated saved-sheet/catalog preview. Run the gates, and add cases that pin real values to the tests on released entries (`tests/catalog/released-*.test.ts`).
6. **Report.** Write the batch report next to the #328 report, covering every key's disposition, the evidence, holds, outstanding mechanics, and the commands with their results.
   In its preservation section, where the report counts the files the batch adds to the shared store (`tests/fixtures/pinned/`), put this marker block instead of a count of your own. The orchestrator's prep (`scripts/orchestration/cur-prep.sh`) fills it in after rebasing the batch onto the feature head, from `git diff --diff-filter=A` grouped by source, so the count is right after the rebase. Copy it exactly, with nothing between the two lines; describe the files themselves (which records, which were already on the base) in your own sentence next to it:

   ```markdown
   <!-- prep:shared-store-count -->
   <!-- /prep:shared-store-count -->
   ```

## Rules

- **File locations.** Put the report at `docs/catalog-import/<family>-<N>.md`, upstream files in the pinned store (`tests/fixtures/pinned/`, read with its loaders) and test cases in the tests on released entries. Add nothing under `scripts/catalog/legal/` and no `tests/fixtures/<family>-<N>/` directory: either makes the prep's test plan full. Keep candidate selections in scratch; don't commit them.
- **Never break full-corpus `catalog:curate` runs.** Report importer gaps, don't fix them, and name the ticket that owns each: spell metadata and reference gaps (empty descriptors, unresolved journal-page `@UUID` links) belong to #738, and feat prerequisite-parser findings to #739. A gap neither covers gets its own entry in the report.
- **Protected and governing records.** Give such a record (a protected root in earlier fixtures, or a body that governs another entry) its evidence-backed Note; nothing is re-bound (`docs/catalog-import/curation.md#protected-and-governing-records`). Filling the Notes earlier batches left empty stays under #744.
- **Record-level `3.5` tags:** never exclude such an entry; the importer contract (`docs/catalog-import/README.md:75`) excludes only whole 3.5 packs. A tag alone does not hold it. Do not curate it: report its key and tag to the orchestrator and wait for the answer.

## Checks
- `pnpm -s typecheck`
- `pnpm -s lint`
- `pnpm -s check:initial-migration-writers`
- `pnpm catalog:pin`
- the gates, run with the source paths above
- When `pnpm -s test:affected` exits 3, or the brief says the slice changes a gate outcome, an import's output or a regenerated artifact, run `scripts/orchestration/host-audits.sh --local <your worktree>` through `capped.sh` on your final tree before the report and give its last line in the report; remote CI skips the tests it runs.
- The impact plan’s relevant test files. Use specialized curation prep for the light/full catalog decision; retain full landing-queue validation. Reuse matching evidence as your brief's validation plan says. Catalog shards, `tests/` directories and any full suite run through WIP CI (`roles/curator.md`, Checks).

## Final answer
- disposition counts and notable cases;
- holds and outstanding mechanics;
- files changed;
- check results;
- time spent per phase;
- workflow problems.
