# shellcheck shell=bash
# Sourced by cur-prep.sh and land-queue.sh after paths.sh. The curation prep's
# test plan, its shared-store count and its receipt (#759).
#
# prep_plan <base> [full]: in a curation worktree, the checks for HEAD against
# <base> (the feature head it was rebased onto), one per line:
#   mode light|full
#   reason <why prep runs the whole of tests/catalog>   (full only)
#   test <path>                                          (sorted, unique)
# Each changed path of the whole <base>..HEAD diff is classified in one place
# (prep_classify, by prep_classes). Light prep runs every test file Vitest
# collects (prep_plan_collected) that the diff adds or changes,
# the tests the diff reaches through imports (`pnpm -s test:affected`,
# scripts/affected-tests.ts), plus the fixed guard. An edit to a shared data
# file, an added shared-store file and an added or edited report,
# docs/catalog-import/<family>-<n>.md, select no test of their own. A
# test:affected failure, or its exit 3 (a changed path it cannot trace),
# makes the plan full.
# Anything else in the diff (shared tooling, schema, validators, including the
# guard and any test file that exports helpers, a file with a test suffix
# Vitest does not collect, any other path under
# docs/catalog-import/, a path under tests/fixtures/ outside
# tests/fixtures/pinned/ or under scripts/catalog/legal/, an edited or
# removed shared-store file, a removed data file, report or test) makes it
# full, as does a missing guard: when in doubt, full.
#
# Receipts: cur-prep.sh writes $orch/logs/cur-<n>-prep.receipt (key=value)
# when prep passes, and removes it when a prep starts. The identity
# (prep_identity) is frozen before the first check and compared at
# cur-prep.sh's checkpoints (check_identity), the last just before the receipt
# is written; a difference found at one writes no receipt. The key is taken
# after the format check and the plan, before the tests. land-queue.sh reuses it
# when prep_reusable accepts it.
# A remote-suite prep (cur-prep.sh --remote-suite) runs every other check,
# records the plan and leaves the tests to the remote full suite on the exact
# tree. It writes its own file, cur-<n>-prep.remote.receipt (tests=remote),
# never cur-<n>-prep.receipt, which only a local prep writes (tests=local);
# every prep removes both when it starts. A landing under remote checks reads
# only the remote file (prep_reusable ... remote), any other only the local
# one, so the modes never meet in one decision; tests= is kept as a
# consistency check, so a receipt in the wrong file is refused. A local
# receipt also needs its passing Vitest log (prep_receipt_evidence); checks
# hashes the tests mode with the check list and is compared even for a full
# plan.

# The shared data files curation changes add rows to; catalog:merge merges
# them.
prep_data_files=(
  scripts/catalog/reviewed-curation.json
  src/lib/catalog/data/section15-registry.json
)
# The TypeScript table curation changes append rows to; catalog:merge merges
# its rows too (scripts/catalog/table-merge.ts), so it is resolvable.
prep_table_files=(
  scripts/catalog/reviewed-change-replacements.ts
)
# The conflicted paths a rebase may hand to catalog:merge, as an extended
# regular expression: the data files and the table.
prep_merge_re=$(printf '^%s$|' "${prep_data_files[@]}" "${prep_table_files[@]}" | sed 's/\./\\./g; s/|$//')
# Generated launch artifacts are never merged, by git or by hand.
# prep_regen_files: what the regeneration takes from the base side and
# rewrites: every scope document, since they share one records dictionary and
# so come from one side at a time, the overview, the verification projection,
# the #227 scripted match, the party scope and launch-document.test.ts's CLI
# pin.
prep_regen_files=(
  docs/catalog-import/campaign-mvp-inventory.md
  scripts/catalog/attribution/attribution-227-matches.json
  scripts/catalog/scopes/campaign-mvp-v1.json
  scripts/catalog/scopes/campaign-mvp-v1.advanced.json
  scripts/catalog/scopes/campaign-mvp-v1.authority.json
  scripts/catalog/scopes/campaign-mvp-v1.checkpoints.json
  scripts/catalog/scopes/campaign-mvp-v1.companions.json
  scripts/catalog/scopes/campaign-mvp-v1.core.json
  scripts/catalog/scopes/campaign-mvp-v1.records.json
  scripts/catalog/scopes/campaign-mvp-v1.verification.json
  scripts/catalog/scopes/campaign-party-v1.json
  tests/catalog/launch-document.test.ts
)
# prep_regen_conflicts: the conflicts prep resolves by regenerating, every one
# of prep_regen_files (gate-slim-a: a conflict in a scope document the
# regeneration rewrites stopped the CL8 prep on 2026-11-10). A rebase whose
# conflicts are only these and the data files is resolved by regenerating them
# (prep_regenerate), after prep-regen.ts check and prep_regen_reproduce refuse
# a wave whose own change to them the regeneration would drop. A conflict in
# any other path stops prep.
prep_regen_conflicts=("${prep_regen_files[@]}")
prep_regen_conflicts_re=$(printf '^%s$|' "${prep_regen_conflicts[@]}" | sed 's/\./\\./g; s/|$//')
# prep_regen_steps: the regeneration chain, in order: the one list of its
# steps, which prep_regenerate runs and curation.md and operations.md
# document. Each step but the pin is `pnpm -s <step>`: the launch legal
# authority (the authority's Section 15 Registry binding), the #227
# scripted match, the inventory (its summary feeds the pin), the party scope,
# the verification projection (it binds the scripted match, so it comes after
# it), then the pin (prep-regen.ts pin).
prep_regen_steps=(
  'catalog:launch-legal-authority --write'
  'catalog:attribution-227-matches --write'
  'catalog:launch-inventory --write'
  'catalog:party-scope --write'
  'catalog:launch-inventory --verify --write'
  'launch-document pin (prep-regen.ts pin)'
)
# The chain as the receipt and the prep log name it.
prep_regen_chain=$(printf '%s; ' "${prep_regen_steps[@]}"); prep_regen_chain=${prep_regen_chain%; }
# What every refusal of generated-artifact handling tells the operator.
prep_regen_never="generated launch artifacts are never hand-merged: repair the inputs or the generator and regenerate them from the merged inputs (the regeneration chain: $prep_regen_chain), or escalate"

