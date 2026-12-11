# shellcheck shell=bash
# Sourced by cur-prep.test.sh and land-queue.test.sh after paths.sh: a
# throwaway main checkout with a curation batch in it, and a pnpm stub, for
# prep tests with dummy commands. Defines functions, and sources prep-lib.sh
# for its file lists.

# prep_fixture <dir>: <dir>/main on feature/pf1-character-builder (the guard,
# one tooling file, one other test, the shared data files and one
# shared-store file, scripts/affected-tests.ts, the conditions admission
# report and the generated launch artifacts, prep-lib.sh's prep_regen_files;
# no scripts/catalog/legal/ and no directory under tests/fixtures/ but
# pinned/), and the batch worktree <dir>/ep-cur-901 on cur/901 with batch
# #901 uncommitted: its report (with the count marker), one test file, three
# new shared-store files and a row in reviewed-curation.json. The feature head
# then gains one of the three shared-store files, byte for byte, so the rebase
# leaves two to count.
# Also writes <dir>/bin/pnpm (logs to <dir>/pnpm.log, and each call's
# arguments one per line after a '--- pnpm' line to PNPM_ARGV, <dir>/pnpm.argv; PNPM_FAIL_TEST=1 fails
# `pnpm test` with multiline diagnostics; `pnpm -s test:affected` prints
# PNPM_AFFECTED and exits PNPM_AFFECTED_STATUS (default 0);
# PNPM_FAIL_INVENTORY=1 fails `pnpm -s catalog:launch-inventory`, and
# PNPM_FAIL_INVENTORY=<dir> fails it only in that directory; with
# PNPM_GENERATE set to an input path, `pnpm -s catalog:launch-legal-authority
# --write` stands in for the regeneration chain: it writes each path in
# PNPM_GENERATED (space-separated) as "<path> of <the input's lines>", so a
# generated artifact follows from that input;
# PNPM_FAIL_ON=<script> fails `pnpm -s <script>`; `pnpm -s exec vitest list
# --filesOnly <path>...` stands in for Vitest's listing: it prints each path
# but those matching the extended regular expression PNPM_VITEST_SKIP (the
# files Vitest would not collect), and exits PNPM_VITEST_FAIL instead when
# that is set; `pnpm --version` prints
# PNPM_VERSION (default 10.0.0-stub); `pnpm -s catalog:conditions` prints the committed
# docs/catalog-import/conditions-admission.json, plus a line when
# PNPM_CONDITIONS_DRIFT is set; `pnpm -s catalog:merge` fails unless
# PNPM_MERGE is a command, which it then runs in its place; PNPM_HOOK is a command a pnpm call
# whose arguments include the word PNPM_HOOK_ON runs first; with PNPM_REAL_TSX
# set to tsx's loader module, `pnpm -s exec tsx <tool> check ...` runs the real
# wave check under `node --import` it, not the tsx CLI, whose IPC socket under
# TMPDIR outgrows a socket path's 108 bytes under a long TMPDIR, is truncated
# and collides with EADDRINUSE), <dir>/bin/git
# (runs GIT_HOOK once before the plan's `git diff --name-status`) and
# <dir>/orch/briefs/cur-901-msg.txt, and exports MAIN, EP_ORCH, PATH and a git
# identity.
. "$here/prep-lib.sh"

prep_fixture() {
  local d=$1 m=$1/main f
  mkdir -p "$d/bin" "$d/orch/briefs" "$d/orch/logs" "$m"
  cat > "$d/bin/pnpm" << 'STUB'
#!/usr/bin/env bash
echo "$*" >> "$PNPM_LOG"
printf '%s\n' '--- pnpm' "$@" >> "${PNPM_ARGV:-/dev/null}"
[[ -n ${PNPM_HOOK_ON:-} && " $* " == *" $PNPM_HOOK_ON "* ]] && bash -c "$PNPM_HOOK"
case $1 in
  --version) echo "${PNPM_VERSION:-10.0.0-stub}" ;;
  test)
    shift
    if [[ -n ${PNPM_FAIL_TEST:-} ]]; then
      echo 'Error: Cannot find module ./missing-helper (startup)' >&2
      printf ' FAIL  tests/catalog/traits-901.test.ts > Poverty-Stricken\nAssertionError: expected 2 to be 1\n- Expected\n+ Received\n\n- 1\n+ 2\n\n ❯ tests/catalog/traits-901.test.ts:12:5\n'
      echo " Test Files  1 failed | $(( $# - 1 )) passed ($#)"; exit 1
    fi
    echo " Test Files  $# passed ($#)" ;;
  -s) [[ -n ${PNPM_FAIL_ON:-} && $2 == "$PNPM_FAIL_ON" ]] && exit 1
      [[ -n ${PNPM_REAL_TSX:-} && $2 == exec && ${5:-} == check ]] && exec node --import "$PNPM_REAL_TSX" "${@:4}"
      if [[ $2 == exec && ${3:-} == vitest && ${4:-} == list ]]; then
        [[ -n ${PNPM_VITEST_FAIL:-} ]] && exit "$PNPM_VITEST_FAIL"
        for f in "${@:6}"; do [[ -n ${PNPM_VITEST_SKIP:-} && $f =~ $PNPM_VITEST_SKIP ]] || echo "$f"; done
        exit 0
      fi
      [[ $2 == check:artifacts && ${PNPM_FAIL_ARTIFACT:-} == 1 ]] && exit 1
      [[ $2 == test:affected ]] && { [[ -n ${PNPM_AFFECTED:-} ]] && printf '%s\n' "$PNPM_AFFECTED"; exit "${PNPM_AFFECTED_STATUS:-0}"; }
      [[ $2 == catalog:launch-inventory && -n ${PNPM_FAIL_INVENTORY:-} && ( $PNPM_FAIL_INVENTORY == 1 || $PNPM_FAIL_INVENTORY == "$PWD" ) ]] && exit 1
      if [[ $2 == catalog:launch-legal-authority && -n ${PNPM_GENERATE:-} ]]; then
        for f in ${PNPM_GENERATED:-}; do mkdir -p "$(dirname "$f")"; echo "$f of $(paste -sd ' ' "$PNPM_GENERATE")" > "$f"; done
      fi
      [[ $2 == catalog:conditions ]] && { cat docs/catalog-import/conditions-admission.json; [[ -n ${PNPM_CONDITIONS_DRIFT:-} ]] && echo drift; exit 0; }
      [[ $2 == catalog:merge ]] && { [[ -n ${PNPM_MERGE:-} ]] && { bash -c "$PNPM_MERGE"; exit; }; exit 1; } ;;
