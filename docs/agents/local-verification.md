# Local verification

From the app checkout with dependencies installed, choose the Git ref you
branched from. On a personal machine run

```sh
pnpm -s verify:local --base main
```

On the shared host read `$EP_ORCH/resource-policy.md` first. Use one curator
slot and one admission for the entire command, including any full fallback
and private checks. Run heavy jobs serially. For example, in Bash

```bash
export EP_ORCH="${EP_ORCH:-$HOME/repos/everythingpath/ep-orch}"
export TMPDIR="$(mktemp -d "$HOME/repos/everythingpath/.ep-tmp/verify-local.XXXXXXXX")"
(
  set -eu
  exec 8<"$EP_ORCH/curator2.lock"
  exec 9<"$EP_ORCH/curator.lock"
  until flock -n 8 || flock -n 9; do sleep 5; done
  exec "$EP_ORCH/capped.sh" pnpm -s verify:local --base main
)
```

Inside an existing admitted command use plain `pnpm -s verify:local --base main`.
The verifier itself takes no locks. To exercise the focused verifier tests,
substitute `python3 -B scripts/orchestration/verify-local.test.py` for the
pnpm invocation above.

## What runs

- `--base <ref>` resolves to a commit. The verifier checks the engine and
  any installed host tools against `packages.lock.json` and runs
  `test:affected` over the committed change, working changes and untracked files.
- Selector exit 3, changed pins, code outside the graph, ignored inputs in
  the graph directories, paths needing Git quoting or changed code with no
  selected tests trigger the full Vitest suite. Other selector errors stop
  the command. An empty successful selection skips Vitest explicitly.
  The verifier recognizes browser-only resource and secret filenames and
  archived cutover records under `e2e/.private/` by name. Unknown ignored
  files there still trigger a full run without reuse.
- `--full` selects the whole suite directly. Use it for changes involving
  computed paths, directory scans or imports the selector might miss,
  including when other changed files already selected some tests.
- `--force` (alias `--no-reuse`) reruns the selection even on a cache hit.
  Combine `--full --force` for a fresh local suite. A failing forced run
  invalidates the previous success for that key.
- The verifier uses the app's `pnpm -s test` with its standard and duration
  reporters. It checks a temporary JSON report for passing tests in every
  expected file. A missing report, zero matches or partial matches fail.

Set `EP_CATALOG_DIR` only to a trusted private checkout. After app success,
including reuse and an empty selection, the verifier always runs
`pnpm -s catalog:compatibility --catalog "$EP_CATALOG_DIR"` when configured.
Compatibility checks **committed app HEAD**. Commit candidate changes before
drawing conclusions about private compatibility. Failure propagates even on
an app cache hit. Without a checkout or on GitHub Actions the verifier reports
the skip. Add `--require-catalog` to fail on a skip. The app cache never
covers private compatibility.

## Scope of reuse

Only clean checkouts with a matching installed pnpm lock and local dependency
tree can share passes. The key covers the app revision, tree and actual file
contents (including locks and local environment files), comparison commit,
selector, test command, mode and expected files, installed dependency contents
and links, system, runtime binaries and environment. It normalizes checkout
paths and excludes transient session identifiers and scratch directory names.
Claude session IDs, task list IDs, messaging credentials, sockets and process
IDs are removed from the selector and test environment before hashing.
The verifier drops pnpm's copy of its own command line so a fresh
`--force` pass can be reused without that flag.
Vite output caches and pnpm install timestamps are excluded. Input changes
during a run invalidate the result. A missing or modified engine or a
modified installed host tool stops the command. Check the engine with
`pnpm -s packages:check` or both packages with `pnpm -s packages:check --host`.

The verifier checks ignored inputs under `src`, `convex`, `scripts`, `tests`
and `e2e`. It also hashes root `.env*` files and installed dependencies.
Other ignored files outside these directories and machine settings such as
`~/.npmrc` can change without invalidating a pass. If your tests depend on
them, run `pnpm -s verify:local --base main --full --force` each time.

The private directory `${XDG_CACHE_HOME:-$HOME/.cache}/everythingpath-verify-local`
holds at most 256 digest slots. A collision replaces an older entry. Each slot
contains only a success digest. No paths, credentials, test logs or catalog
results are stored there. A corrupt entry causes a fresh run.

This is local feedback only. Keep the integrated full test run, typecheck,
lint, browser and release qualification checks in the
[project workflow](orchestration.md). Never use local cache hits as CI or
release evidence.
