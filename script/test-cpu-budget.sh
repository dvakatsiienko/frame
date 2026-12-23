#!/bin/bash
# test-cpu-budget [--log-only] <suite> go test <args…> — runs a go suite, and a whole run past its line in test-cpu-budget.tsv goes red.
# the line is this mac's: with CI set, or --log-only (x lane commit's go step, since a commit never reds on cost), it only logs.
# whole means go test with only the args below: a filter, a tag or a file runs through with no row, and so does a (cached) run.
# one row a whole run in test-cpu-budget.log, tab-separated: start, 1-min load, suite, user + sys, budget, exit, git path,
# code key (a hash of the index entries under the cwd and of the paths lib/<suite>-reads.txt names, so a gate copy and a tree
# holding the same bytes match, and a run cold for a read file reads as new code), clean or dirty,
# the leg test-vm-go.sh ran it on (mac, vm, vm-cut, vm-overlap, vm-down; - in ci), then warm or cold: cold when the vm was under 10 min old at the
# run's start, its boot chores and empty page cache in the number; - on a leg with no vm age (the mac's own), then a hash of the tools it ran with and one
# of the whole tree, - when any file of it was dirty, x-go alone. user + sys adds the vm's own cpu, which no rusage here sees.
# x-go asked again on clean bytes and tools it was green on in the last 24 h runs nothing and says when that was; with a file
# changed that only the tests of the whole repo read, those tests alone run.
# TEST_CPU_BUDGET_AGAIN=1 runs it all the same (through turbo beside --force), and CI never skips.
# the line is set on git-slim: a run on any other git only logs, since its cost is the git's, and the line it prints names the rebuild.
set -u
log_only=
# a commit door's run: the vm tests the index alone
index=
if [ "${1-}" = --log-only ]; then
    log_only=1
    index=--index
    shift
fi
if [ $# -lt 2 ]; then
    echo "usage: test-cpu-budget [--log-only] <suite> go test <args…>" >&2
    exit 2
fi
suite=$1
shift
[ -z "${CI:-}" ] || log_only=1

whole=
if [ "$1 ${2-}" = "go test" ]; then
    whole=1
    for arg in "${@:3}"; do
        case $arg in
        -count=1 | -v | -json | . | ./...) ;;
        *) whole= ;;
        esac
    done
fi
[ -n "$whole" ] || exec "$@"

here=$(cd "$(dirname "$0")" && pwd)
scratch=$(mktemp "${TMPDIR:-/tmp}/test-cpu-budget.XXXX")
report=$(mktemp "${TMPDIR:-/tmp}/test-vm-go-report.XXXX")
trap 'rm -f "$scratch" "$scratch.out" "$scratch.index" "$report"' EXIT

ms_of() {
    local minutes=${1%%m*} seconds=${1#*m}
    seconds=${seconds%s}
    seconds=${seconds/,/.}
    ms=$((10#$minutes * 60000 + 10#${seconds%.*} * 1000 + 10#${seconds#*.}))
}

# bash's own count of its waited-for children, no spawn; a $(times) would read a fresh subshell's zeros
children_ms() {
    local user sys
    times >"$scratch"
    {
        read -r _
        read -r user sys
    } <"$scratch"
    ms_of "$user"
    local user_ms=$ms
    ms_of "$sys"
    children=$((user_ms + ms))
}

state=${X_STATE:-$HOME/.local/state/x}
mkdir -p "$state"
log=$state/test-cpu-budget.log
git_path=$(command -v git)
budget=-
if [ -r "$here/test-cpu-budget.tsv" ]; then
    # a last row with no newline still counts
    while IFS=$'\t' read -r name line _ || [ -n "$name" ]; do
        [ "$name" = "$suite" ] && budget=$line
    done <"$here/test-cpu-budget.tsv"
fi

case $budget in
- | *[!0-9]* | '') ;;
*) red_past=$((budget * 1000)) ;;
esac
[ -n "${red_past:-}" ] || [ "$budget" = - ] || echo "test-cpu-budget: the $suite row reads '$budget', a whole number of cpu-s; no red on this run" >&2

reads=()
if [ -r "$here/lib/$suite-reads.txt" ]; then
    while IFS= read -r path || [ -n "$path" ]; do
        case $path in '' | '#'*) continue ;; esac
        reads+=(":(top)$path")
    done <"$here/lib/$suite-reads.txt"
fi
# the lockfile picks the node_modules a test runs, so it counts as read; the key leaves it to the tools hash
watched=(. ':(top)bun.lock' ${reads[@]+"${reads[@]}"})
# from the index alone, the one GIT_INDEX_FILE names when it is set
keys_of_index() {
    # bash 3.2 under set -u calls an empty array unbound
    key=$(git ls-files -s -- . ${reads[@]+"${reads[@]}"} 2>/dev/null | git hash-object --stdin 2>/dev/null | cut -c1-12)
    all=-
    [ "$suite" != x-go ] || all=$(git ls-files -s -- ':/' 2>/dev/null | git hash-object --stdin 2>/dev/null | cut -c1-12)
}
read_bytes() {
    keys_of_index
    tree=clean
    if ! git diff --quiet -- "${watched[@]}" 2>/dev/null || [ -n "$(git ls-files -o --exclude-standard -- "${watched[@]}" 2>/dev/null | head -1)" ]; then
        tree=dirty
    fi
    if ! git diff --quiet -- ':/' 2>/dev/null || [ -n "$(git ls-files -o --exclude-standard -- ':/' 2>/dev/null | head -1)" ]; then
        all=-
    fi
}

# the tests that read every tracked file, whose paths no reads list can name: gates_test.go holds this list to them
whole_repo_tests='TestNoKeyLivesInARepoFile|TestReplacedDoorsAreDead|TestMergeAutoReadsEveryCitedDocAsMemory'

