# Continuous catalog integration

The curator owns content, source evidence, the private input lock and review receipts.
The integrator owns engineering, engine adoption, the app's calculation inputs
and the isolated trial. One writer per checkout. Follow [standing decisions](orchestration/decisions.md)
for host limits, sources and permissions. Publishing branches or issues, changing
the app catalog lock and operating production need separate authorization.

## Starting or resuming

Set `EP_CATALOG_DIR` to the trusted private catalog checkout and `EP_APP_DIR`
to the application checkout. Read the catalog's `AGENTS.md` and
`docs/catalog-import/workflow.md` for curation, or the engine's `AGENTS.md`
for a calculator change. In an older worktree, check the repository's main
branch for updated guidance without switching a checkout under review.

On the shared host read `README.md` for current routing and the relevant record
in `${EP_ORCH:-$HOME/repos/everythingpath/ep-orch}/continuous-catalog/`.
Use one entry per capability in the existing private Markdown report.
Elsewhere, use the agreed private batch directory. Compare revisions using
the inspection command below.
An active authoring checkout can be dirty or pinned to an earlier contract.
Verify that pin in a clean checkout before diagnosing a rules failure.

## Handoff

Keep a stable key, affected record IDs, failing example, expected result and
the exact revisions tested. Start with incorrect live results, then the most
blocked records. Confirm source configuration and existing representations
before starting engine work.
Leave licensing questions with curation. With tracker authorization, mirror
a sanitized example in one GitHub issue. Add one comment when a revision is
available and close after the affected sheet passes.

For new calculations and consequential or ambiguous mechanics, use the
[behavior specification](behavior-spec.md) in that entry. Resolve disputed
expectations with the owner before implementing the disputed behavior.
Keep ordinary content on the existing curation path.

When coordination is authorized, follow the private routing guide after
recording new evidence. Include the key, revision, private report reference and
next check. On restart or after a batch, read the latest record. Ignore repeated
or superseded revisions. Record failed delivery for retry. A GitHub label alone
will not wake an idle agent. Stop when no work is ready.

## Inspect without changing any pins

From the app, use a trusted private checkout containing the catalog inspection
command. The optional upgrade must have its matching scope report alongside it.
Obtain the comparison fingerprint from the active release being rehearsed.

```sh
pnpm -s catalog:status --catalog "$EP_CATALOG_DIR"
pnpm -s catalog:status --catalog "$EP_CATALOG_DIR" --upgrade "$PAIR/release.json" --base "$ACTIVE_FINGERPRINT"
```

The JSON compares both Git exports, installed inputs, package files, measured
calculation, recorded production window and offline release files. The production
record is committed evidence. The command never contacts the deployment.
Exit 1 means a discrepancy or invalid input. Missing optional evidence is
listed under `unknown`. Do not infer qualification or a passing journey from
an empty issue list. Use `--contract` to identify the expected missing compatible
lock during candidate assembly. It still reports a nonzero exit until resolved.

For quick feedback on a proposed change, run
`pnpm -s catalog:compatibility --catalog "$EP_CATALOG_DIR"` from the app.
[Local verification](local-verification.md) runs this automatically when the
trusted checkout is configured. Follow the [compatibility guide](catalog-compatibility.md)
for the next checks. An unchanged export, a reused focused result or a missing
environment cannot qualify a release.

## Engineering checks

Reproduce the defect in a failing test, then verify the fix and counterexamples.
Exercise boundaries and removal in engine tests, the saved shape with a
synthetic definition in the app, and affected records in a disposable catalog
checkout. Skip unaffected layers. Recheck old rows and
plan migrations before changing stored shapes. Use a fresh checkout for each
new engine pin. Keep ongoing reviews frozen.

In an authorized isolated app, exercise the affected real Character Sheets.
Save, reload, edit, remove or replace the choice and level up, saving and
reloading after each change. Check displayed and persisted results, including
unaffected choices and spending. Return exact revisions, commands, results, private
evidence and any untested steps in the same entry for curation to retest.