# prep_regen_run <wave-base> <wave> <summary file> <where>: runs
# prep_regen_steps, in order, in the current directory; the inventory's summary
# goes to <summary file> for the pin. Names a failed step, then <where>, and
# returns non-zero.
prep_regen_run() {
  local wave_base=$1 wave=$2 summary=$3 where=$4 tool=$here/prep-regen.ts step
  for step in "${prep_regen_steps[@]}"; do
    case $step in
      'launch-document pin'*) pnpm -s exec tsx "$tool" pin "$summary" "$wave_base" "$wave" ;;
      'catalog:launch-inventory --write') pnpm -s catalog:launch-inventory --write > "$summary" ;;
      # shellcheck disable=SC2086 # a step is the script and its flags
      *) pnpm -s $step ;;
    esac || { echo "$step failed$where" >&2; return 1; }
  done
}

# prep_regen_reproduce <wave-base> <wave> <scratch dir>: refuses (2), naming
# the paths, a wave whose own change to any of prep_regen_files does not follow
# from its own inputs, which the regeneration on the new base would drop. It
# does to <wave> what prep_regenerate does to the rebased commit, in a scratch
# clone (<scratch dir>/wave, sharing this repository's objects): takes the
# <wave-base> side of every path in prep_regen_files and runs prep_regen_steps
# from the wave's own inputs, with the wave's own generators and its own
# dependencies. Every path the wave changed must come out as the wave
# committed it: a hand edit to a generated artifact, or authored content the
# chain does not write, comes out as <wave-base> had it. A path the wave left
# is never refused: nothing of the wave's is dropped there. The whole list is
# covered by construction, so a path added to prep_regen_files is too
# (cur-prep.test.sh hand-edits each path in turn). A step that fails on the
# wave returns 1. The clone is removed when it passes.
prep_regen_reproduce() {
  local wave_base=$1 wave=$2 summary=$3/wave-summary.json sim=$3/wave changed present differ
  changed=$(git diff --name-only "$wave_base" "$wave" -- "${prep_regen_files[@]}")
  [[ -n $changed ]] || return 0
  echo "prep: reproducing the batch's own change to the generated launch artifacts from its own inputs on ${wave:0:12}"
  present=$(git ls-tree -r --name-only "$wave_base" -- "${prep_regen_files[@]}")
  git clone -q --shared --no-checkout "$(git rev-parse --path-format=absolute --git-common-dir)" "$sim" \
    && git -C "$sim" checkout -q --detach "$wave" || { echo "cannot check out the batch's own commit ${wave:0:12} in $sim" >&2; return 1; }
  (
    cd "$sim" || exit 1
    # shellcheck disable=SC2046 # one path per line, none contain spaces
    rm -f -- $(printf '%s\n' "${prep_regen_files[@]}" | grep -vxF -f <(printf '%s\n' "$present"))
    # shellcheck disable=SC2086 # one path per line, none contain spaces
    [[ -z $present ]] || git checkout -q "$wave_base" -- $present || exit 1
    pnpm install --offline > /dev/null 2>&1 || { echo "pnpm install --offline failed in the batch's own commit" >&2; exit 1; }
    prep_regen_run "$wave_base" "$wave" "$summary" " on the batch's own commit" && git add -A
  ) || { echo "regenerating the batch's own commit ${wave:0:12} from its own inputs failed; $prep_regen_never" >&2; return 1; }
  # shellcheck disable=SC2086 # one path per line, none contain spaces
  differ=$(git -C "$sim" diff --cached --name-only "$wave" -- $changed)
  if [[ -n $differ ]]; then
    echo "the batch changed $(paste -sd ' ' <<< "$differ") in a way its own inputs do not produce (regenerating its commit ${wave:0:12} from them gives other content), which regeneration on the new base would drop; $prep_regen_never" >&2
    return 2
  fi
  rm -rf "$sim"
}