# what a green rests on beside the key: the versions turbo keys on, the lockfile, go's flags, and the tools of the machine the suite
# will run on. any of them unread is no hash, and no hash never answers for a run
tools=- machine=
hash_tools() {
    local versions there
    versions=$("$here/turbo.sh" --keys 2>/dev/null | grep -E '^X_TURBO_(GIT|GO|BUN|CLAUDE)=.' | sort)
    [ "$(printf '%s\n' "$versions" | grep -c .)" -eq 4 ] || return
    there=$("$here/test-vm-go.sh" --tools 2>/dev/null) && [ -n "$there" ] || return
    machine=${there%%$'\n'*}
    tools=$(printf '%s\n' "$versions" "$there" "$(git ls-files -s -- ':(top)bun.lock')" "${GOFLAGS-}" "${GIT_CONFIG_GLOBAL-}" | git hash-object --stdin | cut -c1-12)
}

# the start of the last run on these bytes when it answers for this one: green, under a day old, on the same tools, and by hand
# within the line, or the red on cost would vanish. a red on other tools or another git voids an older green
green_before() {
    [ -z "${CI:-}${TEST_CPU_BUDGET_AGAIN:-}" ] && [ "$tree" = clean ] && [ "$tools" != - ] && [ -r "$log" ] || return
    local since
    since=$(date -v-24H +%FT%T 2>/dev/null || date -d '24 hours ago' +%FT%T)
    # the "" keeps awk from reading two hashes as numbers
    awk -F'\t' -v suite="$suite" -v key="$key" -v git="$git_path" -v tools="$tools" -v since="$since" -v line="${log_only:+-}${red_past:-}" '
        $3 != suite || $8 "" != key "" || $9 != "clean" { next }
        $6 != 0 { at = ""; next }
        $7 == git && $12 "" == tools "" { all = $13; at = substr($1, 1, 19) > since && (line !~ /^[0-9]+$/ || $4 * 1000 <= line) ? $1 : "" }
        END { if (at) print at "\t" all }' "$log"
}

[ "$suite" != x-go ] || hash_tools
read_bytes
IFS=$'\t' read -r green green_all <<<"$(green_before)"
if [ -n "$green" ]; then
    if [ "$all" = - ] || [ "$all" != "$green_all" ]; then
        echo "test-cpu-budget: $suite was green at $green on the bytes it names; a file elsewhere differs, so only the tests of the whole repo run"
        "$here/test-vm-go.sh" $index "$@" -run "^($whole_repo_tests)\$"
        exit
    fi
    echo "test-cpu-budget: $suite was green at $green on these bytes, not run; TEST_CPU_BUDGET_AGAIN=1 runs it again"
    exit 0
fi

children_ms
before=$children
TEST_VM_GO_REPORT=$report "$here/test-vm-go.sh" $index "$@" | tee "$scratch.out"
code=${PIPESTATUS[0]}
children_ms
leg=- guest_ms=0 warmth=- sent=-
[ -s "$report" ] && IFS=$'\t' read -r leg guest_ms warmth sent <"$report"
case $warmth in warm | cold) ;; *) warmth=- ;; esac
# a number only: bash arithmetic would run anything else
[[ $guest_ms =~ ^[0-9]+$ ]] || guest_ms=0
used_ms=$((children - before + guest_ms))

if grep -Eq '(^|")ok .*\(cached\)' "$scratch.out"; then
    exit "$code"
fi

# the vm tests the tree it was sent, taken after the key above; on the mac an edit during the run was read too
started=$key started_all=$all
if [ "$tree" = clean ]; then
    case $leg in
    vm | vm-overlap) read -r key all <<<"$(export GIT_INDEX_FILE=$scratch.index && git read-tree "$sent" 2>/dev/null && keys_of_index && echo "$key $all")" ;;
    *) read_bytes ;;
    esac
    [ "$key" = "$started" ] || tree=dirty
    [ "$all" = "$started_all" ] || all=-
    key=$started
fi
# a leg other than the machine asked, a vm cut mid-run or gone since, proves nothing about its tools
case $machine-$leg in vm-vm | vm-vm-overlap | mac-mac | mac-vm-down) ;; *) tools=- ;; esac

used=$((used_ms / 1000)).$((used_ms % 1000 / 100))
printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(date +%FT%T%z)" "$(uptime | sed -E 's/.*load averages?: *([0-9.]+).*/\1/')" "$suite" "$used" "$budget" "$code" "$git_path" "${key:--}" "$tree" "$leg" "$warmth" "$tools" "$all" >>"$log"
echo "test-cpu-budget: $suite ran on git $git_path" >&2
case $git_path in
*/git-slim/*) ;;
*)
    [ -n "${CI:-}" ] || echo "test-cpu-budget: this git is not git-slim, so its cost never reds; rebuild: ~/frame/script/git-slim.sh" >&2
    log_only=yes
    ;;
esac

# a vm-overlap row shares the VZ counter with another run, so its number is never this run's own to red on
if [ "$code" -eq 0 ] && [ -z "$log_only" ] && [ "$leg" != vm-overlap ] && [ -n "${red_past:-}" ] && [ "$used_ms" -gt "$red_past" ]; then
    cat >&2 <<EOF
test-cpu-budget: $suite used $used cpu-s, its budget is $budget cpu-s.
read what grew first; a later lane may read a cost it did not add, since a related run never counts.
its row in script/test-cpu-budget.tsv rises only on dima's tick: an orbit ask whose pick is «raise the $suite cpu cap to <n>», the tick's \`at\` in the row.
EOF
    exit 1
fi
exit "$code"
