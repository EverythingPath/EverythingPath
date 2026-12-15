# Curation prep: what decides what

Reference for step 2 of the [curation lane](../orchestration/runbook.md#curation-lane). `scripts/orchestration/cur-prep.sh` prepares a curation change for its landing and writes the receipt the landing reads.

Write `briefs/cur-<n>-msg.txt` (title "Curate <family>, batch <k> (#<n>)", a body, the Co-Authored-By trailer), then run `$S/cur-prep.sh --branch "$BRANCH" --worktree "$WT" <n> "$EP_ORCH/briefs/cur-<n>-msg.txt"` (as a `gate` job; see [Chaining heavy jobs](../orchestration/runbook.md#chaining-heavy-jobs)). **Legacy numbered alternative only:** `$S/cur-prep.sh <n> "$EP_ORCH/briefs/cur-<n>-msg.txt"`. The orchestrator commits and rebases only through this script.

**Done:** it exits 0, the batch is the top commit of its recorded worker branch and the receipt path is printed.

| What | Decided by |
| --- | --- |
| The checks and their order | `prep_checks` (`prep-lib.sh`) |
| The test plan | `prep_classify`, `prep_plan`, `prep_plan_collected`, `prep_plan_affected` (`prep-lib.sh`) |
| The guard | `prep_guards` (`prep-lib.sh`) |
| What a rebase hands to the merger | `prep_data_files`, `prep_table_files`, `prep_merge_re` (`prep-lib.sh`); the merger's own refusals: `scripts/catalog-merge.ts` |
| The candidate's identity | `prep_identity` (`prep-lib.sh`), `check_identity` (`cur-prep.sh`) |
| The receipt and its reuse | `prep_write_receipt`, `prep_reusable`, `prep_receipt_evidence` (`prep-lib.sh`) |
| Unsupported file names | `prep_unsupported_names` (`prep-lib.sh`) and its refusal in `cur-prep.sh` |
| Refusals and exit statuses | each refusal prints its reason; the statuses are the `exit` and `return` statements of `cur-prep.sh` and `prep-lib.sh` |
