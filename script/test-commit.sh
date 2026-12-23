#!/bin/bash
# test-commit <whole-suite command…> — the commit gate's test step, run inside script/index-run.sh's copy.
# a commit whose every staged path sits under _clio/pocket/ runs no suite, on any branch: the whole suite stays at the piece's end (bun run test:piece).
# a commit of only memory runs only the tests that read memory, on any branch (script/lib/memory-only.sh); ci keeps the whole suite.
# every branch runs only the tests importing its staged code, whatever sits beside it. a commit with no code the import graph can
# judge (only paths off the no-test list, config, deletes, renames; code no test imports; a failed read; a detached HEAD) runs
# none and says so: the whole suite stays at the piece's end and on ci. the one whole run left is a branch kind taken off related_kinds.
# one row a run in test-commit.log, tab-separated: start, 1-min load, branch, mode, staged paths, commit it sits on, seconds, exit,
# source, then from 2026-11-10 the staged paths by kind (code=N,config=N,asset=N,other=N) and the mode the rules before that day ran.
set -u
# shellcheck source=script/lib/memory-only.sh
. "$(dirname "$0")/lib/memory-only.sh"
branch=${INDEX_RUN_BRANCH:-}
state=${X_STATE:-$HOME/.local/state/x}
mkdir -p "$state"
start=$(date +%FT%T%z)
load=$(uptime | sed -E 's/.*load averages?: *([0-9.]+).*/\1/')
# --turbo <turbo command…>: the hook's door (FRM-740). a replay runs no test, so this run writes its row, mode replayed, and a read of
# the log never misses a commit; a miss runs this script again inside turbo, and that run writes the row
turbo=
[ "${1:-}" != --turbo ] || {
    turbo=1
    shift
}
# where a cut run owes its commit to the piece's end: a file named by the staged tree, since the sha does not exist yet. git's
# post-commit hook moves it into the commit ledger under the new sha (script/commit-ledger-record.ts, FRM-780)
owed_mark() {
    local tree
    tree=$(git write-tree 2>/dev/null) && [ -n "$tree" ] || return 0
    mkdir -p "$state/owed-trees"
    printf '%s' "$state/owed-trees/$tree"
}
log_row() {
    # a test that runs this script is a fixture, no commit; the same two marks as index-run.sh's row
    [ -z "${X_TEST:-}" ] || return 0
    [ "${NODE_ENV:-}" != test ] || [ -n "${X_STATE:-}" ] || return 0
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$start" "$load" "${branch:-detached}" "$mode" "$staged" "$(git rev-parse --short HEAD)" "$SECONDS" "$code" "${INDEX_RUN_SOURCE:-other}" "code=$n_code,config=$n_config,asset=$n_asset,other=$n_other" "$was" >>"$state/test-commit.log"
}

