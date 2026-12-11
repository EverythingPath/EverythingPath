#!/usr/bin/env bash
# usage: cur-prep-probes.test.sh — checks that cur-prep.test.sh fails on a
# command that fails outside an assertion, wherever it stands: each probe, a
# failing command followed by a successful one inside a helper function,
# inside a subshell and inside full_case's setup, goes into a copy of
# cur-prep.test.sh at its "# --- probes ---" line, followed by finish, and the
# copy must exit non-zero naming the failing command. The copy runs in a
# scratch copy of scripts/orchestration beside the two files its fixture copies,
# with MAIN set to this checkout.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(mktemp -d "${TMPDIR:?}/cur-prep-probes-XXXXXX") || exit 1
trap 'rm -rf "$root"' EXIT
fail=0; n=0
# The copy's paths.sh finds no main checkout from scratch: give it this one's.
main=$(cd "$here" && pwd -P)/../..; main=$(cd "$main" && pwd)
probes=(
  'a helper function|probe_helper() { false; true; }; probe_helper'
  'a subshell|( false; true )'
  "full_case's setup|full_case probe 'false; true'"
)
for p in "${probes[@]}"; do
  name=${p%%|*}; code=${p#*|}
  dir=$root/probe$(( ++n ))
  mkdir -p "$dir/scripts"
  cp -r "$here" "$dir/scripts/orchestration"
  cp "$here/../check-artifacts.mjs" "$here/../artifact-budgets.json" "$dir/scripts/"
  awk -v code="$code" '{ print } $0 == "# --- probes ---" { print code; print "finish" }' "$here/cur-prep.test.sh" \
    > "$dir/scripts/orchestration/cur-prep.test.sh"
  status=0
  (export TMPDIR=$dir MAIN=$main; bash "$dir/scripts/orchestration/cur-prep.test.sh") > "$dir/out" 2>&1 || status=$?
  if (( status != 0 )) && grep -q '^FAIL  a command failed outside an assertion (exit 1) at line [0-9]*: false$' "$dir/out"; then
    echo "ok    a failing command followed by a successful one in $name makes the copy exit $status"
  else
    echo "FAIL  a failing command followed by a successful one in $name: exit $status"; sed 's/^/      /' "$dir/out"; fail=1
  fi
done
exit $fail