# prep_regenerate <wave-base> <wave> <base> <scratch dir>: after a rebase onto
# <base> whose conflicts in the generated launch artifacts were set aside,
# with <wave> the batch's commit before the rebase and <wave-base> the commit
# it was made on: refuses a wave whose own change to them regeneration would
# drop or would not reproduce (prep-regen.ts check, then
# prep_regen_reproduce), takes the base side of every generated artifact,
# runs prep_regen_steps on the merged inputs and amends HEAD with the result.
# On any failure it returns non-zero and leaves the worktree as it is for
# inspection.
prep_regenerate() {
  local wave_base=$1 wave=$2 base=$3 tmp=$4
  echo "prep: the rebase conflicted in generated launch artifacts; regenerating them on ${base:0:12}: $prep_regen_chain"
  pnpm install --offline > /dev/null 2>&1 || { echo "pnpm install --offline failed before regenerating" >&2; return 4; }
  pnpm -s exec tsx "$here/prep-regen.ts" check "$wave_base" "$wave" || { echo "the batch's change to the generated launch artifacts is not regenerable; $prep_regen_never" >&2; return 2; }
  prep_regen_reproduce "$wave_base" "$wave" "$tmp" || return
  git checkout "$base" -- "${prep_regen_files[@]}"
  prep_regen_run "$wave_base" "$wave" "$tmp/launch-summary.json" '; the worktree is left for inspection' || return 1
  git add -- "${prep_regen_files[@]}" && git commit -q --amend --no-edit || return 1
  echo "prep: regenerated the generated launch artifacts and amended HEAD"
}
# Every plan runs this guard, the shared-store loader's test. It is a shared
# validator, so a change to it gets a full prep.
prep_guards=(
  tests/catalog/pinned-sources.test.ts
)
# The environment settings that change how the tests run (CI sets the test
# timeout in vitest.config.ts; the rest choose Vitest's workers and pool, and
# the time zone): part of the receipt, compared in both modes.
prep_env_vars=(CI VITEST_MAX_WORKERS VITEST_MIN_WORKERS VITEST_POOL TZ)
# The checks cur-prep.sh runs, in its order: vitest list only when the diff
# holds a test-suffix path to ask about, test:affected only when HEAD has
# scripts/affected-tests.ts. Bump when they change; it is part of the receipt,
# with the tests mode (local: vitest runs the plan; remote: it doesn't).
prep_checks='v6 check:artifacts --base; catalog:launch-inventory --check; catalog:launch-inventory --verify --check; catalog:attribution-227-matches --check; catalog:conditions compare; catalog:format --check; vitest list --filesOnly; test:affected; tests local=vitest remote=none'
prep_count_start='<!-- prep:shared-store-count -->'
prep_count_end='<!-- /prep:shared-store-count -->'

# prep_receipt_path <issue> [remote]: the local prep's receipt, or with remote
# the remote-suite prep's, cur-<n>-prep.remote.receipt. Each mode writes and
# reads only its own file.
prep_receipt_path() { printf '%s\n' "${PREP_RECEIPT_DIRECTORY:-$orch/logs}/cur-$1-prep${2:+.$2}.receipt"; }

