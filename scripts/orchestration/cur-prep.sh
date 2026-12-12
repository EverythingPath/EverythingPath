#!/usr/bin/env bash
# usage: cur-prep.sh [--full] [--remote-suite] [--branch <branch> --worktree <path>] <issue> <commit-message-file>
# Commits the curation batch in ep-cur-<n> beside the main checkout, rebases it
# onto the feature head (frozen at the start), resolves conflicts in the
# shared data files and the append-only table with `pnpm catalog:merge`
# (prep-lib.sh, prep_merge_re), and conflicts in the generated launch
# artifacts it may regenerate (prep_regen_conflicts) by regenerating the
# whole bundle (prep_regen_files) on the base side and
# amending the commit (prep_regenerate). A conflict in any other path stops
# it at that stop before catalog:merge or anything else runs, the worktree as
# Git left it; a wave change regeneration would drop, or a failed generator,
# stops it with the worktree left for inspection. It then writes the post-rebase
# shared-store count (prep_write_count), refuses file names Git quotes outside
# the pinned store (prep_unsupported_names), then checks the result: the artifact check,
# `catalog:launch-inventory --check` and `--verify --check`, the scripted match's
# `catalog:attribution-227-matches --check` (a fresh generation, which must equal
# the committed file: it authorizes admission), a byte compare of `catalog:conditions`
# with docs/catalog-import/conditions-admission.json, the format check and
# the light test plan (prep-lib.sh, prep_plan; the checks in order are its
# prep_checks): the test files Vitest collects that the whole reviewed diff
# adds or changes, the tests it reaches through imports (test:affected), and
# the guard. Shared
# tooling, schema or validator changes, or anything uncertain, make it full:
# the whole of tests/catalog plus the plan's tests, as --full always does; in
# a bounded unit a light prep that turns full first grows its memory
# reservation to the full prep's (admission.sh escalate).
# The whole Vitest output goes to $EP_ORCH/logs/cur-<n>-prep-<stamp>-vitest.log,
# after a header naming the issue, commit, tree, base, config and argv, and
# closed by "# result=ok" when the run passed; the console gets its summary
# and the log's path.
# On success it writes the prep receipt $EP_ORCH/logs/cur-<n>-prep.receipt
# (commit, tree, base, lockfile, scripts, test environment, toolchain, tests
# mode, check configuration, the Vitest log with its sha256, and
# regenerated=, the conflicted generated artifacts and the generator chain
# that regenerated them, or -). Its identity (prep_identity: HEAD, its tree,
# the feature head, the base, the worktree's state, branch and path) is frozen
# before the first check and compared at four checkpoints (check_identity):
# after the artifact check; after the install; after the inventory, --verify,
# scripted-match and conditions checks; and, after the format check, the plan,
# the key (prep_key, prep_key_extra) and, for a local prep, the Vitest run,
# just before the receipt is written. A difference found at a checkpoint exits
# 5 and writes no receipt.
# land-queue.sh reuses the receipt while prep_reusable (prep-lib.sh) accepts
# it; a prep that starts removes it, and the remote-suite receipt too.
# --remote-suite, for a landing under remote checks (the remote full suite on
# the exact tree): every step above but the test run (its plan still asks
# Vitest which files it collects). It still plans and
# records the plan (full with --full or when the diff says so), never
# escalates its reservation (admission.sh class prep-remote), and writes only
# its own receipt, $EP_ORCH/logs/cur-<n>-prep.remote.receipt (tests=remote,
# testLog=- and testLogSha256=-), never cur-<n>-prep.receipt. Only a landing
# under remote checks reads it (prep_reusable ... remote), and such a landing
# reads nothing else; any other landing reads only the local receipt.
# PREP_LOG names this run's log in the receipt (default: the bounded.sh
# unit's log when BOUNDED_ID is set). Never uses /tmp.
# Queue scratch may use --staged-parent <sha> --receipt-directory <absolute-dir>:
# require one clean issue commit on that parent, skip committing/rebasing,
# keep the integration head frozen separately, and isolate this prep's receipt.
set -euo pipefail
full=; remote=; br=; wt=; staged_parent=; receipt_directory=
while [[ ${1:-} == --* ]]; do
  case $1 in
    --full) full=1; shift ;;
    --remote-suite) remote=1; shift ;;
    --branch) br=${2:?branch}; shift 2 ;;
    --worktree) wt=${2:?worktree}; shift 2 ;;
    --staged-parent) staged_parent=${2:?parent}; shift 2 ;;
    --receipt-directory) receipt_directory=${2:?receipt directory}; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 64 ;;
  esac
