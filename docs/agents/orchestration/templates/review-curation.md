# Sampled curation review (PRD #251 curation lane)

**Review scope:** the full declared support boundary, unless a fix-round section at the end of this brief narrows it. Broader unfinished acceptance stays with its owner unless a launch dependency or regression is demonstrated.

Batch: ticket #<N> (`gh issue view <N>`), done by an AI curator in the worktree <WT>. Changes are the top commit on actual branch `<BRANCH>`, rebased onto the feature head; see `git -C <WT> show HEAD`. Keep ticket #<N> as the curation discriminator; prep/landing must use this exact branch and <WT>, as the runbook specifies. The curator's answer is at <ORCH>/answers/curation-<N>.md.

## Sources and policy
- Pinned sources, read-only:
  - ~/repos/everythingpath/sources/foundryvtt-pathfinder1 (v11.11, 418761d2)
  - ~/repos/everythingpath/sources/pf1-content (11.4.0, 02f4ab0d)
- Policy:
  - PRD `gh issue view 251` (Decision 17 and the decisions for the content type)
  - `gh issue view 224`, `227` and `241`
  - `docs/catalog-import/curation.md`
  - `docs/agents/orchestration/decisions.md`, the standing owner decisions
- Allowed comparison sources are the PRD, PCGen and the books only. AoN is not allowed. No made-up content.

## Check

Apply all steps on initial review, including every changed line of the batch report and other docs. In a fix round, apply them to the delta and affected records/dependencies, check that each prior finding is fixed, and verify preservation of prior accepted requirements; a new finding outside the delta blocks only if it is hard, else it is a follow-up. Changed promoted records still require exact record-level review evidence. Threat model for a guard or validator the batch changes: <THREAT_MODEL> (default: the Guards rule in `roles/common.md`).
1. **Report.** Read the batch report fully. Confirm every key in the declared support boundary has a disposition consistent with the report and the reviewed data rows, excluded ticket acceptance remains tracked under its owner, and that every count adds up. The shared-store count between the `prep:shared-store-count` markers is written by prep after the rebase, from git; don't recount it by hand.
2. **Sample.** Pick about 10 records spread across the batch, including the unusual ones. Verify each against the pinned source: hashes, verbatim text, values, targets, bonus types, stages, and shared Situations where they apply. Look for anything invented or missed.
3. **Holds.** Holds must be specific and justified. The batch records no notice hold, legal record, Attribution Assessment or evidence (`docs/catalog-import/curation.md#what-a-curation-change-delivers`): an entry is admitted on the reviewed notices of its books (the admission policies in `curation.md` are history).

   The batch applies no inherited-notice rule: an entry requires the notices of the books it declares, or that the scripted match or a reviewed book override gives it (the notice guidance in `curation.md` is history). Importer gaps are reported, not fixed, and name their owner: #738 for spell metadata and reference gaps, #739 for feat prerequisite-parser findings.
4. **Protected and governing records.** When the batch completes the Note of a protected root or a governing body (`docs/catalog-import/curation.md#protected-and-governing-records`), check the Note against the evidence; nothing is re-bound. Filling the Notes earlier batches left empty stays under #744.
5. **Preservation.** Nothing existing was removed or changed beyond this batch. Diff the shared files: the Registry and the overlay.
6. **Tests and tooling.**
   - Tests pin real values and aren't tautological.
   - Any tooling or code change is minimal, correct and tested.
   - Full-corpus `catalog:curate` runs still work.
   - No armor, shield or natural armor bonus targets `ac.other`, and the #734 allowlist in `tests/catalog/ac-other-defense-bonuses.test.ts` didn't grow.
   - Source-reading tests use `skipIf` and are listed in `scripts/orchestration/host-audits.json`. A test that returns early when a source is missing passes silently on CI, so it is a finding.

## Output
Save the report to the path your brief names. Reply in at most 250 words:
- a verdict: **land** or **fix first**. Only a hard finding makes **fix first**; list judgement findings under Follow-ups. A wording finding (a report line, a comment, a hold reason, the prep commit's message) is hard only when you state the incorrect record state or behaviour it describes or the wrong admission or promotion decision it could cause; a false count, hold or admission statement in the batch report stays hard. When every hard finding has a machine-checkable repair X, answer **land once X is fixed**, not fix first. Machine-checkable: a deterministic check establishes its correctness (a count recomputed by a named command, the prep commit's message equal to a named file). A changed operational claim (a hold reason, an admission or safety statement, a runbook step) is never machine-checkable by matching its text: it is reviewed, so fix first, as is a change to a record, a test's logic or generated output. Then write the conditional file your brief names (`curation-conditional.json` beside your report), a JSON object with exactly `{"version": 1, "verdict": "land-once-fixed", "reviewed": "<full SHA of the commit you reviewed>", "paths": [<sorted repo paths the repair may change>], "message": <true if it may change the commit message, else false>, "check": "<command or expected value>"}`: `paths` exactly the files X changes, `message` true when X amends the prep commit's message, and `check` the deterministic check, failing at the reviewed commit and passing once X is done. The gate reads the repair's scope only from that file and refuses a repair outside it; nothing in the report grants scope, and without the file the verdict is an ordinary land or fix first;
- findings, each with file:line, marked hard or judgement.

Parent-disposed deferrals appear once under Carried, never as findings.