prep_data_re=$(printf '^%s$|' "${prep_data_files[@]}" | sed 's/\./\\./g; s/|$//')
# prep_classes: how prep_classify classes a changed path, as pairs of an
# extended regular expression and a class, in order: the first that matches
# decides, so a path's place decides before its name or suffix. The pinned
# store; a report, a Markdown file directly under docs/catalog-import/ named
# <family>-<n>.md (the lane's batch-name pattern); any other path under
# docs/catalog-import/ (campaign-mvp-inventory.md, curation.md, README.md),
# tests/fixtures/ or scripts/catalog/legal/, full whatever its name; a data
# file; a path with a test suffix (.test.ts, .test.tsx), a test only when
# Vitest collects it (prep_plan_collected); anything else, full.
prep_classes=(
  '^tests/fixtures/pinned/' store
  '^docs/catalog-import/[a-z]+(-[a-z]+)*-[0-9]+\.md$' report
  '^(docs/catalog-import|tests/fixtures|scripts/catalog/legal)/' full
  "$prep_data_re" data
  '\.test\.tsx?$' test
  '' full
)

# prep_unsupported_names <commit>: the paths of that commit's tracked tree outside
# tests/fixtures/pinned/ that Git quotes under its default quoting
# (core.quotePath), as Git prints them: a name with a non-ASCII character, a
# tab, a newline, a double quote or a backslash. The curation prep does not
# support such names (cur-prep.sh refuses them). The pinned store mirrors
# upstream names, so a quoted name there is supported.
prep_unsupported_names() {
  git -c core.quotePath=true ls-tree -r --name-only "$1" | awk '/^"/ && !/^"tests\/fixtures\/pinned\//'
}