done
n=${1:?issue}; msg=$(realpath "${2:?message file}")
[[ $n =~ ^[0-9]+$ && $# == 2 ]] || { echo "expected issue number and message file" >&2; exit 64; }
here=$(cd "$(dirname "$0")" && pwd)
. "$here/paths.sh"
. "$here/prep-lib.sh"
. "$here/worktree-lib.sh"
[[ -z $br && -z $wt || -n $br && -n $wt ]] || { echo "supply both --branch and --worktree" >&2; exit 64; }
br=${br:-cur/$n}; wt=$(realpath -m "${wt:-$repos/ep-cur-$n}")
worktree_target "$br" "$wt" feature/pf1-character-builder || exit 1
cd "$wt"
if [[ -n $staged_parent || -n $receipt_directory ]]; then
  [[ $staged_parent =~ ^[a-f0-9]{40}$ && $receipt_directory == /* && $(git rev-parse HEAD^) == "$staged_parent" && -z $(git status --porcelain) ]] \
    || { echo "staged prep requires one clean commit on its explicit parent and a separate receipt directory" >&2; exit 1; }
  mkdir -p "$receipt_directory"
  export PREP_RECEIPT_DIRECTORY=$receipt_directory
fi
# A prep that starts removes both receipts, local and remote-suite: whatever
# it was, the candidate it vouched for is being prepared again.
rm -f "$(prep_receipt_path "$n")" "$(prep_receipt_path "$n" remote)"
run_tmp=
trap '[[ -n $run_tmp ]] && rm -rf "$run_tmp"' EXIT
run_tmp "cur-prep-$n"
if has_env_files .; then
  echo "env file present; refusing" >&2
  exit 1
fi
if [[ -n $(git status --porcelain) ]]; then
  git add -A
  git commit -qF "$msg"
fi
integration_base=$(git rev-parse feature/pf1-character-builder)
base=${staged_parent:-$integration_base}
git merge-base --is-ancestor "$integration_base" "$base" || { echo "item parent is not on the frozen integration base" >&2; exit 5; }
wave=$(git rev-parse HEAD)
wave_base=$(git merge-base "$base" "$wave")
regenerate=
rebasing() { [[ -d $(git rev-parse --git-path rebase-merge) || -d $(git rev-parse --git-path rebase-apply) ]]; }
if [[ -z $staged_parent ]] && ! git rebase -q "$base" 2>/dev/null; then
  # Each stop: the conflicts are classified first; a conflict in any path
  # but the data files and table (prep_merge_re) and the generated launch
  # artifacts (prep_regen_conflicts_re) stops prep, before anything runs or
  # is written, with the worktree as Git left it. Otherwise catalog:merge
  # resolves the data files, and a conflict in a generated launch artifact
  # prep regenerates (prep_regen_conflicts, every one of prep_regen_files) is
  # set aside (either side; prep_regenerate replaces it with the base side
  # once the rebase is done).
  stops=0
  while rebasing; do
    (( ++stops <= 20 )) || { echo "the rebase stopped 20 times; the rebase state is left for inspection" >&2; exit 2; }
    conflicted=$(git diff --name-only --diff-filter=U)
    other=$(printf '%s\n' "$conflicted" | grep -vE "$prep_merge_re" | grep -vE "$prep_regen_conflicts_re" | grep . || true)
    if [[ -n $other ]]; then
      echo "non-data conflicts, resolve by hand: $other" >&2
      exit 2
    fi
    pnpm -s catalog:merge
    data=$(printf '%s\n' "$conflicted" | grep -E "$prep_merge_re" || true)
    generated=$(printf '%s\n' "$conflicted" | grep -E "$prep_regen_conflicts_re" || true)
    if [[ -n $data ]]; then
      # shellcheck disable=SC2086 # one path per line, none contain spaces
      git add $data
    fi
    if [[ -n $generated ]]; then
      # shellcheck disable=SC2086 # one path per line, none contain spaces
      git checkout --ours -- $generated || { echo "cannot set aside the conflicted generated launch artifacts $(paste -sd ' ' <<< "$generated"); $prep_regen_never" >&2; exit 2; }
      # shellcheck disable=SC2086 # one path per line, none contain spaces
      git add $generated
      regenerate+="${regenerate:+ }$(paste -sd ' ' <<< "$generated")"
    fi
    GIT_EDITOR=true git rebase --continue > /dev/null 2>&1 || rebasing || { echo "git rebase --continue failed" >&2; exit 2; }
  done
fi
git merge-base --is-ancestor "$base" HEAD || { echo "$br is not on the integration base after rebase" >&2; exit 2; }
if [[ -n $regenerate ]]; then
  regenerate=$(tr ' ' '\n' <<< "$regenerate" | LC_ALL=C sort -u | paste -sd ' ')
  echo "prep: generated launch artifacts in conflict: $regenerate"
  prep_regenerate "$wave_base" "$wave" "$base" "$run_tmp" || exit
fi
prep_write_count "$n" "$base"
# Count metadata is the last expected write. Freeze before the first check.
[[ -z $(git status --porcelain) && $(git symbolic-ref --short -q HEAD) == "$br" && $(git rev-parse feature/pf1-character-builder) == "$integration_base" ]] \
  || { echo "candidate is not clean on $br and the frozen integration base; no receipt" >&2; exit 5; }
identity=$(prep_identity "$base")
# File names Git quotes outside the pinned store (prep_unsupported_names) are
# not supported: the frozen commit, the first field of identity, is scanned
# and refused before the first check, exit 6 (no other refusal uses it), no
# receipt. A later commit is the checkpoints' (check_identity).
unsupported=$(prep_unsupported_names "${identity%% *}")
if [[ -n $unsupported ]]; then
  echo "prep: the curation prep does not support file names Git quotes (a non-ASCII character, a tab, a newline, a double quote or a backslash) outside tests/fixtures/pinned/; rename: $(head -n 5 <<< "$unsupported" | paste -sd ' ')" >&2
  exit 6
fi
check_identity() {
  [[ $(prep_identity "$base") == "$identity" ]] && return 0
  echo "HEAD, its tree, the feature head or the worktree changed while the checks ran; no receipt" >&2
  exit 5
}
# write_receipt <local|remote> <test log|->: the receipt of that mode for
# $key, taken after the format check and the plan, before the tests, with the
# Vitest log's sha256 (- for a remote-suite prep).
write_receipt() {
  local log=${PREP_LOG:-} sum=- regenerated=-
  [[ -z $regenerate ]] || regenerated="$regenerate by $prep_regen_chain"
  [[ -z $log && -n ${BOUNDED_ID:-} ]] && log=$orch/logs/bounded-$BOUNDED_ID.log
  [[ $2 == - ]] || sum=$(sha256sum < "$2" | cut -c1-64)
  prep_write_receipt "$n" "$1" "$key" "identity=$identity" "log=${log:--}" "testLog=$2" "testLogSha256=$sum" "sharedStoreCount=$(prep_shared_count "$base")" "regenerated=$regenerated"
}
pnpm -s check:artifacts --base "$base"
check_identity
# The head may have changed dependencies (9c35c231 moved typecheck to
# @typescript/native), so reinstall after every rebase.
pnpm install --offline > /dev/null 2>&1 || { echo "pnpm install --offline failed" >&2; exit 4; }
check_identity
# Generated expectations a batch can leave stale, before the tests: the launch
# inventory, the scripted match against a fresh generation, and the conditions
# admission report byte for byte.
pnpm -s catalog:launch-inventory --check
pnpm -s catalog:launch-inventory --verify --check
pnpm -s catalog:attribution-227-matches --check
pnpm -s catalog:conditions > "$run_tmp/conditions-admission.json"
cmp -s docs/catalog-import/conditions-admission.json "$run_tmp/conditions-admission.json" \
  || { echo "pnpm -s catalog:conditions differs from docs/catalog-import/conditions-admission.json; regenerate and commit it" >&2; exit 1; }
check_identity
git log --oneline -1
# No empty-directory check: cur-land's full suite runs in a clean checkout of the commit, which catches worktree-only files (#337).
pnpm -s catalog:format --check
plan=$(prep_plan "$base" "$full")
mapfile -t tests < <(sed -n 's/^test //p' <<< "$plan")
if [[ -n $remote ]]; then
  # No tests here, so no escalation either: the remote full suite runs them on
  # the exact tree, and the receipt says tests=remote.
  echo "prep: remote suite, $(sed -n 's/^mode //p' <<< "$plan") plan recorded; the tests run on the exact tree remotely"
  printf '%s\n' "$plan"
  key=$(prep_key "$base" "$plan" remote && prep_key_extra remote)
  check_identity
  write_receipt remote -
  exit
fi
if [[ $(sed -n 's/^mode //p' <<< "$plan") == full ]]; then
  echo "prep: full ($(sed -n 's/^reason //p' <<< "$plan" | paste -sd ';' | sed 's/;/; /g'))"
  tests=(tests/catalog "${tests[@]}")
  # In a bounded unit, a light prep's memory reservation grows to the full
  # prep's before the tests, and its run is recorded as full (#759).
  if [[ -n ${BOUNDED_RESERVATION:-} ]]; then
    gate_wait memory bash "${BOUNDED_ADMISSION_LIB:-$here/admission.sh}" escalate "$BOUNDED_RESERVATION" || exit
  fi
else
  echo "prep: light, ${#tests[@]} test files"
fi
printf '%s\n' "$plan"
key=$(prep_key "$base" "$plan" && prep_key_extra local)
# The whole Vitest output, unfiltered, goes to its own log beside the receipt
# first; the console gets the summary lines. The log opens with what it tests
# (prep_log_header and the argv) and, for a passing run only, closes with
# "# result=ok": the receipt's hash of it is then the local run's evidence.
# A unique name, so a later prep (another commit, or a failed run) never
# overwrites the log an earlier receipt is bound to.
test_log=$(mktemp --suffix=-vitest.log "$(dirname "$(prep_receipt_path "$n")")/cur-$n-prep-$(date +%Y%m%d-%H%M%S)-XXXXXX")
{ prep_log_header "$n" "$(git rev-parse HEAD)" "$(git rev-parse 'HEAD^{tree}')" "$(git rev-parse "$base")" "$(sed -n 's/^config=//p' <<< "$key")"
  echo "# argv=pnpm test ${tests[*]}"; } > "$test_log"
set +e
pnpm test "${tests[@]}" >> "$test_log" 2>&1
status=$?
set -e
grep -E 'Test Files|Tests  |FAIL' "$test_log" | sed 's/\x1b\[[0-9;]*m//g' || true
echo "full test output: $test_log"
(( status == 0 )) || { echo "tests failed ($status); see $test_log" >&2; exit "$status"; }
echo '# result=ok' >> "$test_log"
check_identity
write_receipt local "$test_log"