# was: the mode the rules before 2026-11-10 ran, logged so a replay can price the change
was=whole mode=none
code_paths=()
staged=0
n_code=0 n_config=0 n_asset=0 n_other=0
path_kind() {
    case $1 in
    # what every test leans on: the import graph cannot name them
    package.json | bun.lock | bunfig.toml | tsconfig*.json | lefthook.yaml | script/lib/test-temp-dir.ts) kind_of=config ;;
    *.ts | *.tsx | *.js | *.mjs) kind_of=code ;;
    # the no-test list: no test reads these kinds by path (a grep, 2026-11-09); the pocket runs none on its own too
    *.svg | *.png | *.jpg | *.jpeg | *.gif | *.webp | *.avif | *.ico | *.mp4 | *.mov | _clio/pocket/*) kind_of=asset ;;
    *) kind_of=other ;;
    esac
}
changes=$(git -c core.quotePath=false diff --cached --name-status -M) || read_failed=1
pocket_only=
memory_only=
# a memory path beside code: the import graph never reaches the tests that read memory as text
any_memory=
if [ -n "$changes" ]; then
    pocket_only=1
    memory_only=1
    # a rename names both ends: each must sit under the pocket
    while IFS=$'\t' read -r _ first second; do
        staged=$((staged + 1))
        path_kind "${second:-$first}"
        case $kind_of in
        code) n_code=$((n_code + 1)) ;;
        config) n_config=$((n_config + 1)) ;;
        asset) n_asset=$((n_asset + 1)) ;;
        *) n_other=$((n_other + 1)) ;;
        esac
        case $first in _clio/pocket/*) ;; *) pocket_only= ;; esac
        case $second in '' | _clio/pocket/*) ;; *) pocket_only= ;; esac
        is_memory_path "$first" || memory_only=
        [ -z "$second" ] || is_memory_path "$second" || memory_only=
        # the pocket is memory to the piece's run, yet no test reads it as text
        for end in "$first" "$second"; do
            case $end in '' | _clio/pocket/*) ;; *) ! is_memory_path "$end" || any_memory=1 ;; esac
        done
    done <<<"$changes"
fi
if [ -n "$turbo" ]; then
    # the cap ends the inner run red, or turbo would store the cut run as this index's green: the mark it leaves passes the commit here.
    # an older mark of the same tree goes first, so a real red never passes on it
    owed=$(owed_mark)
    [ -z "$owed" ] || rm -f "$owed"
    replay=$(mktemp "${TMPDIR:-/tmp}/test-commit-turbo.XXXX")
    "$@" 2>&1 | tee "$replay"
    code=${PIPESTATUS[0]}
    if [ "$code" -eq 0 ] && grep -q 'cache hit' "$replay"; then
        mode=replayed was=replayed
        log_row
    fi
    rm -f "$replay"
    [ "$code" -eq 0 ] || [ -z "$owed" ] || [ ! -e "$owed" ] || code=0
    exit "$code"
fi
case $branch in
'') kind=detached ;;
main) kind=main ;;
codie/*) kind=codie ;;
clio-wing-*) kind=clio-wing ;;
worktree-*) kind=worktree ;;
*) kind=other ;;
esac
# the kill rule's lever: a kind taken off this list runs the whole suite at commit, the one whole run left (docs/test-drive/gate-speed.md)
related_kinds=' main codie clio-wing worktree other '
if [ -z "${read_failed:-}" ] && [ "$kind" != detached ]; then
    case $related_kinds in
    *" $kind "*) mode=related was=related ;;
    *) mode=whole ;;
    esac
fi
# a path the import graph cannot judge never clears the code beside it: the code's related tests still run, and a commit
# with no code left to judge runs none
if [ "$mode" = related ]; then
    unjudged=
    while IFS=$'\t' read -r status path; do
        [ -n "$status" ] || continue
        case $status in
        D* | R*)
            unjudged=1
            continue
            ;;
        esac
        path_kind "$path"
        case $kind_of in
        code) code_paths+=("$path") ;;
        asset) ;;
        *) unjudged=1 ;;
        esac
    done <<<"$changes"
    [ -z "$unjudged" ] || was=whole
    [ ${#code_paths[@]} -gt 0 ] || mode=none
    [ -n "$unjudged" ] || [ "$mode" = related ] || was=none
fi
if [ -n "$pocket_only" ]; then
    mode=none was=none
elif [ -n "$memory_only" ]; then
    mode=memory was=memory
fi

# the cap, over the whole step: a commit waits this long for its tests at most (FRM-780). past it the step stops, says what it cut, and
# the commit is owed: the piece's end runs those suites whole. a test already red reds the commit, cap or not
cap=${TEST_COMMIT_CAP:-10}
# what the tests printed, read for the red ones, and each file's start, end and skip (script/lib/test-bun-preload.ts): a run of one
# file has no worker, so stopped it never says what it was on
printed=$(mktemp "${TMPDIR:-/tmp}/test-commit-printed.XXXX")
running=$(mktemp "${TMPDIR:-/tmp}/test-commit-running.XXXX")
# a file cut after most of the cap in its own run, on a mac that is not busy, goes on this list, `<file> <time>`; cut twice in a week it is
# left out without starting until the week is over, so no commit burns its 10 s on it again. a commit that edits the file still starts it
slow_list=$state/slow-test-files.tsv
slow=$(mktemp "${TMPDIR:-/tmp}/test-commit-slow.XXXX")
[ ! -r "$slow_list" ] || awk -F'\t' -v since="$(($(date +%s) - 604800))" '$2 > since && ++cuts[$1] == 2 { print $1 }' "$slow_list" |
    grep -vxF -f <(printf '%s\n' "${code_paths[@]:-}" | grep .) >"$slow"
capped() {
    local left=$((cap - SECONDS)) got=0
    [ "$left" -gt 0 ] || return 124
    # into a file, never a pipe: a child a cut test leaves behind would hold the pipe open past the cap
    TEST_COMMIT_SLOW=$slow TEST_COMMIT_RUNNING=$running timeout -k 1 "$left" "$@" >"$printed.now" 2>&1 || got=$?
    tee -a "$printed" <"$printed.now"
    return "$got"
}
# the red tests by name: a failed one, or a file red outside its tests (an import, a syntax error)
reds() {
    awk '{ gsub(/\033\[[0-9;]*m/, "") }
        /^[^ ].*\.(test|spec)\.[cm]?[jt]sx?:$/ { file = substr($0, 1, length($0) - 1) }
        /^\(fail\) / { sub(/^\(fail\) /, ""); sub(/ \[[0-9.]+ms\]$/, ""); print file " > " $0 }
        /^# Unhandled error between tests$/ { print file }' "$printed"
}
# the files that started and never ended, and for how many seconds
cut_files() {
    awk -F'\t' -v now="$(date +%s)" '$1 == "start" { at[$2] = $3 } $1 == "end" { delete at[$2] }
        END { for (file in at) print file "\t" now - at[file] }' "$running"
}
skipped() { awk -F'\t' '$1 == "skip" { print $2 }' "$running"; }
joined() { awk '{ printf "%s%s", sep, $0; sep = ", " }'; }
owe() {
    local mark
    mark=$(owed_mark)
    [ -z "$mark" ] || printf '%s\n' "$1" >"$mark"
    # the load at the start: at 20, one run put 8 files here and 4 of them fit the cap at load 6
    [ "${load%%.*}" -ge 12 ] || cut_files | awk -F'\t' -v now="$(date +%s)" -v most="$((cap * 7 / 10))" '$2 >= most { print $1 "\t" now }' >>"$slow_list"
    echo "test-commit: $1; the commit is owed to the piece's end (bun run test:piece)"
}
over_cap() { case $1 in 124 | 137) ;; *) return 1 ;; esac; }

code=0
if [ "$mode" = related ]; then
    # the import graph of what this copy changes: the staged paths
    capped "$@" --changed || code=$?
    # 4: no test imports the code (script/test-bun.ts). one may still spawn it by path: the piece's end and ci read it
    if [ "$code" -eq 4 ]; then
        mode=none was=whole
        code=0
    fi
fi
[ "$mode" != none ] || [ "$was" != whole ] || echo "test-commit: no related tests, the piece's end and ci run the suite"
case $mode in
whole)
    capped "$@" || code=$?
    # index-run logs user + sys for a run marked whole; a run nested under a test is a fixture, and it would mark a related run
    [ -n "${X_TEST:-}" ] || [ -z "${INDEX_RUN_WHOLE_MARK:-}" ] || : >"$INDEX_RUN_WHOLE_MARK"
    ;;
memory) capped "$@" "${MEMORY_TESTS[@]}" || code=$? ;;
esac
# the row's mode column stays as the replays read it: the memory run rides beside the related or the none
if [ -n "$any_memory" ] && [ "$code" -eq 0 ] && { [ "$mode" = related ] || [ "$mode" = none ]; }; then
    capped "$@" "${MEMORY_TESTS[@]}" || code=$?
fi
log_row
red=$(reds | joined)
[ "$code" -eq 0 ] || [ -z "$red" ] || echo "test-commit: red: $red"
if over_cap "$code" && [ -z "$red" ]; then
    owe "the tests passed the ${cap} s cap; cut: $(cut_files | cut -f1 | joined)"
elif [ "$code" -eq 0 ] && [ -n "$(skipped)" ]; then
    owe "left out, slower than the ${cap} s cap: $(skipped | joined)"
    code=124
fi
rm -f "$printed" "$printed.now" "$running" "$slow"
exit "$code"