# prep_classify <status> <path>: what one changed path means for the plan, by
# its class (prep_classes) and status: "data", "store", "report", "test
# <path>" or "full <reason>". A removed data file, report or test, an edited
# or removed shared-store file and a test other tests depend on are full.
prep_classify() {
  local status=$1 path=$2 i class
  for (( i = 0; i < ${#prep_classes[@]}; i += 2 )); do
    [[ $path =~ ${prep_classes[i]} ]] && { class=${prep_classes[i + 1]}; break; }
  done
  case $class/$status in
    store/A) echo store ;;
    store/*) echo "full shared-store file $path changed ($status)" ;;
    report/D | data/D) echo "full $path removed" ;;
    report/* | data/*) echo "$class" ;;
    test/D) echo "full test $path removed" ;;
    test/*) if prep_shared_test "$path"; then echo "full shared validator $path changed"; else echo "test $path"; fi ;;
    *) echo "full $path" ;;
  esac
}

# prep_shared_test <path>: a test file other tests depend on: a guard, or one
# that exports helpers.
prep_shared_test() {
  [[ " ${prep_guards[*]} " == *" $1 "* ]] && return 0
  # grep reads the whole blob: with -q it would close the pipe on the first
  # export, and under pipefail git's SIGPIPE (141) would hide a shared test.
  git show "HEAD:$1" 2> /dev/null | grep -E '^export ' > /dev/null
}

# prep_plan_guards: "test <guard>", or "full guard <guard> missing".
prep_plan_guards() {
  local g
  for g in "${prep_guards[@]}"; do
    if git cat-file -e "HEAD:$g" 2> /dev/null; then echo "test $g"; else echo "full guard $g missing"; fi
  done
}

# prep_plan_affected <base>: "test <path>" for each test the diff reaches
# through imports, nothing when HEAD has no scripts/affected-tests.ts, or
# "full test:affected exited <status>".
prep_plan_affected() {
  local out rc=0
  git cat-file -e HEAD:scripts/affected-tests.ts 2> /dev/null || return 0
  out=$(pnpm -s test:affected --base "$1" 2> /dev/null) || rc=$?
  if (( rc )); then echo "full test:affected exited $rc"; elif [[ -n $out ]]; then sed 's/^/test /' <<< "$out"; fi
}

# prep_plan_collected <lines>: the classified lines, each "test <path>" asked of
# the installed Vitest in one call, `pnpm -s exec vitest list --filesOnly
# <path>...`, which prints, without running them, the test files it collects
# among those paths, one per line. A path it does not print is "full <path>
# is not a test file Vitest collects"; a failing call is "full vitest list
# exited <status>", the paths kept as tests.
prep_plan_collected() {
  local tests listed rc=0 t
  tests=$(sed -n 's/^test //p' <<< "$1")
  if [[ -z $tests ]]; then printf '%s\n' "$1"; return; fi
  grep -v '^test ' <<< "$1" || true
  mapfile -t tests <<< "$tests"
  listed=$(pnpm -s exec vitest list --filesOnly "${tests[@]}" 2> /dev/null) || rc=$?
  if (( rc )); then echo "full vitest list exited $rc"; printf 'test %s\n' "${tests[@]}"; return; fi
  for t in "${tests[@]}"; do
    if grep -qxF -- "$t" <<< "$listed"; then echo "test $t"; else echo "full $t is not a test file Vitest collects"; fi
  done
}

prep_plan() {
  local base=$1 force=${2:-} status path lines
  # -z: each path as it is on disk, the pinned store's quoted names included
  # (outside the store cur-prep.sh refuses them: prep_unsupported_names).
  lines=$(
    while IFS= read -r -d '' status && IFS= read -r -d '' path; do
      prep_classify "$status" "$path"
    done < <(git diff -z --no-renames --name-status "$base" HEAD)
  )
  lines=$(prep_plan_collected "$lines")
  lines+=$'\n'$(prep_plan_affected "$base")$'\n'$(prep_plan_guards)
  prep_plan_print "$force" "$lines"
}

# prep_plan_print <force> <lines>: the plan from the classified lines.
prep_plan_print() {
  local reasons
  reasons=$(sed -n 's/^full //p' <<< "$2")
  if [[ -n $1 ]]; then printf 'mode full\nreason --full\n'
  elif [[ -n $reasons ]]; then
    echo "mode full"
    head -n 5 <<< "$reasons" | sed 's/^/reason /'
    (( $(wc -l <<< "$reasons") > 5 )) && echo "reason and $(( $(wc -l <<< "$reasons") - 5 )) more"
  else echo "mode light"
  fi
  # The plan is printed with or without test lines: a full plan with none runs
  # tests/catalog alone.
  { grep '^test ' <<< "$2" || true; } | LC_ALL=C sort -u
}

# prep_shared_count <base>: the shared-store files HEAD adds against <base>,
# grouped by source: "102 (pf1 2, pf1-content 100)", or "0".
prep_shared_count() {
  local groups total
  groups=$(git diff --no-renames --diff-filter=A --name-only "$1" HEAD -- tests/fixtures/pinned \
    | awk -F/ 'NF > 4 { n[$4]++ } END { for (s in n) print s, n[s] }' | LC_ALL=C sort)
  total=$(awk '{ t += $2 } END { print t + 0 }' <<< "$groups")
  if (( total )); then echo "$total ($(awk '{ printf "%s%s %s", sep, $1, $2; sep = ", " }' <<< "$groups"))"
  else echo 0
  fi
}

# prep_batch_report <issue> <base>: prints the batch's report, the one
# docs/catalog-import/<family>-<issue>.md the batch adds or changes; of several,
# the one that carries a count marker; nothing when there is none. It fails,
# naming them, when several such reports carry a marker.
prep_batch_report() {
  local n=$1 base=$2 report marked= f
  report=$(git diff --name-only --diff-filter=AM "$base" HEAD -- docs/catalog-import | grep -E "^docs/catalog-import/[a-z]+(-[a-z]+)*-$n\.md$" || true)
  if [[ $report != *$'\n'* ]]; then printf '%s' "$report"; return 0; fi
  while IFS= read -r f; do
    ! grep -qxF -e "$prep_count_start" -e "$prep_count_end" "$f" || marked+="${marked:+$'\n'}$f"
  done <<< "$report"
  if [[ $marked == *$'\n'* ]]; then
    echo "prep: more than one batch report for #$n carries the count marker block: $(paste -sd ' ' <<< "$marked"); keep the marker in the batch's own report only" >&2
    return 1
  fi
  printf '%s' "$marked"
}

# prep_write_count <issue> <base>: writes the shared-store count into the
# batch report's marker block (prep_batch_report) and amends HEAD when the
# line changes. Only a report with exactly one start marker followed by
# exactly one end marker is edited; without a report, or with a missing,
# duplicate or reversed marker, it prints the count and a warning and changes
# nothing. It returns non-zero, which fails prep, when prep_batch_report
# fails or when writing the report or amending HEAD fails.
prep_write_count() {
  local n=$1 base=$2 count line report problem
  count=$(prep_shared_count "$base")
  echo "shared-store files added against ${base:0:12}: $count"
  report=$(prep_batch_report "$n" "$base") || return 1
  if [[ -z $report ]]; then
    echo "warning: no single batch report for #$n in the diff; write the count above into it by hand" >&2
    return 0
  fi
  if problem=$(prep_marker_problem "$report"); then
    echo "warning: $report: $problem; the count above isn't in the report, which is unchanged" >&2
    return 0
  fi
  line="New shared-store files (\`tests/fixtures/pinned/\`), counted by prep after the rebase onto \`${base:0:8}\`: **${count%% *}**${count#"${count%% *}"}."
  awk -v start="$prep_count_start" -v end="$prep_count_end" -v line="$line" '
    $0 == start { print; print line; skip = 1; next }
    $0 == end { skip = 0 }
    !skip { print }' "$report" > "$report.prep-tmp" && mv "$report.prep-tmp" "$report" || return 1
  if [[ -n $(git status --porcelain -- "$report") ]]; then
    git add -- "$report" && git commit -q --amend --no-edit || return 1
    echo "wrote the count into $report (amended HEAD)"
  else
    echo "the count in $report is current"
  fi
}

# prep_marker_problem <report>: prints what is wrong with the report's count
# markers and succeeds, or fails when there is exactly one ordered pair.
prep_marker_problem() {
  local starts ends
  starts=$(grep -nxF "$prep_count_start" "$1" | cut -d: -f1)
  ends=$(grep -nxF "$prep_count_end" "$1" | cut -d: -f1)
  if [[ -z $starts || -z $ends ]]; then echo "no $prep_count_start marker block"
  elif [[ $starts == *$'\n'* || $ends == *$'\n'* ]]; then echo "more than one count marker pair"
  elif (( starts > ends )); then echo "the count markers are reversed"
  else return 1
  fi
}

# prep_scripts_hash: the prep scripts this checkout of scripts/orchestration runs.
prep_scripts_hash() {
  { (cd "$here" && cat cur-prep.sh prep-lib.sh prep-regen.ts paths.sh worktree-lib.sh)
    git hash-object -- scripts/check-artifacts.mjs scripts/artifact-budgets.json
  } | sha256sum | cut -c1-64
}

# prep_env: the test-affecting environment, "CI=true VITEST_MAX_WORKERS=1 ...",
# with "-" for an unset variable.
prep_env() {
  local v out=()
  for v in "${prep_env_vars[@]}"; do out+=("$v=${!v:--}"); done
  echo "${out[*]}"
}

# prep_identity <base>: what the checks ran on: HEAD, its tree, the feature
# head, <base>, the worktree's state, its branch and its path.
prep_identity() {
  echo "$(git rev-parse HEAD) $(git rev-parse 'HEAD^{tree}') $(git rev-parse feature/pf1-character-builder) $1 $(git status --porcelain | sha256sum | cut -c1-16) $(git symbolic-ref --short -q HEAD) $(realpath "$(git rev-parse --show-toplevel)")"
}

# prep_toolchain: "node <version> pnpm <version>", "-" for one that doesn't run.
prep_toolchain() { echo "node $(node --version 2> /dev/null || echo -) pnpm $(pnpm --version 2> /dev/null || echo -)"; }

# prep_key <base> <plan> [local|remote]: the receipt's key for HEAD in this
# worktree; the tests mode (default local) is part of its config. Its fields
# are pinned by the pair queue's checked evidence (pair-stage.sh,
# pair-queue.mjs), so the toolchain and tests mode are prep_key_extra's.
prep_key() {
  local base=$1 plan=$2 tests=${3:-local}
  echo "branch=$(git symbolic-ref --short -q HEAD)"
  echo "worktree=$(realpath "$(git rev-parse --show-toplevel)")"
  echo "commit=$(git rev-parse HEAD)"
  echo "tree=$(git rev-parse 'HEAD^{tree}')"
  echo "base=$(git rev-parse "$base")"
  echo "integrationBase=$(git rev-parse feature/pf1-character-builder)"
  echo "lockfile=$(git rev-parse HEAD:pnpm-lock.yaml 2> /dev/null) $(git rev-parse HEAD:package.json 2> /dev/null)"
  echo "scripts=$(prep_scripts_hash)"
  echo "env=$(prep_env)"
  echo "mode=$(sed -n 's/^mode //p' <<< "$plan")"
  echo "config=$(printf '%s\ntests %s\n%s\n' "$prep_checks" "$tests" "$plan" | sha256sum | cut -c1-64)"
}

# prep_key_extra <local|remote>: the receipt's toolchain, tests mode and
# checks (the check list and tests mode, without the plan, so a full plan's
# receipt binds its tests mode too), which cur-prep.sh writes beside prep_key
# and prep_reusable compares with it.
prep_key_extra() {
  echo "toolchain=$(prep_toolchain)"
  echo "tests=$1"
  echo "checks=$(printf '%s\ntests %s\n' "$prep_checks" "$1" | sha256sum | cut -c1-64)"
}

# prep_write_receipt <issue> <local|remote> <key> [extra key=value lines]: the
# key was taken after the format check and the plan, before the tests; the
# mode picks the receipt file.
prep_write_receipt() {
  local file; file=$(prep_receipt_path "$1" "${2#local}")
  { echo "issue=$1"; echo result=ok; printf '%s\n' "$3"; printf '%s\n' "${@:4}"; echo "finishedAt=$(date -u +%FT%TZ)"; } > "$file.tmp" \
    && mv -f "$file.tmp" "$file" && echo "prep receipt: $file"
}

# prep_log_header <issue> <commit> <tree> <base> <config>: the lines a local
# prep writes at the top of its Vitest log, before the argv line; the test
# output follows, and "# result=ok" closes a passing run's log.
prep_log_header() {
  printf '%s\n' '# cur-prep test log' "# issue=$1" "# commit=$2" "# tree=$3" "# base=$4" "# config=$5"
}

# prep_log_bound <issue> <receipt> <log>: prints why the log isn't this
# receipt's passing run (its header, argv and closing lines) and fails, or
# succeeds.
prep_log_bound() {
  local n=$1 file=$2 log=$3 i=1 k want
  [[ $(sed -n 1p "$log") == '# cur-prep test log' ]] || { echo "the prep's test log $log was written for another prep: no cur-prep header"; return 1; }
  for k in issue commit tree base config; do
    i=$(( i + 1 ))
    if [[ $k == issue ]]; then want=$n; else want=$(prep_field "$file" "$k"); fi
    [[ $(sed -n "${i}p" "$log") == "# $k=$want" ]] || { echo "the prep's test log $log was written for another $k"; return 1; }
  done
  [[ $(sed -n 7p "$log") == '# argv=pnpm test '?* ]] || { echo "the prep's test log $log was written for another prep: no argv line"; return 1; }
  [[ $(tail -n 1 "$log") == '# result=ok' ]] || { echo "the prep's test log $log doesn't record a passing run"; return 1; }
}

# Extract only a complete, unambiguous receipt key; never evaluate its contents.
prep_receipt_key() {
  local file=$1 k line
  for k in branch worktree commit tree base integrationBase lockfile scripts env mode config; do
    [[ $(grep -c "^$k=" "$file") == 1 ]] || { echo "missing or duplicate receipt field: $k" >&2; return 1; }
    line=$(prep_field "$file" "$k")
    [[ -n $line ]] || return 1
    printf '%s=%s\n' "$k" "$line"
  done
}

# prep_receipt_tests <file>: the receipt's tests mode, local or remote, once
# its toolchain, tests, checks, testLog and testLogSha256 fields are each
# present exactly once. Kept apart from prep_receipt_key, whose fields the
# pair queue's checked evidence pins.
prep_receipt_tests() {
  local file=$1 k tests
  for k in toolchain tests checks testLog testLogSha256; do
    [[ $(grep -c "^$k=" "$file") == 1 && -n $(prep_field "$file" "$k") ]] || { echo "missing or duplicate receipt field: $k" >&2; return 1; }
  done
  tests=$(prep_field "$file" tests)
  [[ $tests == local || $tests == remote ]] || { echo "receipt field tests is neither local nor remote: $tests" >&2; return 1; }
  echo "$tests"
}

# prep_receipt_evidence <issue> <file> <tests>: prints why the receipt's test
# evidence doesn't match its tests mode and fails, or succeeds. For a local
# prep's receipt it checks here the log's name, place, file type and sha256,
# and prep_log_bound the log's own lines; a remote one names none (testLog=-
# and testLogSha256=-).
prep_receipt_evidence() {
  local n=$1 file=$2 tests=$3 log sum
  log=$(prep_field "$file" testLog); sum=$(prep_field "$file" testLogSha256)
  if [[ $tests == remote ]]; then
    [[ $log == - && $sum == - ]] || { echo "tests=remote names a test log; malformed prep receipt"; return 1; }
    return 0
  fi
  [[ $log != - && $sum =~ ^[0-9a-f]{64}$ ]] || { echo "tests=local without its test log evidence (testLog=$log)"; return 1; }
  [[ $(dirname "$log") == "$(dirname "$file")" && $(basename "$log") =~ ^cur-$n-prep-[0-9]{8}-[0-9]{6}-[A-Za-z0-9]{6}-vitest\.log$ ]] \
    || { echo "tests=local names a test log that isn't this prep's: $log"; return 1; }
  [[ -f $log && ! -L $log ]] || { echo "the prep's test log $log is missing"; return 1; }
  [[ $(sha256sum < "$log" | cut -c1-64) == "$sum" ]] || { echo "the prep's test log $log changed since the prep"; return 1; }
  prep_log_bound "$n" "$file" "$log"
}

# prep_receipt_usable <issue> <file> <local|remote>: succeeds when the
# receipt file of that mode can be used at all, or prints why not (none,
# malformed, another issue, a receipt of the other mode in this file, test
# evidence that doesn't match its mode) and fails.
prep_receipt_usable() {
  local n=$1 file=$2 mode=$3 tests
  if [[ ! -f $file || $(prep_field "$file" result) != ok ]]; then
    if [[ $mode == remote ]]; then echo "no remote-suite prep receipt"; else echo "no prep receipt"; fi
    return 1
  fi
  prep_receipt_key "$file" > /dev/null && tests=$(prep_receipt_tests "$file") || { echo "malformed prep receipt"; return 1; }
  [[ $(grep -c '^issue=' "$file") == 1 && $(prep_field "$file" issue) == "$n" && $(grep -c '^result=' "$file") == 1 ]] || { echo "wrong or malformed prep receipt issue/result"; return 1; }
  [[ $tests == "$mode" ]] || { echo "tests=$tests in the $mode prep receipt: a receipt in the wrong file"; return 1; }
  prep_receipt_evidence "$n" "$file" "$tests"
}

# prep_receipt_current <file> <worktree> <base> <tests>: prints the first
# field that changed since the prep and fails, or succeeds. The commit and
# base come first; config (the plan) is skipped for a full plan, which covers
# any plan, but checks (the tests mode) never is.
prep_receipt_current() {
  local file=$1 wt=$2 base=$3 tests=$4 key k want got
  key=$(cd "$wt" && echo "commit=$(git rev-parse HEAD)"; echo "base=$(git rev-parse "$base")")
  for k in commit base lockfile tree integrationBase branch worktree scripts env toolchain tests checks config; do
    [[ $k == lockfile ]] && { key=$(cd "$wt" && git merge-base --is-ancestor "$base" HEAD && prep_key "$base" "$(prep_plan "$base")" "$tests" && prep_key_extra "$tests") \
      || { echo "HEAD isn't on top of ${base:0:12}"; return 1; }; }
    [[ $k == config && $(prep_field "$file" mode) == full ]] && continue
    want=$(sed -n "s/^$k=//p" <<< "$key"); got=$(prep_field "$file" "$k")
    [[ $want == "$got" ]] || { echo "$k changed since the prep (${got:0:40} -> ${want:0:40})"; return 1; }
  done
}

# Compare an already checked key with a receipt, preserving its full context.
prep_receipt_matches() {
  local file=$1 key=$2 k want got
  prep_receipt_key "$file" > /dev/null || return 1
  while IFS='=' read -r k want; do
    got=$(prep_field "$file" "$k")
    [[ $want == "$got" ]] || { echo "$k changed since the prep (${got:0:40} -> ${want:0:40})"; return 1; }
  done <<< "$key"
}

# prep_field <file> <key>: the first value of <key>. sed quits on it rather
# than feeding head, which under pipefail fails a long run of matches with 141.
prep_field() { sed -n "/^$2=/{s///p;q;}" "$1"; }

# prep_reusable <issue> <worktree> <base> [remote]: prints why the receipt can
# or can't stand in for a new prep of the worktree's HEAD on <base>; 0 when it
# can, which prep_receipt_usable, a clean worktree and prep_receipt_current
# decide. Without remote it reads only the local prep's receipt; with remote
# (a landing under remote checks, whose remote full suite ran on the exact
# tree) only the remote-suite prep's.
prep_reusable() {
  local n=$1 wt=$2 base=$3 mode=${4:-local} file why
  [[ -z ${4:-} || $4 == remote ]] || { echo "unknown prep reuse mode '$4'"; return 1; }
  file=$(prep_receipt_path "$n" "${4:-}")
  why=$(prep_receipt_usable "$n" "$file" "$mode") || { echo "$why"; return 1; }
  [[ -z $(git -C "$wt" status --porcelain) ]] || { echo "the worktree has uncommitted changes"; return 1; }
  prep_receipt_current "$file" "$wt" "$base" "$mode" || return 1
  echo "receipt $file: $(prep_field "$file" mode) prep ($([[ $mode == remote ]] && echo 'remote suite' || echo local)) of $(prep_field "$file" commit | cut -c1-12) on $(prep_field "$file" base | cut -c1-12) at $(prep_field "$file" finishedAt)"
}
