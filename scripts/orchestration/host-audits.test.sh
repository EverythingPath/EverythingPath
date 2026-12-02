#!/usr/bin/env bash
# host-audits.sh against a fixture candidate: a stub pnpm writes the Vitest JSON report for the
# selection it is given and notes its checkout, heavy.lock and TMPDIR; the real remote_checks.py judges
# the run. --local runs at the end, against its own stub, which writes the listed tests' statuses.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
. "$here/paths.sh"
run_tmp host-audits-test
dir=$run_tmp
trap 'chmod -R u+w "$dir"; rm -rf "$dir"' EXIT
fails=0
check() { if [[ $2 == "$3" ]]; then echo "ok    $1"; else echo "FAIL  $1: got '$2', want '$3'"; fails=1; fi; }

mkdir -p "$dir/scripts" "$dir/bin" "$dir/orch/logs"
cp "$here/host-audits.sh" "$here/paths.sh" "$here/remote_checks.py" "$here/workflow_evidence.py" "$dir/scripts/"
cat > "$dir/bin/pnpm" <<'STUB'
#!/usr/bin/env bash
[[ $1 == --version ]] && { echo 10.29.1; exit 0; }
[[ $1 == install ]] && exit 0
[[ $1 == test ]] || exit 99
printf '%s\n' "$*" > "$EP_ORCH/pnpm-test-argv"
flock -n "$EP_ORCH/heavy.lock" true && held=no || held=yes
printf '%s %s\n' "$held" "$PWD" > "$EP_ORCH/pnpm-test-context"
printf '%s\n' "$TMPDIR" > "$EP_ORCH/pnpm-test-tmpdir"
for arg; do [[ $arg == --outputFile.json=* ]] && out=${arg#--outputFile.json=}; done
python3 -B "$FIXTURES" report "$PWD" files=tests/b.test.ts ${HOST_REPORT_OPTIONS:-} > "$out"
[[ -z ${SOURCE_EDIT:-} ]] || printf 'changed while the audits ran\n' >> "$SOURCE_EDIT"
exit "${PNPM_TEST_STATUS:-0}"
STUB
chmod +x "$dir/scripts/"*.sh "$dir/bin/pnpm"

main=$dir/main wt=$dir/wt
git init -q -b feature "$main"
printf '{"name":"fixture"}\n' > "$main/package.json"
printf 'lockfileVersion: fixture\n' > "$main/pnpm-lock.yaml"
printf 'node_modules/\n' > "$main/.gitignore"
mkdir -p "$main/scripts/orchestration" "$main/tests"
python3 -B "$here/remote-checks.test.py" audit-list > "$main/scripts/orchestration/host-audits.json"
printf '// fixture\n' > "$main/tests/a.test.ts"; printf '// fixture\n' > "$main/tests/b.test.ts"
git -C "$main" add -A
git -C "$main" -c user.name=Test -c user.email=test@example.test commit -qm base
git -C "$main" worktree add -q -b implementation "$wt"
git -C "$wt" -c user.name=Test -c user.email=test@example.test commit --allow-empty -qm candidate
base=$(git -C "$main" rev-parse HEAD)
read -r manifest sha < <(PATH="$dir/bin:$PATH" python3 -B "$here/remote-checks.test.py" fixture "$dir/orch" "$wt" "$base")

# audit <name> [VAR=value...]: one host-audits.sh run into a fresh evidence directory $dir/orch/<name>.
audit() {
  local name=$1; shift
  mkdir "$dir/orch/$name"; rm -f "$dir/orch/pnpm-test-argv"
  rc=0
  env MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin:$PATH" FIXTURES="$here/remote-checks.test.py" "$@" \
    bash "$dir/scripts/host-audits.sh" "$wt" "$manifest" "${AUDIT_SHA:-$sha}" "$dir/orch/$name" > "$dir/out" 2>&1 || rc=$?
}
field() { python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$@"; }

audit pass
check 'listed tests passing on the gate host pass' "$rc $(grep -c '^host-audits passed: 1 listed tests in 1 files$' "$dir/out")" '0 1'
check 'the verdict is recorded' "$(field "$dir/orch/pass/host-audits.json" passed)" 'True'
check 'Vitest gets exactly the listed files and one anchored pattern' "$(cat "$dir/orch/pnpm-test-argv")" \
  "test tests/b.test.ts --testNamePattern=^(?:suite tests/b\\.test\\.ts works)\$ --reporter=default --reporter=json --outputFile.json=$dir/orch/pass/host-audits-report.json"
check 'the run is in a clean ep-gate-audits checkout under heavy.lock' \
  "$(grep -c "^yes $dir/ep-gate-audits-wt-" "$dir/orch/pnpm-test-context")" '1'
check 'the clean checkout is removed and the list kept' \
  "$(find "$dir" -maxdepth 1 -name 'ep-gate-audits-*' | wc -l) $(cmp -s "$dir/orch/pass/host-audits-list.json" "$wt/scripts/orchestration/host-audits.json" && echo same)" '0 same'

audit skipped HOST_REPORT_OPTIONS=skipped=tests/b.test.ts
check 'a listed test skipped on the gate host fails' \
  "$rc $(grep -c '^host-audits refused: Host-audit test not passed on the gate host: skipped: tests/b.test.ts > suite tests/b.test.ts works$' "$dir/out")" '1 1'
audit exited PNPM_TEST_STATUS=1
check 'a non-zero Vitest exit fails even with a green report' "$rc $(grep -c '^host-audits refused: Host-audit run exited 1$' "$dir/out")" '1 1'
AUDIT_SHA=$(printf '0%.0s' {1..64}) audit hash
check 'another manifest hash is refused' "$rc $(grep -c '^host-audits refused: Remote manifest hash mismatch$' "$dir/out")" '1 1'

# --receipt: the same run for a commit in the main checkout, into a create-only, read-only receipt directory.
mkdir -p "$dir/sources/fixture"; printf 'pinned\n' > "$dir/sources/fixture/record.txt"
commit=$(git -C "$wt" rev-parse HEAD)
receipt() {
  local name=$1; shift
  rm -f "$dir/orch/pnpm-test-argv"
  rc=0
  env MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin:$PATH" FIXTURES="$here/remote-checks.test.py" "$@" \
    bash "$dir/scripts/host-audits.sh" --receipt "${RECEIPT_COMMIT:-$commit}" "$base" "${RECEIPT_DIR:-$dir/orch/host-audits-receipts/$name}" > "$dir/out" 2>&1 || rc=$?
}
modes() { stat -c %a "$1" "$1"/* | sort -u | tr '\n' ' '; }
verify_receipt() {
  env MAIN="$main" PATH="$dir/bin:$PATH" python3 -B -c 'import sys; sys.path.insert(0, sys.argv[1]); import remote_checks as r
r.verify_receipt(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], sys.argv[6], sys.argv[7], sys.argv[8], sys.argv[9]); print("verified")' \
    "$here" "$1" "$2" "$(git -C "$wt" rev-parse 'HEAD^{tree}')" "$base" "$wt" "$dir/orch" \
    "$(sha256sum < "$wt/scripts/orchestration/host-audits.json" | cut -d' ' -f1)" "$main" 2>&1 | tail -1
}
receipt r1
path=$dir/orch/host-audits-receipts/r1/receipt.json
check 'a receipt run passes and names its receipt' \
  "$rc $(grep -c '^host-audits receipt passed: 1 listed tests in 1 files$' "$dir/out") $(grep -c "^host-audits receipt: $path [0-9a-f]\{64\}\$" "$dir/out")" '0 1 1'
check 'the receipt directory holds the receipt, list and report, all read-only' \
  "$(ls "$dir/orch/host-audits-receipts/r1" | tr '\n' ' ')$(modes "$dir/orch/host-audits-receipts/r1")" \
  'host-audits-list.json host-audits-report.json receipt.json 444 555 '
check 'the receipt run is the same selection in a clean checkout of the commit under heavy.lock, then removed' \
  "$(grep -c "^yes $dir/ep-gate-audits-receipt-r1-" "$dir/orch/pnpm-test-context") $(find "$dir" -maxdepth 1 -name 'ep-gate-audits-*' | wc -l) $(grep -c -- '--testNamePattern=^(?:suite tests/b\\.test\\.ts works)\$' "$dir/orch/pnpm-test-argv")" '1 0 1'
check 'the gate verifies the receipt for the candidate' "$(verify_receipt "$path" "$(grep -o '[0-9a-f]\{64\}$' "$dir/out")")" 'verified'
receipt r1
check 'an existing receipt directory is refused before anything runs (create-only)' \
  "$rc $(grep -c 'the receipt directory exists or cannot be created (create-only)' "$dir/out") $([[ -e $dir/orch/pnpm-test-argv ]] && echo ran || echo none)" '1 1 none'
# tsx listens on $TMPDIR/tsx-<uid>/<pid>.pipe, and a Unix socket path holds at most 107 bytes. The
# script picks only the run TMPDIR's name; it sits under the real <repo parent>/.ep-tmp, shallower
# than this test's MAIN, so the check rebuilds that real path from the name with the largest pid.
long=gate-feature-grants-1b-class-feature-modifiers-r2
rm -f "$dir/orch/pnpm-test-tmpdir"; receipt "$long"
run_name=$(basename "$(cat "$dir/orch/pnpm-test-tmpdir")")
socket="$repos/.ep-tmp/$run_name/tsx-$(id -u)/$(cat /proc/sys/kernel/pid_max).pipe"
check "a long receipt name keeps tsx's socket path within 107 bytes" \
  "$rc $([[ $run_name =~ ^host-audits-[0-9a-f]{8}-.{6}$ ]] && echo short || echo "$run_name") $(( ${#socket} <= 107 ))" '0 short 1'
check 'the clean checkout still carries the long receipt name' "$(grep -c "^yes $dir/ep-gate-audits-receipt-$long-" "$dir/orch/pnpm-test-context")" '1'
RECEIPT_DIR=$dir/orch/elsewhere/r2 receipt r2
check 'a receipt directory outside ORCH/host-audits-receipts is refused' "$rc $(grep -c 'the receipt directory must be' "$dir/out")" '1 1'
RECEIPT_COMMIT=$(printf 'f%.0s' {1..40}) receipt r3
check 'an unknown commit is refused' "$rc $(grep -c 'no commit' "$dir/out") $([[ -e $dir/orch/host-audits-receipts/r3 ]] && echo made || echo none)" '1 1 none'
receipt r4 PNPM_TEST_STATUS=1
check 'a failed run still writes its read-only receipt, which records the refusal and fails' \
  "$rc $(grep -c '^host-audits receipt refused: Host-audit run exited 1$' "$dir/out") $(field "$dir/orch/host-audits-receipts/r4/receipt.json" verdict | grep -c "'passed': False") $(modes "$dir/orch/host-audits-receipts/r4")" \
  '1 1 1 444 555 '
receipt r5 SOURCE_EDIT="$dir/sources/fixture/record.txt"
check 'a source changed while the audits run refuses the receipt, which binds the inputs the run started from' \
  "$rc $(grep -c '^host-audits receipt refused: Host-audit inputs changed during the run: ~/repos/everythingpath/sources/fixture$' "$dir/out") $(field "$dir/orch/host-audits-receipts/r5/receipt.json" verdict | grep -c "'passed': False") $(ls "$dir/orch/host-audits-receipts/r5" | tr '\n' ' ')$(modes "$dir/orch/host-audits-receipts/r5")" \
  '1 1 1 host-audits-list.json host-audits-report.json receipt.json 444 555 '
printf 'pinned\n' > "$dir/sources/fixture/record.txt"
printf 'outside the source\n' > "$dir/outside.txt"; ln -s "$dir/outside.txt" "$dir/sources/fixture/linked.txt"
receipt r6
check 'a source holding a symlink is refused, naming the link, before anything runs (links are not followed)' \
  "$rc $(grep -cxF "remote refused: Host-audit source holds a symlink (links are not followed): $dir/sources/fixture/linked.txt" "$dir/out") $(grep -c "could not capture the run's inputs" "$dir/out") $([[ -e $dir/orch/pnpm-test-argv || -e $dir/orch/host-audits-receipts/r6/receipt.json ]] && echo ran || echo none)" '1 1 1 none'
rm "$dir/sources/fixture/linked.txt"

git -C "$wt" rm -q scripts/orchestration/host-audits.json
git -C "$wt" -c user.name=Test -c user.email=test@example.test commit -qm 'no list'
audit nolist
check 'a candidate without a list fails before Vitest' "$rc $(grep -c 'the candidate has no host-audit list' "$dir/out") $([[ -e $dir/orch/pnpm-test-argv ]] && echo ran || echo none)" '1 1 none'
# --local <worktree>: the same selection with `pnpm test` in a worktree as it stands, under the caller's capped.sh
# reservation; no checkout, install, receipt, verdict file or heavy.lock. Its own stub writes a report holding the
# local list's three tests with the statuses in LOCAL_STATUSES (absent leaves the test out) and an unlisted test of the
# same file with LOCAL_OTHER's (default skipped, as the name pattern filters it), in Vitest 4's JSON shape, so the gate's
# judgement reads it. As Vitest does, it rewrites the results cache under node_modules/.vite unless given --no-cache,
# writes and deletes its bundled config in node_modules/.vite-temp (creating it), and prints a line. LOCAL_LIST_EDIT
# drops the list's last test while it runs; LOCAL_HOLD marks the run started and holds it until it is released.
mkdir -p "$dir/bin-local"
cat > "$dir/bin-local/pnpm" <<'STUB'
#!/usr/bin/env bash
[[ $1 == test ]] || exit 99
printf '%s\n' "$*" > "$EP_ORCH/pnpm-test-argv"
flock -n "$EP_ORCH/heavy.lock" true && held=no || held=yes
printf '%s %s %s\n' "$held" "$PWD" "$TMPDIR" > "$EP_ORCH/pnpm-test-context"
stat -c %a "$TMPDIR" > "$EP_ORCH/pnpm-test-tmpmode"
[[ -z ${LOCAL_HOLD:-} ]] || { touch "$EP_ORCH/stub-started"; for _ in $(seq 200); do [[ -e $EP_ORCH/stub-release ]] && break; sleep 0.05; done; }
for arg; do [[ $arg == --outputFile.json=* ]] && out=${arg#--outputFile.json=}; done
echo 'vitest: the run'
[[ " $* " == *' --no-cache '* ]] || { mkdir -p node_modules/.vite/vitest/da39; printf '{"results":[]}\n' > node_modules/.vite/vitest/da39/results.json; }
sleep 0.01; mkdir -p node_modules/.vite-temp; printf 'bundled\n' > node_modules/.vite-temp/vitest.config.ts.mjs; rm node_modules/.vite-temp/vitest.config.ts.mjs
[[ -z ${LOCAL_LIST_EDIT:-} ]] || python3 -B -c 'import json, sys; p = sys.argv[1]; v = json.load(open(p)); v["tests"].pop(); json.dump(v, open(p, "w"))' \
  scripts/orchestration/host-audits.json
python3 -B - "$PWD" "$out" ${LOCAL_STATUSES:-passed passed passed} <<'PY'
import json, os, sys
root, out, statuses = sys.argv[1], sys.argv[2], sys.argv[3:]
listed = [('tests/a.test.ts', 'suite a', '(pinned) works'), ('tests/b.test.ts', 'suite b', 'one'), ('tests/b.test.ts', 'suite b', 'two')]
files = {}
for (file, describe, title), status in zip(listed, statuses):
    if status != 'absent':
        files.setdefault(file, []).append((describe, title, status))
files.setdefault('tests/b.test.ts', []).append(('suite b', 'other', os.environ.get('LOCAL_OTHER', 'skipped')))
results = [dict(name=root + '/' + file, status='failed' if any(s == 'failed' for _, _, s in tests) else 'passed',
                assertionResults=[dict(ancestorTitles=[d], title=t, fullName=d + ' ' + t, status=s) for d, t, s in tests])
           for file, tests in files.items()]
every = [s for tests in files.values() for _, _, s in tests]
failed = sum(item['status'] == 'failed' for item in results)
json.dump(dict(success=not failed, numTotalTestSuites=2 * len(results), numPassedTestSuites=2 * (len(results) - failed),
               numFailedTestSuites=2 * failed, numPendingTestSuites=0, numTotalTests=len(every), numPassedTests=every.count('passed'),
               numFailedTests=every.count('failed'), numPendingTests=every.count('skipped'), numTodoTests=0, testResults=results), open(out, 'w'))
PY
exit "${PNPM_TEST_STATUS:-0}"
STUB
chmod +x "$dir/bin-local/pnpm"
lwt=$dir/local
git -C "$main" worktree add -q -b local-audits "$lwt" "$base"
cat > "$lwt/scripts/orchestration/host-audits.json" <<'LIST'
{
  "kind": "host-audits-v1",
  "sources": ["~/repos/everythingpath/sources/fixture"],
  "tests": [
    {"file": "tests/a.test.ts", "fullName": "suite a (pinned) works"},
    {"file": "tests/b.test.ts", "fullName": "suite b one"},
    {"file": "tests/b.test.ts", "fullName": "suite b two"}
  ]
}
LIST
git -C "$lwt" -c user.name=Test -c user.email=test@example.test commit -qam 'local list'
mkdir -p "$lwt/node_modules/.vite/vitest/da39"; printf '{"results":[["earlier",{}]]}\n' > "$lwt/node_modules/.vite/vitest/da39/results.json"
# What a run must leave as it was, however it ends (decision r2), beside its TMPDIR being gone: the worktree's git
# status, and every regular file under node_modules/.vite/vitest with a digest of its contents. No time is compared.
state() { git -C "$1" status --porcelain; (cd "$1/node_modules/.vite/vitest" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum); }
same() { diff <(printf '%s\n' "$1") <(state "$lwt") | wc -l; }
tmp_left() { read -r _ _ tmpdir < "$dir/orch/pnpm-test-context"; [[ -e $tmpdir ]] && echo kept || echo removed; }
cache=$lwt/node_modules/.vite/vitest/da39
before=$(state "$lwt"); touch -d '2001-01-01' "$cache"
check "the worktree check passes a cache directory whose time alone changed" "$(same "$before")" '0'
before=$(state "$lwt"); touch -r "$cache/results.json" "$dir/cache-time"
printf '{"results":[["EARLIER",{}]]}\n' > "$cache/results.json"; touch -r "$dir/cache-time" "$cache/results.json"  # in place
check "the worktree check fails a cache file whose bytes changed at the same size and time" "$(( $(same "$before") > 0 ))" '1'
printf '{"results":[["earlier",{}]]}\n' > "$cache/results.json"
# local [VAR=value...]: one `host-audits.sh --local` run with a capped.sh reservation, its arguments in largs.
largs=(--local "$lwt")
local_audits() {
  rm -f "$dir/orch/pnpm-test-argv"
  rc=0
  env MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin-local:$PATH" BOUNDED_RESERVATION=capped-test "$@" \
    bash "$dir/scripts/host-audits.sh" "${largs[@]}" > "$dir/out" 2> "$dir/err" || rc=$?
}
ran() { [[ -e $dir/orch/pnpm-test-argv ]] && echo ran || echo none; }
selection='test tests/a.test.ts tests/b.test.ts --testNamePattern=^(?:suite a \(pinned\) works|suite b one|suite b two)$'

RECEIPT_COMMIT=$(git -C "$lwt" rev-parse HEAD) receipt local-selection
check "the gate's selection for the local fixture list" "$(sed 's/ --outputFile\.json=.*//' "$dir/orch/pnpm-test-argv")" \
  "$selection --reporter=default --reporter=json"
before=$(state "$lwt")
local_audits
check "--local leaves the worktree's status and results cache as they were and removes its TMPDIR: a passing run" \
  "$(same "$before") $(tmp_left)" '0 removed'
check '--local with every listed test passed exits 0 and prints the count' "$rc $(cat "$dir/out")" '0 host-audits local: 3 of 3 passed'
check '--local runs the selection the gate runs for the same list, without the results cache' \
  "$(sed 's/ --outputFile\.json=.*//' "$dir/orch/pnpm-test-argv")" "$selection --no-cache --reporter=default --reporter=json"
read -r held cwd tmpdir < "$dir/orch/pnpm-test-context"
check '--local runs in the worktree itself, without heavy.lock, in a TMPDIR it removes' \
  "$held $cwd $([[ $tmpdir == "$dir/.ep-tmp/host-audits-local-"* ]] && echo ep-tmp) $([[ -e $tmpdir ]] && echo kept || echo removed) $(grep -c -- "--outputFile.json=$tmpdir/" "$dir/orch/pnpm-test-argv")" \
  "no $lwt ep-tmp removed 1"
check '--local writes nothing in the worktree and makes no checkout' \
  "$(git -C "$lwt" status --porcelain | wc -l) $(find "$dir" -maxdepth 1 -name 'ep-gate-audits-*' | wc -l)" '0 0'
check "--local sends Vitest's output to stderr" "$(cat "$dir/err")" 'vitest: the run'
check '--local creates its TMPDIR owner-only' "$(cat "$dir/orch/pnpm-test-tmpmode")" '700'
local_audits LOCAL_STATUSES='passed failed passed' PNPM_TEST_STATUS=1
check "--local leaves the worktree's status and results cache as they were and removes its TMPDIR: a failing run" \
  "$(same "$before") $(tmp_left)" '0 removed'
check '--local with a listed test failed exits 1 and names it' "$rc
$(cat "$dir/out")" '1
host-audits local: failed: tests/b.test.ts > suite b one
host-audits local: Vitest exited 1
host-audits local: 2 of 3 passed'
local_audits LOCAL_STATUSES='passed passed skipped'
check '--local with a listed test skipped exits 1 and names it, though Vitest exited 0' "$rc
$(cat "$dir/out")" '1
host-audits local: skipped: tests/b.test.ts > suite b two
host-audits local: 2 of 3 passed'
local_audits LOCAL_STATUSES='absent passed passed'
check '--local with a listed test absent from the report exits 1 and names it' "$rc
$(cat "$dir/out")" '1
host-audits local: missing: tests/a.test.ts > suite a (pinned) works
host-audits local: 2 of 3 passed'
local_audits PNPM_TEST_STATUS=1
check '--local with every listed test passed but Vitest exited 1 exits 1 and says so' "$rc
$(cat "$dir/out")" '1
host-audits local: Vitest exited 1
host-audits local: 3 of 3 passed'
local_audits LOCAL_OTHER=passed
check '--local with an unlisted test run beside the listed ones exits 1 and names it, as the gate refuses it' "$rc
$(cat "$dir/out")" '1
host-audits local: Host audits ran an unlisted test: tests/b.test.ts > suite b other
host-audits local: 3 of 3 passed'
local_audits LOCAL_STATUSES='passed passed skipped' LOCAL_LIST_EDIT=1
check '--local judges the list it selected from, though the list changed during the run' "$rc
$(cat "$dir/out")
$(git -C "$lwt" diff --stat | wc -l)" '1
host-audits local: skipped: tests/b.test.ts > suite b two
host-audits local: 2 of 3 passed
2'
git -C "$lwt" checkout -q -- scripts/orchestration/host-audits.json
largs=(--local local)
(cd "$dir" && CDPATH=$dir local_audits && exit "$rc") && rc=0 || rc=$?
check '--local resolves a relative worktree path without CDPATH' "$rc $(cat "$dir/out")" '0 host-audits local: 3 of 3 passed'
largs=(--local "$lwt")
# The invocation the templates give: the script by its path relative to where it runs, with CDPATH set.
copies=("$lwt/scripts/orchestration/"{host-audits.sh,paths.sh,remote_checks.py,workflow_evidence.py})
cp "$dir/scripts/"{host-audits.sh,paths.sh,remote_checks.py,workflow_evidence.py} "$lwt/scripts/orchestration/"
for cdpath in "$lwt" .; do
  for run in "$lwt scripts/orchestration/host-audits.sh ." "$dir local/scripts/orchestration/host-audits.sh local"; do
    read -r cwd script path <<< "$run"
    rc=0
    (cd "$cwd" && env CDPATH="$cdpath" MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin-local:$PATH" BOUNDED_RESERVATION=capped-test \
      "$script" --local "$path" > "$dir/out" 2> "$dir/err") || rc=$?
    check "the documented invocation from ${cwd/$dir/DIR}, $script --local $path, with CDPATH=${cdpath/$dir/DIR}" \
      "$rc $(cat "$dir/out")" '0 host-audits local: 3 of 3 passed'
  done
done
rm "${copies[@]}"
# A TERM to the script while Vitest runs: it exits 143 once the run ends, and its trap removes the TMPDIR.
before=$(state "$lwt"); rm -f "$dir/orch/stub-started" "$dir/orch/stub-release"
env MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin-local:$PATH" BOUNDED_RESERVATION=capped-test LOCAL_HOLD=1 \
  bash "$dir/scripts/host-audits.sh" --local "$lwt" > "$dir/out" 2> "$dir/err" &
pid=$!
for _ in $(seq 200); do [[ -e $dir/orch/stub-started ]] && break; sleep 0.05; done
kill -TERM "$pid"; touch "$dir/orch/stub-release"
rc=0; wait "$pid" || rc=$?
check "--local leaves the worktree's status and results cache as they were and removes its TMPDIR: a run ended by TERM" \
  "$rc $(same "$before") $(tmp_left)" '143 0 removed'
# A signal to the script's process group, with no timing. The launcher gives the script its own group, and INT's
# default action, which a background job starts without. A stub mkdir first on PATH creates the TMPDIR, then signals
# its own group, dying of it as mkdir would. A stub rm signals the group before it removes an existing TMPDIR, then
# removes it. Each notes the TMPDIR it signalled for.
mkdir -p "$dir/bin-signal"
cat > "$dir/bin-signal/mkdir" <<'STUB'
#!/usr/bin/env bash
PATH=${PATH#*:} mkdir "$@" || exit
if [[ -n ${MKDIR_SIGNAL:-} && ${!#} == */host-audits-local-* ]]; then
  printf '%s\n' "${!#}" > "$EP_ORCH/signalled"; kill -"$MKDIR_SIGNAL" 0
fi
STUB
cat > "$dir/bin-signal/rm" <<'STUB'
#!/usr/bin/env bash
if [[ -n ${RM_SIGNAL:-} && ${!#} == */host-audits-local-* && -d ${!#} ]]; then
  printf '%s\n' "${!#}" > "$EP_ORCH/signalled"; kill -"$RM_SIGNAL" 0
fi
PATH=${PATH#*:} exec rm "$@"
STUB
chmod +x "$dir/bin-signal/mkdir" "$dir/bin-signal/rm"
launch='import os, signal, sys
os.setpgid(0, 0)
signal.signal(signal.SIGINT, signal.SIG_DFL)
os.execvp(sys.argv[1], sys.argv[1:])'
for case in 'mkdir TERM 143 none' 'mkdir INT 130 none' 'rm TERM 0 ran' 'rm INT 0 ran'; do
  read -r stub signal want run <<< "$case"
  rm -f "$dir/orch/signalled" "$dir/orch/pnpm-test-argv"
  env MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin-signal:$dir/bin-local:$PATH" BOUNDED_RESERVATION=capped-test \
    MKDIR_SIGNAL="$([[ $stub == mkdir ]] && echo "$signal" || true)" RM_SIGNAL="$([[ $stub == rm ]] && echo "$signal" || true)" \
    python3 -c "$launch" bash "$dir/scripts/host-audits.sh" --local "$lwt" > "$dir/out" 2> "$dir/err" &
  rc=0; wait $! || rc=$?
  signalled=$(cat "$dir/orch/signalled")
  check "--local leaves no TMPDIR when $signal reaches its process group from $stub" \
    "$rc $([[ $signalled == "$dir/.ep-tmp/host-audits-local-"* ]] && echo signalled) $([[ -e $signalled ]] && echo kept || echo removed) $(ran)" \
    "$want signalled removed $run"
done
# A second signal to the group from the stub rm, while the cleanup that TERM (INT) to the script during Vitest started
# removes the TMPDIR. (A second signal at the script's normal end is the rm cases above.)
for case in 'TERM 143' 'INT 130'; do
  read -r signal want <<< "$case"
  rm -f "$dir/orch/signalled" "$dir/orch/stub-started" "$dir/orch/stub-release"
  env MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin-signal:$dir/bin-local:$PATH" BOUNDED_RESERVATION=capped-test \
    LOCAL_HOLD=1 RM_SIGNAL="$signal" python3 -c "$launch" bash "$dir/scripts/host-audits.sh" --local "$lwt" > "$dir/out" 2> "$dir/err" &
  pid=$!
  for _ in $(seq 200); do [[ -e $dir/orch/stub-started ]] && break; sleep 0.05; done
  kill -"$signal" "$pid"; touch "$dir/orch/stub-release"
  rc=0; wait "$pid" || rc=$?
  signalled=$(cat "$dir/orch/signalled")
  check "--local leaves no TMPDIR when $signal during Vitest is followed by a second $signal to its group from rm" \
    "$rc $([[ $signalled == "$dir/.ep-tmp/host-audits-local-"* ]] && echo signalled) $([[ -e $signalled ]] && echo kept || echo removed)" \
    "$want signalled removed"
done

usage='usage: host-audits.sh <worktree> <manifest> <manifest-sha256> <evidence-dir> | --receipt <commit> <base> <receipt-dir> | --local <worktree>'
for args in '--local' "--local $lwt extra"; do
  read -r -a largs <<< "$args"; local_audits
  check "--local refuses the arguments '${args/$dir/DIR}'" "$rc $(cat "$dir/out")$(cat "$dir/err") $(ran)" "2 $usage none"
done
largs=(--local "$lwt")
rc=0; env -u BOUNDED_RESERVATION MAIN="$main" EP_ORCH="$dir/orch" PATH="$dir/bin-local:$PATH" \
  bash "$dir/scripts/host-audits.sh" --local "$lwt" > "$dir/out" 2>&1 || rc=$?
check '--local outside capped.sh is refused' "$rc $(cat "$dir/out") $(ran)" \
  "3 host-audits: --local runs through capped.sh: $dir/orch/capped.sh scripts/orchestration/host-audits.sh --local <worktree> none"
git init -q "$dir/other"
for path in "$dir/other" "$lwt/tests" "$dir/absent"; do
  largs=(--local "$path"); local_audits
  check "--local refuses ${path/$dir/DIR}, not a worktree of the repository" "$rc $(cat "$dir/out") $(ran)" \
    "4 host-audits: not a worktree of $main: $path none"
done
largs=(--local "$lwt")
rm "$lwt/scripts/orchestration/host-audits.json"; local_audits
check '--local refuses a worktree without a list' "$rc $(cat "$dir/out") $(ran)" \
  "5 host-audits: no host-audit list at $lwt/scripts/orchestration/host-audits.json none"
printf '{"kind": "host-audits-v1", "sources": [], "tests": []}\n' > "$lwt/scripts/orchestration/host-audits.json"; local_audits
check '--local refuses a malformed list' "$rc $(cat "$dir/out") $(ran)" \
  "6 host-audits: malformed host-audit list $lwt/scripts/orchestration/host-audits.json: Invalid host-audit list none"
git -C "$lwt" checkout -q -- scripts/orchestration/host-audits.json
exit $fails
