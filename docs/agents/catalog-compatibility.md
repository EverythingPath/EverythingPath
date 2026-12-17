# Check the catalog readers against an app commit

Use this early check on a trusted local machine with access to the private
catalog. For example, from the app root run

```sh
pnpm -s catalog:compatibility --catalog "$EP_CATALOG_DIR"
pnpm -s catalog:compatibility --revision "$APP_SHA" --catalog-revision "$CATALOG_SHA" --force
pnpm -s catalog:compatibility --compare-base "$BASE_SHA" --force
```

- `--catalog` names the trusted private checkout root. It defaults to
  `EP_CATALOG_DIR`. The app checkout must contain both application histories
  and their engine objects. Keep the matching private source archive in
  `EP_SOURCE_CACHE` or `~/.cache/everythingpath/sources`.
- `--revision` and `--catalog-revision` each take a full lowercase commit SHA.
  Each defaults to the corresponding checkout's `HEAD`, resolved once. The
  report includes both heads and dirty flags. Commit work before testing it.
- `--force` runs the checks even when the exports match. To establish a
  baseline, pass the reported `pinned.commit` as `--revision` with `--force`.
- `--compare-base` takes a trusted full lowercase app commit SHA. Only a
  candidate typecheck that exits 1 or 2 with TypeScript diagnostics triggers
  the extra run. It uses a fresh snapshot of the same catalog commit and
  forces validation of the base even when its export matches the pin. Add
  `--force` to validate an unchanged candidate too.
- Use Node 22, Python 3.10+, Git and the pinned pnpm with a prepared local
  store. Changed and forced checks use a frozen offline install with lifecycle
  scripts disabled. Missing packages or Git objects stop the check.

Only select reviewed, trusted commits and caches. This runs code from both
repositories with local file access. Never expose private inputs to a pull
request, public CI, an untrusted branch or a shared artifact store. The command
rejects common hosted CI environments. Keep its JSON local as well.

On the shared host follow [the resource policy](orchestration/decisions.md#hygiene).
Set a unique `TMPDIR` under `~/repos/everythingpath/.ep-tmp`. Acquire a curator
slot and run the entire command through `"$EP_ORCH/capped.sh"` once. When a
trusted caller already holds the slot and reservation, invoke the command
directly in that scope. It runs each step serially and acquires no locks.
On POSIX, SIGTERM or SIGINT to the Python command stops its active subprocess
group, including Vitest workers, before removing its temporary snapshot.

## Interpret the result

The command prints one JSON object. Use the exit code to gate the caller.

| Exit | Result | Meaning |
| --- | --- | --- |
| 0 | `unchanged` | The Git exports match. Only inspection ran. Use `--force` to check the readers and source bundle. |
| 0 | `compatible` | Verified inputs, private typecheck and all selected tests passed against this exact export. |
| 1 | `failed` | Read `stage` and `hint`. Resolve missing prerequisites or reproduce the failing step privately. |
| 2 | Usage error | Fix the command or environment. Argument errors go to stderr. |

The private `scripts/inputs.py inspect` used by `catalog:status` reproduces the
pinned tree and compares actual exported bytes, including the verified engine.
A changed tree triggers validation. In disposable Git directories the command
restores the original inputs, runs `pin-app` there and checks the resulting
lock against the inspected export. Both checkouts retain their own refs, index,
files, receipts and installed inputs.

The app's `catalog:status --contract` checks the restored engine and reports
release concerns under `readiness`. A stale standalone lock, calculation drift
or production window issue needs separate follow-up. For unchanged baselines without
the status tool, the command verifies the engine with `source-packages.py --check`
and marks status unavailable. The private typecheck must include the contract,
CLI preview and saved feat and spell preview tests. Vitest runs those checks and
all tracked catalog integration test files. Missing coverage, skipped cases,
unknown failures and changed inputs fail closed. TypeScript failures include
diagnostic codes. Child output stays private.

When a base ran, `comparison` gives its commit, result, failure stage and
diagnostic codes where available. `sameExport` compares the two inspected
app trees. The top-level failure and exit 1 always stand.

- `preexisting` means the same export failed on the base with the same
  compiler exit code and complete output after replacing the temporary
  directory name. The command compares that output in memory only.
- `base-compatible` means the base passed the full check. Investigate what
  changed in the candidate.
- `inconclusive` covers all other base failures, including unavailable
  prerequisites, different exports or differences in the compiler output.
  Matching stages or diagnostic codes alone cannot establish a common cause.

A pass gives no release qualification. Use [continuous catalog integration](catalog-integration.md)
for proof updates, a separate pin adoption, qualification and trials. No release
pair, rotation, publication or deployment is performed here.

Run the public synthetic regressions with
`python3 -B scripts/orchestration/catalog-compatibility.test.py`.
