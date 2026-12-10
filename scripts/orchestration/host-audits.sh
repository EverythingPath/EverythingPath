#!/usr/bin/env bash
# usage: host-audits.sh <worktree> <manifest> <manifest-sha256> <evidence-dir>
#        host-audits.sh --receipt <commit> <base> <receipt-dir>
# The gate host's half of remote heavy checks in replace mode (gate-modes, "Remote heavy checks";
# owner 2026-11-02): the tests in the candidate's host-audits.json skip in CI for want of the
# sources only this host has, so they run here, exactly those tests, for the commit at
# <worktree>'s HEAD. Like triage-failures.sh's full suite: a fresh detached ep-gate-* checkout
# beside the main checkout (committed files plus `pnpm install --offline`, removed on exit),
# under $EP_ORCH/heavy.lock, with `pnpm test` and the JSON reporter. Like the rest of a replace
# gate it runs without the light lane's read lock, which only triage-failures.sh takes.
# The selection (remote_checks.py selection) is the listed files and one pattern anchored on the
# listed full names, so a listed file's other tests are filtered out. remote_checks.py audit then
# requires every listed test passed, nothing else ran, the list is the one the manifest binds and
# Vitest exited 0. <evidence-dir> (existing, absolute) gets host-audits-list.json (the
# candidate's list), host-audits-report.json and host-audits.json, the verdict. Exits 0 only
# when that verdict passed.
# --receipt (speed-host-audits-parallel; owner 2026-11-07, item 3): the same selection and run for
# <commit> (a full SHA in the main checkout, root's pushed gate/<label> commit) while CI runs, before
# any manifest exists. <receipt-dir> is $EP_ORCH/host-audits-receipts/<id>, created here and refused
# when it exists; it gets the list, the report and receipt.json (remote_checks.py receipt: the
# commit, its tree, <base>, the list and report sha256, the lockfile, toolchain, sources, verdict and
# run times), then every file and the directory are made read-only. The toolchain and sources are
# captured before the checkout, install and test run (remote_checks.py receipt-inputs) and compared
# after it: a change in between refuses the receipt, and a source holding a symlink (links are not
# followed) is refused before anything runs. A replace gate given the receipt
# verifies it (remote_checks.py verify-receipt) instead of running the audits. It prints
# `host-audits receipt: <path> <sha256>` and exits 0 only when the verdict passed.
# --local (pbl-host-audits-rule), for an author or reviewer: the same selection with `pnpm test` in <worktree> as it
# stands (uncommitted files included), with no checkout, install, receipt, verdict file or heavy.lock: heavy.lock queues
# the gate's suite and audits, and capped.sh's memory reservation already admits this run beside them, so the mode refuses
# to run without one (BOUNDED_RESERVATION). The list is copied once, and the selection and verdict come from the copy.
# The script's own writes (the copy, Vitest's JSON report) go to a TMPDIR under <repo parent>/.ep-tmp, which does not
# exist after the script ends for any reason it can react to: it finishes, it fails, or INT or TERM reaches it or its
# process group at any moment (KILL is outside this). Vitest runs in <worktree> as any test run there does, with its results cache off
# (--no-cache) and its output on stderr; what Vite's config loader does under node_modules/.vite-temp is left alone.
# The report is judged as the gate judges it (remote_checks.py: require_listed_passed for each listed test, then
# host_audit_report). Stdout gets one line per listed test that did not pass, `host-audits local:
# <failed|skipped|pending|todo|missing>: <file> > <full name>`; when all passed, a line for the gate's other refusal, if
# any (an unlisted test ran, a file set or a report not all green); `host-audits local: Vitest exited <n>` for a
# non-zero exit; then `host-audits local: <passed> of <listed> passed`. Exits 0 when
# only the last line was printed; 1 otherwise or when it could not run; 2 for a missing or extra argument (the usage
# line, on stderr); 3 outside capped.sh; 4 for a path that is not the top of a worktree of this repository; 5 for a
# worktree without scripts/orchestration/host-audits.json; 6 for a list remote_checks.py refuses.
set -uo pipefail
usage='usage: host-audits.sh <worktree> <manifest> <manifest-sha256> <evidence-dir> | --receipt <commit> <base> <receipt-dir> | --local <worktree>'
here=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
if [[ ${1:-} == --local ]]; then
  (( $# == 2 )) || { echo "$usage" >&2; exit 2; }
  . "$here/paths.sh"
  [[ -n ${BOUNDED_RESERVATION:-} ]] \
    || { echo "host-audits: --local runs through capped.sh: $orch/capped.sh scripts/orchestration/host-audits.sh --local <worktree>"; exit 3; }
  wt=$(CDPATH= cd -- "$2" 2>/dev/null && pwd -P) && common=$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) \
    && [[ $(git -C "$wt" rev-parse --show-toplevel 2>/dev/null) == "$wt" && $(CDPATH= cd -- "$common" && pwd -P) == "$(CDPATH= cd -- "$main" && pwd -P)/.git" ]] \
    || { echo "host-audits: not a worktree of $main: $2"; exit 4; }
  list=$wt/scripts/orchestration/host-audits.json
  [[ -f $list ]] || { echo "host-audits: no host-audit list at $list"; exit 5; }
  # The TMPDIR: short for tsx's socket path (as below), named by the worktree's hash and this shell's PID. Its path is
  # fixed before anything creates it, so the cleanup knows what to remove whatever happens to mkdir.
  tmp=$repos/.ep-tmp/host-audits-local-$(printf '%s' "$wt" | sha256sum | cut -c1-8)-$$
  # Every way out (the end, a failure, INT, TERM) runs the one cleanup, local_cleanup, which may run twice. It ignores INT
  # and TERM before it removes the TMPDIR, so neither stops it or the rm it starts.
  local_cleanup() { trap '' INT TERM; rm -rf -- "$tmp"; }
  trap local_cleanup EXIT; trap 'local_cleanup; exit 130' INT; trap 'local_cleanup; exit 143' TERM
  # A directory of this name can only be the leftover of a dead process with this PID: it is removed first.
  rm -rf -- "$tmp"
  mkdir -p -- "$repos/.ep-tmp" && mkdir -m 700 -- "$tmp" || { echo "host-audits: could not create $tmp"; exit 1; }
  export TMPDIR=$tmp
  # The list is read once: the selection and the verdict both come from this copy, so an edit during the run changes neither.
  cp -- "$list" "$tmp/host-audits-list.json" || { echo "host-audits: could not read $list"; exit 1; }
  python3 -B "$here/remote_checks.py" selection "$tmp/host-audits-list.json" > "$tmp/selection" \
    || { echo "host-audits: malformed host-audit list $list: $(sed 's/^remote refused: //' "$tmp/selection")"; exit 6; }
  mapfile -d '' -t selection < "$tmp/selection"
  # Vitest runs in the worktree as any test run there does, with no results cache (node_modules/.vite/vitest/*/results.json);
  # the script creates, deletes and re-times nothing there (Vite's node_modules/.vite-temp is Vite's).
  (cd "$wt" && pnpm test "${selection[@]:1}" "${selection[0]}" --no-cache --reporter=default --reporter=json --outputFile.json="$tmp/host-audits-report.json") >&2
  status=$?
  python3 -B - "$here" "$tmp/host-audits-list.json" "$tmp/host-audits-report.json" "$wt" "$status" <<'PY'
import sys
from collections import Counter
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import remote_checks as gate

PREFIX = 'host-audits local: '


def listed_failures(listed, tests):
    """The gate's classification of each listed test (require_listed_passed, one test at a time): its message
    `<prefix>: <status or missing>: <file> > <name>` for each one that did not pass."""
    failures = []
    for key in sorted(listed):
        try:
            gate.require_listed_passed(tests, frozenset([key]), PREFIX[:-2])
        except RuntimeError as exc:
            failures.append(str(exc))
    return failures


def judge(listed, report, root):
    """What did not pass, as lines, and how many listed tests passed: each listed test as the gate classifies it, then,
    when all of them passed, the gate's own judgement of the run (host_audit_report: no unlisted test ran, the listed
    file set, an all-green report)."""
    problems, tests = [], Counter()
    try:
        tests = gate.assertions(gate.read_json(report), root, 'Host audit')
    except Exception as exc:
        problems.append(PREFIX + str(exc))
    failures = listed_failures(listed, tests)
    if not failures and not problems:
        try:
            gate.host_audit_report(listed, report, root)
        except Exception as exc:
            problems.append(PREFIX + str(exc))
    return failures + problems, len(listed) - len(failures)


listed = gate.audit_list(Path(sys.argv[2]).read_bytes())
lines, passed = judge(listed, sys.argv[3], sys.argv[4])
status = int(sys.argv[5])
if status:
    lines.append(PREFIX + 'Vitest exited %d' % status)
print('\n'.join(lines + [PREFIX + '%d of %d passed' % (passed, len(listed))]))
sys.exit(0 if not lines else 1)
PY
  exit
fi
receipt=
if [[ ${1:-} == --receipt ]]; then
  receipt=1; commit=${2:?$usage}; base=${3:?$usage}; evidence=${4:?$usage}
  . "$here/paths.sh"
  full='^[0-9a-f]{40}$'
  [[ $commit =~ $full && $base =~ $full ]] || { echo "host-audits: commit and base must be full SHAs"; exit 1; }
  [[ $(git -C "$main" rev-parse --verify -q "$commit^{commit}") == "$commit" ]] || { echo "host-audits: no commit $commit in $main"; exit 1; }
  [[ $(git -C "$main" rev-parse --verify -q "$base^{commit}") == "$base" ]] || { echo "host-audits: no base $base in $main"; exit 1; }
  [[ $evidence == "$orch/host-audits-receipts/"* && $(basename "$evidence") =~ ^[a-z0-9][a-z0-9-]*$ \
    && $(dirname "$evidence") == "$orch/host-audits-receipts" ]] \
    || { echo "host-audits: the receipt directory must be $orch/host-audits-receipts/<id> ([a-z0-9-]): $evidence"; exit 1; }
  mkdir -p "$orch/host-audits-receipts" && mkdir "$evidence" 2>/dev/null \
    || { echo "host-audits: the receipt directory exists or cannot be created (create-only): $evidence"; exit 1; }
  repo=$main sha=$commit name=receipt-$(basename "$evidence")
  started=$(date +%s)
else
  wt=$(cd "${1:?$usage}" && pwd) || exit 1
  manifest=${2:?$usage}; manifest_sha=${3:?$usage}; evidence=${4:?$usage}
  . "$here/paths.sh"
  [[ $evidence == /* && -d $evidence ]] || { echo "host-audits: evidence directory must exist and be absolute: $evidence"; exit 1; }
  sha=$(git -C "$wt" rev-parse --verify -q 'HEAD^{commit}') || { echo "host-audits: no commit at $wt"; exit 1; }
  repo=$wt name=$(basename "$wt")
fi
stamp=$(date +%Y%m%d-%H%M%S)
gate= tmp=
cleanup() {
  trap - EXIT INT TERM
  [[ -n $tmp ]] && rm -rf "$tmp"
  if [[ -n $gate && -e $gate ]]; then
    git -C "$repo" worktree remove --force "$gate" >/dev/null 2>&1 || rm -rf "$gate"
    git -C "$repo" worktree prune
    [[ -e $gate ]] && echo "!!!! clean checkout $gate could not be removed; remove it by hand" >&2
  fi
}
trap cleanup EXIT; trap 'exit 130' INT; trap 'exit 143' TERM
# Named by a hash of the worktree or receipt name, as e2e-branch.sh does for the
# branch: tsx listens on $TMPDIR/tsx-<uid>/<pid>.pipe, a Unix socket path holds
# at most 107 bytes, and a long name would overrun it. The checkout keeps the name.
run_tmp "host-audits-$(printf '%s' "$name" | sha256sum | cut -c1-8)" || exit 1
tmp=$run_tmp
if [[ -n $receipt ]]; then  # The run's inputs, before anything runs; the receipt refuses the run if they differ after it.
  python3 -B "$here/remote_checks.py" receipt-inputs "$evidence" "$main" "$commit" "$tmp/receipt-inputs.json" \
    || { echo "host-audits: could not capture the run's inputs"; exit 1; }
fi
gate=$(mktemp -d "$repos/ep-gate-audits-$name-$stamp-XXXXXX") || { echo "host-audits: could not reserve a clean checkout directory"; exit 1; }
record_scratch_worktree "$gate" || exit 1
git -C "$repo" worktree add -q --detach "$gate" "$sha" || { echo "host-audits: could not create clean checkout $gate"; exit 1; }
list=$evidence/host-audits-list.json  # The candidate's list, kept beyond the checkout for collection.
cp "$gate/scripts/orchestration/host-audits.json" "$list" || { echo "host-audits: the candidate has no host-audit list"; exit 1; }
mapfile -d '' -t selection < <(python3 -B "$here/remote_checks.py" selection "$list")
(( ${#selection[@]} > 1 )) || { echo "host-audits: no selection from $list"; exit 1; }
(cd "$gate" && pnpm install --offline) > "$tmp/install.log" 2>&1 \
  || { cat "$tmp/install.log"; echo "host-audits: pnpm install --offline failed in $gate"; exit 1; }
echo "host-audits: clean checkout $gate at $sha, ${#selection[@]} arguments"

exec 9>>"$orch/heavy.lock"
flock -n 9 || { echo "host-audits: waiting for heavy.lock"; gate_wait heavy.lock flock 9; }
report=$evidence/host-audits-report.json
(cd "$gate" && pnpm test "${selection[@]:1}" "${selection[0]}" --reporter=default --reporter=json --outputFile.json="$report") 9>&-
status=$?
if [[ -z $receipt ]]; then
  python3 -B "$here/remote_checks.py" audit "$manifest" "$manifest_sha" "$list" "$report" "$gate" "$status" "$evidence" 9>&-
  exit
fi
python3 -B "$here/remote_checks.py" receipt "$evidence" "$main" "$commit" "$base" "$gate" "$status" "$started" "$tmp/receipt-inputs.json" 9>&-
passed=$?
[[ -f $evidence/receipt.json ]] || { echo "host-audits: no receipt written in $evidence"; exit 1; }
chmod a-w "$evidence"/* && chmod a-w "$evidence" || { echo "host-audits: could not make $evidence read-only"; exit 1; }
echo "host-audits receipt: $evidence/receipt.json $(sha256sum < "$evidence/receipt.json" | cut -d' ' -f1)"
exit $passed