esac
exit 0
STUB
  chmod +x "$d/bin/pnpm"
  cat > "$d/bin/git" << STUB
#!/usr/bin/env bash
[[ -n \${GIT_HOOK:-} && " \$* " == *" --name-status "* ]] && { h=\$GIT_HOOK; unset GIT_HOOK; bash -c "\$h"; }
exec $(command -v git) "\$@"
STUB
  chmod +x "$d/bin/git"
  export PNPM_LOG=$d/pnpm.log PNPM_ARGV=$d/pnpm.argv MAIN=$m EP_ORCH=$d/orch PATH=$d/bin:$PATH CI=true VITEST_MAX_WORKERS=1
  export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.test GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.test
  git -C "$m" init -q -b feature/pf1-character-builder
  for f in package.json pnpm-lock.yaml scripts/catalog/import.ts scripts/affected-tests.ts \
    docs/catalog-import/conditions-admission.json \
    scripts/catalog/reviewed-curation.json src/lib/catalog/data/section15-registry.json \
    tests/catalog/curation.test.ts tests/catalog/pinned-sources.test.ts \
    tests/fixtures/pinned/pf1/packs/existing.yaml "${prep_regen_files[@]}"; do
    mkdir -p "$m/$(dirname "$f")"; echo "$f v1" > "$m/$f"
  done
  cp "$here/../check-artifacts.mjs" "$here/../artifact-budgets.json" "$m/scripts/"
  git -C "$m" add -A && git -C "$m" commit -qm base
  git -C "$m" worktree add -q "$d/ep-cur-901" -b cur/901 feature/pf1-character-builder
  prep_batch_changes "$d/ep-cur-901"
  printf 'Curate dummy traits, batch 1 (#901)\n\nA dummy batch.\n' > "$d/orch/briefs/cur-901-msg.txt"
  mkdir -p "$m/tests/fixtures/pinned/pf1/packs"
  echo linked > "$m/tests/fixtures/pinned/pf1/packs/linked.yaml"
  git -C "$m" add -A && git -C "$m" commit -qm "another batch lands linked.yaml"
}

# prep_batch_changes <worktree>: batch #901's files, uncommitted.
prep_batch_changes() {
  local w=$1 f
  mkdir -p "$w/docs/catalog-import" "$w/tests/fixtures/pinned/pf1-content/src/pf-traits" "$w/tests/fixtures/pinned/pf1/packs"
  printf '# Traits #901\n\n## Preservation and gates\n\n<!-- prep:shared-store-count -->\nThe curator counted 3 new files.\n<!-- /prep:shared-store-count -->\n\nThe end.\n' > "$w/docs/catalog-import/traits-901.md"
  echo tests/catalog/traits-901.test.ts > "$w/tests/catalog/traits-901.test.ts"
  echo a > "$w/tests/fixtures/pinned/pf1-content/src/pf-traits/a.yaml"
  echo b > "$w/tests/fixtures/pinned/pf1-content/src/pf-traits/b.yaml"
  echo linked > "$w/tests/fixtures/pinned/pf1/packs/linked.yaml"
  echo "#901 records" >> "$w/scripts/catalog/reviewed-curation.json"
}

# prep_tests_run: the test files of the last `pnpm test` call, one per line.
prep_tests_run() { { grep '^test ' "$PNPM_LOG" || true; } | tail -n 1 | cut -d' ' -f2- | tr ' ' '\n'; }

# prep_argv <argument>...: the arguments, one per line, of the last pnpm call
# (PNPM_ARGV) whose arguments start with these.
prep_argv() {
  awk -v want="$(printf '%s\n' "$@")" '
    function done_call() { if (n && substr(call, 1, length(want) + 1) == want "\n") last = call }
    $0 == "--- pnpm" { done_call(); call = ""; n = 0; next }
    { call = call $0 "\n"; n++ }
    END { done_call(); printf "%s", last }' "$PNPM_ARGV"
}
