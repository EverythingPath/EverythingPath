#!/usr/bin/env bash
# Exercise the application lanes, isolated code generation and browser wrapper.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
. "$here/paths.sh"
. "$here/lanes.sh"
run_tmp workflow-test
trap 'kill $(jobs -p) 2> /dev/null || true; rm -rf "$run_tmp"' EXIT
LANES=2
tests=(
  e2e-branch.test.sh
  light-lane.test.py
  adopt-engine.test.py
  lanes.test.sh
  lane-lock.test.sh
  codegen.test.sh
  ci-routing.test.py
  catalog-compatibility.test.py
  verify-local.test.py
)
run_lanes "$LANES" "$here" "$run_tmp" "${tests[@]}"