```sh
# Start from committed app code. The target directory must not exist.
pnpm engine:adopt "$ENGINE_SHA" --from "$ENGINE_REPO" --into "$NEW_CHECKOUT"
```

The tool requires a full SHA descended from the pinned engine. It fetches that
commit from a local repository into a retained local ref and creates a detached
worktree from app HEAD. It pins the exact commit, restores and verifies files,
and measures the calculation. Current edits, installed files, shared package
branch and remote branches stay untouched. Keep the candidate on a local branch
before committing. A new measured digest stops adoption after staging for review.
Check the dependency list, including new engine files, app readers and reviewed
data. Keep interpreting the mismatch as unqualified until candidate assembly.
Before authorized publication make E available on the remote engine branch.

## Candidate assembly

1. **App contract A.** Batch related fixes. If calculation inputs changed,
   review the digest from `pnpm catalog:pin` and use the app
   [rotation procedure](../catalog-import/releases.md#rotate-the-calculation-identities).
   Keep the rotation as a separate commit. The old standalone lock can fail
   here. Keep A reachable locally.
2. **Private catalog C.** Give A and engine E to curation. Verify the input lock,
   update affected proofs, retest dependencies and build a qualified standalone
   pair. Record the separate upgrade fingerprint and its comparison base in the
   batch report. An upgrade cannot serve as a fresh install.
3. **Trial app B.** Once authorized, run `pnpm catalog:update "$PAIR/release.json"`
   with the standalone pair. B should differ from A only by `catalog.lock.json`.
   Confirm their exported trees match. Run full checks on B. Exercise all 13
   characters and 4c through save, edit, reload and level-up or linked
   progression. Include the newly affected examples. The current installer
   checks exactly the party scope. Broader coverage needs its own qualification.
4. **Retry.** Keep failed candidates. For a content fix, reuse an unchanged
   calculator. If proposed Q needs calculation fix R, assemble a fresh candidate
   from the production-compatible base P with the cumulative feature changes.
   Exclude Q's identity, proof and lock updates. Propose P to R independently
   in both repos. Rotating Q to R would evict P. Both accepted identities use
   one calculator, so rerun existing sheets and militia fact checks. Recheck
   the base after hotfixes. Never edit the production record to allow a retry.
5. **Release separately.** Rehearse the [upgrade and recovery procedure](../catalog-import/releases.md#after-a-deploy-that-rotates-the-calculation-identity)
   on isolated data, including the calculator-only upgrade when required.
   Check the live base, backup and branch deployment settings before publication.
   After authorized activation, verify the live result and record the activated
   identity before the next forward rotation.

## Rehearse a saved sheet

Use a standalone pair with the current calculation for a fresh installation.
For an existing installation, use the separate upgrade pair built against
its active fingerprint. An older calculation in the compatibility window
lets the new app read an existing release. Initial readiness still requires
the current calculation. A fixture-only replay of a prior release does not
demonstrate fresh installation readiness.

Before upgrading the isolated copy, save a partly spent daily ability and
a timed effect. Include a single ability with a feat where the spend exceeds
the base but fits the total. After the upgrade, compare the saved keys and
values and the displayed balance. For example, ten spent from eleven should
leave one, whether recorded as ten on the original counter or nine plus one.
Check the balance after editing a score and removing and restoring the feat.
Save and reload each time. Check that spending on inactive abilities still
counts against the shared grant. For a negative base, check each destination
limit and leave partial allocations to the GM.

Check Arcane Reservoir spending separately. A character can regain points
during the day, so the recorded spend can exceed capacity. Check the effect
and the spend again after editing and advancing. On a multiclass character,
choose the intended class explicitly. A level added with no class selected
does not advance either class until assigned.

Rehearse a rest last. The Rest shortcut takes the player to daily tracking.
Use Restore daily uses and save, then reload and check hidden daily spending,
preparations, stock and timed effects. A planned upgrade after a party rest
can simplify the transition. Do not clear spending on the players' behalf.
