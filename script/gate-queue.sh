#!/bin/bash
# gate-queue [--long | --gate | --checkout | --hold | --hold-long | --hold-checkout] <command…> — one heavy run at a time per slot on this mac.
# --long: a long round (mutants, an x verify red round, a whole suite by hand), so a commit never waits behind one. a batch (any run
# but a whole suite) ends at its 3 min line, exit 124, with every process it started.
# --gate: the gate slot for one command: the go suite inside a frame commit, which holds only its checkout's turn (FRM-741).
# --checkout: the turn of the checkout it runs in, keyed by its git dir: one commit at a time there, and a reader of the live tree (the
# push's mirror check) never meets one half done. it says nothing about the machine, so a light commit waits for no push or suite.
# 📌 the order is checkout, then gate: a run that holds the gate turn and waits for a checkout deadlocks with a commit there that waits
# for the gate.
# --hold-checkout <label…>: --hold on that turn, x lane commit's door in frame; its cap outlasts a commit's own wait for the gate turn.
# --hold <label…>: the gate slot, x's own door: another repo's x lane commit and push hold it around their hook. once it has the turn it prints
# one line and holds until its stdin gives an exit code or closes, so a dead x frees the turn; a hung hook frees it at the cap, 600 s, exit 124.
# --hold-long <label…>: the same door on the long turn, for a batch that gives it back between its groups; its cap is an hour, past
# any one pair.
# --status: who holds each turn and who waits, tab-separated, for `x gate status`; it takes and frees nothing and writes no file.
# no flag: no turn, it says so, runs the command and logs slot none; a turn held by a wrapped chain made every commit wait behind it.
# no load gate: two days of rows (FRM-678, 24–26 Nov) showed a whole mods suite costs the same cpu and wall at load 8 or 20+.
# in the long line a whole suite goes ahead of every batch (mutants, red proofs, one file): its ticket sorts first.
# a turn waits for the machine-wide slot and hands back the exit code; 75 means the wait passed its deadline.
# a turn is a mkdir, atomic on any disk, holding the holder's pid and start time, so a dead holder or a reused pid frees it.
# waiters line up first come, first served inside their class: one ticket file each, named <epoch>.<pid>, a suite's 0.<epoch>.<pid>.
# 📌 the whole script sits in one group, so bash reads it to the end before it runs a line: an edit of this file under a run in progress
# once cut a peer's wait mid-word, and its push landed with no turn (22 Dec)
{
set -u
# a closed stderr or stdout would be the next substitution's own pipe
: >&2 || exec 2>/dev/null
: >&1 || exec >/dev/null
# bash 3.2, the mac's, keeps a write that failed (a closed pane, a dead x's pipe) and every fork writes it again, into a substitution
# too, where it breaks the arithmetic: the empty echo drops it
drop_unwritten() { echo >/dev/null; }
say() {
    echo "gate-queue: $*" >&2
    drop_unwritten
}
slot=none
is_hold=
case ${1-} in
--long)
    slot=long
    shift
    ;;
--gate)
    slot=gate
    shift
    ;;
--checkout)
    slot=checkout
    shift
    ;;
--hold-checkout)
    slot=checkout
    is_hold=1
    shift
    ;;
--hold)
    slot=gate
    is_hold=1
    hold_cap=600
    shift
    ;;
--hold-long)
    slot=long
    is_hold=1
    hold_cap=3600
    shift
    ;;
--status) slot=status ;;
esac
if [ $# -eq 0 ]; then
    echo "usage: gate-queue [--long | --gate | --checkout] <command…>, or --hold, --hold-long or --hold-checkout <label…>, x's own doors" >&2
    exit 2
fi
wait_max=${GATE_QUEUE_WAIT:-1500}
# the turns this run's parents hold, by name: an inner turn joins an outer one, so nothing under both waits for either
held=${GATE_QUEUE_HELD:-}
mark=$slot
poll=2
if [ "$slot" = checkout ]; then
    git_dir=$(git rev-parse --absolute-git-dir) || exit 2
    mark=checkout:$(printf %s "$git_dir" | git hash-object --stdin | cut -c1-12)
    # a commit on main may wait for the gate turn twice, in x's ci step and in its hook
    hold_cap=$((2 * wait_max + 900))
    poll=0.5
fi
is_held() { case " $held " in *" $mark "*) ;; *) return 1 ;; esac; }
hold_until_told() {
    local code= cap=${GATE_QUEUE_HOLD_CAP:-$hold_cap} from=$SECONDS
    # x marks the turn as held; a checkout's mark is worked out here alone
    echo "turn${git_dir:+ $mark}"
    read -r -t "$cap" code
    if [ -z "$code" ] && [ $((SECONDS - from)) -ge "$cap" ]; then
        say "a hold passed its ${cap}s cap, the turn is free and its run goes on: $*"
        exit 124
    fi
    exit "${code:-1}"
}
# macOS once put two threads into its background class and all they ran took six times longer, for hours and unnamed (28 Dec)
pri=$(ps -o pri= -p $$ 2>/dev/null | tr -dc 0-9)
[ "$slot" = none ] || [ "${pri:-31}" -gt 4 ] ||
    say "macOS holds this thread in its background class, so everything it runs is about six times slower: taskpolicy -B -p <this thread's claude pid> lifts it"
# a queued run calling another queued run of its slot keeps its turn; a commit inside a long round still takes the gate slot
[ -n "$is_hold" ] && is_held && hold_until_told "$@"
load_now() { uptime | sed -E 's/.*load averages?: *([0-9.]+).*/\1/'; }
is_mods_suite=
case "$slot$is_hold $*" in "long "*"plugin test"* | "long "*mods:test* | "long "*mods/test.ts*) is_mods_suite=1 ;; esac
# a whole suite: mods, go or a package's own `bun run test` (or `pnpm test`), read word by word from where the command starts, past its wrappers; a run
# narrowed to a file or a test, a red round, or any other command is a batch. prints suite, neutral (a cd, a typecheck) or nothing
kind_of() {
    local word
    while :; do
        case ${1-} in
        [A-Za-z_]*=*) shift ;;
        time | */time | timeout | */timeout | env | */env | nice | */nice | test-vm-go.sh | */test-vm-go.sh)
            shift
            while :; do
                case ${1-} in
                -[oCuSnks]) shift 2 2>/dev/null || return 0 ;;
                -* | [0-9]* | [A-Za-z_]*=*) shift ;;
                *) break ;;
                esac
            done
            ;;
        *) break ;;
        esac
    done
    for word in "$@"; do
        case $word in --only | --only=* | --extra | --extra=* | --pairs | --pairs=* | -run | -run=* | --run | --run=* | -*test.run*) return 0 ;; esac
    done
    # past the wrappers nothing may be left, and bash 5 under -u refuses a cut of an unset $1
    local cmd=${1-}
    cmd=${cmd##*/}
    shift 2>/dev/null || return 0
    case $cmd in
    cd) echo neutral ;;
    claude) [ "${1-} ${2-}" = 'plugin test' ] && echo suite ;;
    # a finished piece's suites (script/test-piece.ts)
    suites-in-clean-clone.sh) echo suite ;;
    node) case ${1-} in mods/test.ts | */mods/test.ts) echo suite ;; esac ;;
    go)
        [ "${1-}" = -C ] && shift 2
        [ "${1-}" = test ] || return 0
        for word in "$@"; do
            case $word in . | ./... | */...) echo suite && return 0 ;; esac
        done
        ;;
    bun | pnpm)
        while :; do
            case ${1-} in
            -C | --cwd | --filter) shift 2 2>/dev/null || return 0 ;;
            -* | run) shift ;;
            *) break ;;
            esac
        done
        case ${1-} in
        node) case ${2-} in mods/test.ts | */mods/test.ts) echo suite ;; esac ;;
        mods/test.ts | */mods/test.ts) echo suite ;;
        mods:test | x-go:test | x-go:gate) echo suite ;;
        # a build is whole by nature, its own suite often inside it (speak's daemon:build), so the batch line never cuts one
        build | *:build) echo suite ;;
        typecheck | *:typecheck) echo neutral ;;
        test | *:test)
            shift
            for word in "$@"; do
                case $word in -* | [0-9]\>* | \>*) ;; *) return 0 ;; esac
            done
            echo suite
            ;;
        esac
        ;;
    esac
}
# a shell line counts when every link of its && chain does, one of them a suite
is_suite_run() {
    local line kind got=1
    case ${1##*/} in
    sh | bash | zsh) ;;
    *) [ "$(kind_of "$@")" = suite ] && return 0 || return 1 ;;
    esac
    case ${2-} in -c | -lc) ;; *) return 1 ;; esac
    line=${3-}
    # plain words and their redirects alone: a link, a job or a substitution the split does not know makes the line a batch
    case $(printf %s "$line" | sed -E 's/&&/ /g; s/[0-9]*>&[0-9]//g') in *[!A-Za-z0-9_./=:@,+%*~\$\"\'\ \>-]*) return 1 ;; esac
    while [ -n "$line" ]; do
        # shellcheck disable=SC2086
        kind=$(set -f && kind_of ${line%%&&*})
        [ -n "$kind" ] || return 1
        [ "$kind" = suite ] && got=0
        case $line in *'&&'*) line=${line#*&&} ;; *) line= ;; esac
    done
    return $got
}
is_suite=
[ "$slot$is_hold" = long ] && is_suite_run "$@" && is_suite=1
# the 3 min line cuts only what is known to be a batch: a mutant group (a python or node script) or a run narrowed to a file, a
# name or a red round; a build, a typecheck or any runner's whole run is never cut (a cut-all line ended speak's daemon:build,
# 2026-11-26), so an unknown run runs whole and hears the old line past 3 min
is_cut_batch() {
    local word
    # a typecheck is whole whatever runs it (bun ./mods/typecheck.ts, tsc)
    for word in "$@"; do
        case ${word##*/} in *typecheck* | tsc) return 1 ;; esac
    done
    for word in "$@"; do
        case ${word##*/} in
        python | python3 | node | *.py | *.mjs | --only | --only=* | --pairs | --pairs=* | -run | -run=* | --run | --run=* | -*test.run* | *.test.ts | *.test.tsx | *_test.go) return 0 ;;
        esac
    done
    return 1
}
is_cut=
[ "$slot$is_hold" = long ] && [ -z "$is_suite" ] && is_cut_batch "$@" && is_cut=1
threads=${GATE_QUEUE_THREADS:-$HOME/.claude/shelf/fleet/threads.json}
# a thread's name from its session id, the id's head when the record holds none
thread_of() {
    [ -n "$1" ] || return 0
    local name
    name=$(jq -r --arg id "$1" 'first(.threads[]? | select(.sessionId == $id) | .name) // empty' "$threads" 2>/dev/null)
    echo "${name:-session ${1:0:8}}"
}
# what a wait waits on: the holder's command, how long it has run and from which thread; a holder an older copy wrote has neither
holder() {
    if [ -d "$turn" ]; then
        local pid since what taken sid ran= thread
        { read -r pid && read -r since && read -r what && read -r taken && read -r sid; } 2>/dev/null <"$turn/holder"
        case ${taken-} in '' | *[!0-9]*) ;; *) ran=", running $(($(date +%s) - taken))s" ;; esac
        thread=$(thread_of "${sid-}")
        echo "holder: ${what-}${ran}${thread:+, from $thread}"
    else
        echo "a run ahead in line takes the free turn"
    fi
}
[ "$slot" != none ] && is_held && exec "$@"
# the lock order kept by force: an x from before --checkout pushes with the gate turn held, and its mirror check must not wait here
case "$slot $held " in "checkout "*" gate "* | "checkout gate "*)
    # a hold door's arguments are a label, never a command: it holds as its parent's turn
    [ -n "$is_hold" ] && hold_until_told "$@"
    exec "$@"
    ;;
esac
[ "$slot" = none ] && [ -n "$held" ] && exec "$@"

state=${X_STATE:-$HOME/.local/state/x}
turn=$state/gate-queue.turn
[ "$slot" = long ] && turn=$state/gate-queue.long.turn
[ "$slot" = checkout ] && turn=$state/gate-queue.checkout.${mark#*:}.turn
tickets=$turn.tickets
log=$state/gate-queue.log

# one space between words: ps pads this field, and the holder file's read would trim it
one_line() { echo $*; }
started_at() { one_line "$(ps -o lstart= -p "$1" 2>/dev/null)"; }
# the pid and the start it was written with: a pid another program got since is no life
is_alive() {
    local now
    now=$(started_at "$1")
    [ -n "$now" ] && [ "$now" = "$(one_line "$2")" ]
}
# a ticket's epoch and pid stand in its name, past a suite's 0.; its lines: the start of its pid, the command, the session, the folder.
# an older copy's holds the first alone
read_ticket() {
    ticket_pid=${1##*.}
    ticket_at=${1%.*}
    ticket_at=${ticket_at##*[./]}
    ticket_since= ticket_cmd= ticket_sid= ticket_dir=
    { read -r ticket_since && read -r ticket_cmd && read -r ticket_sid && read -r ticket_dir; } 2>/dev/null <"$1"
}

# a turn is stale when its holder is gone; a turn just taken has no holder file yet, so it gets a minute
is_stale() {
    local pid since
    if [ ! -s "$turn/holder" ]; then
        [ -n "$(find "$turn" -maxdepth 0 -mmin +1 2>/dev/null)" ]
        return
    fi
    { read -r pid && read -r since; } 2>/dev/null <"$turn/holder"
    ! is_alive "$pid" "$since"
}

# a row a turn and a row a waiter, in the line's own order: what, turn, state, since when, session, folder, command
print_status() {
    local dir name pid since what taken sid folder how
    for dir in "$state"/gate-queue*.turn; do
        [ -d "$dir" ] || continue
        turn=$dir name=${dir##*/gate-queue} how=held
        name=${name%.turn} since= what= taken= sid= folder=
        { read -r pid && read -r since && read -r what && read -r taken && read -r sid && read -r folder; } 2>/dev/null <"$dir/holder"
        [ -n "$since" ] || how=taking
        is_stale && how=died
        printf 'turn\t%s\t%s\t%s\t%s\t%s\t%s\n' "${name#.}" $how "$taken" "$sid" "$folder" "$what"
    done
    for dir in "$state"/gate-queue*.turn.tickets; do
        name=${dir##*/gate-queue}
        name=${name%.turn.tickets}
        for ahead in $(ls "$dir" 2>/dev/null); do
            read_ticket "$dir/$ahead"
            how=died
            is_alive "$ticket_pid" "$ticket_since" && how=waiting
            # it left the line while this read it
            [ -e "$dir/$ahead" ] || continue
            printf 'wait\t%s\t%s\t%s\t%s\t%s\t%s\n' "${name#.}" $how "$ticket_at" "$ticket_sid" "$ticket_dir" "$ticket_cmd"
        done
    done
}
[ "$slot" = status ] && { print_status; exit 0; }
mkdir -p "$tickets"

# one row a run, tab-separated: start, 1-min load at the start, slot, wait s, run s (- when it never ran), exit, session, command
session=${CLAUDE_CODE_SESSION_ID:-}
session=${session:0:8}
log_run() {
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$start" "$load" "$slot" "$waited" "$1" "$2" "${session:--}" "$(one_line "$cmd")" >>"$log"
}
# the row of a run that could not write its own, killed while it waited or held: when it began, its session and its command
log_died() {
    local at
    at=$(date -r "$1" +%FT%T%z 2>/dev/null || date -d "@$1" +%FT%T%z 2>/dev/null)
    printf '%s\t-\t%s\t-\t-\tdied\t%s\t%s\n' "${at:--}" "$slot" "${2:0:8}" "${3:--}" >>"$log"
    # the wait goes on after it, and a row a full disk refused would stand in its next look at who lives
    drop_unwritten
}

# a second log beside the first, one row a run that took or waited for a turn, the drift read: start, slot, mods suite (1/0),
# idle % at the start (the mean of 3 one-second iostat samples, the first being the boot average), the 1-min load, wait s, run s, the
# child's cpu s, the slowest of 5 /usr/bin/true spawns in ms. the sampling runs beside the wait, so a run never starts later for it, and
# a field the sample did not finish or could not read is -; nothing reads this log to decide anything
cpu_log=$state/gate-queue-cpu.log
sample=$state/gate-queue-cpu.sample.$$
take_sample() {
    local spawn idle
    spawn=$(perl -MTime::HiRes=time -e 'for (1 .. 5) { $t = time; system("/usr/bin/true"); $d = (time - $t) * 1000; $m = $d if $d > $m } printf "%.0f", $m' 2>/dev/null)
    idle=$(iostat -w 1 -c $((${GATE_QUEUE_IDLE_SAMPLES:-3} + 1)) -n 0 2>/dev/null | awk '$1 ~ /^[0-9]+$/ && NF >= 3 { n++; if (n > 1) { sum += $3; kept++ } } END { if (kept > 0) printf "%.0f", sum / kept }')
    printf '%s\t%s\n' "${idle:--}" "${spawn:--}" >"$sample.tmp"
    if kill -0 $$ 2>/dev/null; then mv "$sample.tmp" "$sample"; else rm -f "$sample.tmp"; fi
}
# the cpu seconds (user + sys) of the children this shell waited for between its two `times` reads, whose second line bash gives them;
# `times` runs in this shell, never in a substitution or a pipe, whose fork would report its own children
children_cpu() {
    awk 'FNR == 2 { s = 0; for (i = 1; i <= 2; i++) { split($i, p, "m"); s += p[1] * 60 + p[2] }; if (NR == FNR) was = s; else printf "%.1f", s - was }' "$sample.times-before" "$sample.times-after"
}
# one row to the sibling log, then the sample is done with
log_cpu() {
    [ "$slot" != checkout ] || { drop_sample && return; }
    local idle=- spawn=- cpu=-
    # a held turn's work runs under x, never as this shell's child
    [ -z "$is_hold" ] && [ -e "$sample.times-after" ] && cpu=$(children_cpu)
    [ -s "$sample" ] && IFS=$'\t' read -r idle spawn <"$sample"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$start" "$slot" "${is_mods_suite:-0}" "${idle:--}" "$load" "$waited" "${1--}" "${cpu:--}" "${spawn:--}" >>"$cpu_log"
    drop_sample
}
# the sampler is never killed: its pid is long reused by the end of a run. it ends by itself, and keeps no file once the run is gone
drop_sample() { rm -f "$sample" "$sample.tmp" "$sample.times-before" "$sample.times-after"; }
drop_sample

# a ticket ahead whose owner is gone leaves the line; true when this run's ticket is the first
first_in_line() {
    local ahead
    for ahead in $(ls "$tickets"); do
        [ "$tickets/$ahead" = "$ticket" ] && return 0
        read_ticket "$tickets/$ahead"
        is_alive "$ticket_pid" "$ticket_since" && return 1
        # of several that see it, the one whose rm took it writes its row
        rm "$tickets/$ahead" 2>/dev/null </dev/null && log_died "$ticket_at" "${ticket_sid:--}" "$ticket_cmd"
    done
    return 0
}

cmd=$*
start=$(date +%FT%T%z)
load=$(load_now)
began=$(date +%s)
waited=0
if [ "$slot" = none ]; then
    say "no turn here: x lane commit and push take their own, a long round takes --long"
    logged() {
        local code=$?
        log_run "$(($(date +%s) - began))" "$code"
    }
    trap logged EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    GATE_QUEUE_HELD=none "$@"
    exit $?
fi
# a commit's own turn is no heavy run: sampling each one would be the cost it is here to cut
if [ "$slot" != checkout ]; then
    (take_sample) </dev/null >/dev/null 2>&1 &
fi
ticket=$tickets/${is_suite:+0.}$began.$$
cmd_line=$(printf %s "$*" | tr '\n\t' '  ')
printf '%s\n%s\n%s\n%s\n' "$(started_at $$)" "$cmd_line" "${CLAUDE_CODE_SESSION_ID:-}" "$PWD" >"$tickets/.new.$$"
leave() { rm -f "$ticket" "$tickets/.new.$$"; }
# a run ended while it waits leaves its row too; one past its deadline wrote it already
leave_unrun() {
    local code=$?
    leave
    [ "$code" = 75 ] || log_run - "$code"
    drop_sample
}
trap leave_unrun EXIT
# bash 5 left to die of a signal reads exit 0 in the trap above, bash 3.2 reads 1
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 141' PIPE
# in line only now: a signal to a run that stands there finds the traps
mv "$tickets/.new.$$" "$ticket"
next_say=0
until first_in_line && mkdir "$turn" 2>/dev/null; do
    # only the first in line frees a stale turn, so it never takes a turn a newer run just made
    if first_in_line && is_stale; then
        if mv "$turn" "$turn.stale.$$" 2>/dev/null; then
            say "freed a dead holder's turn"
            { read -r _ && read -r _ && read -r ticket_cmd && read -r ticket_at && read -r ticket_sid; } 2>/dev/null <"$turn.stale.$$/holder" &&
                log_died "$ticket_at" "${ticket_sid:--}" "$ticket_cmd"
            rm -rf "$turn.stale.$$"
        fi
        continue
    fi
    if [ "$waited" -ge "$wait_max" ]; then
        say "waited ${waited}s, deadline passed, nothing ran. $(holder)"
        log_run - 75
        log_cpu -
        exit 75
    fi
    if [ "$waited" -ge "$next_say" ]; then
        say "waiting ${waited}s, $(holder)"
        next_say=$((next_say + 30))
    fi
    sleep "${GATE_QUEUE_POLL:-$poll}"
    waited=$(($(date +%s) - began))
done

took=$(date +%s)
times >"$sample.times-before"
release() {
    local code=$? ran
    # a signal that ended it here would leave the turn taken
    trap '' HUP INT TERM PIPE
    drop_unwritten
    ran=$(($(date +%s) - took))
    times >"$sample.times-after"
    rm -rf "$turn"
    # a signal ended this shell with the batch still running: its line and its group go with it
    [ -n "$line" ] && end_line "$line"
    [ -n "$batch" ] && end_group "$batch"
    [ -e "$sample.capped" ] && code=124 && batch_capped=1
    rm -f "$sample.capped"
    log_run "$ran" "$code"
    log_cpu "$ran"
    [ "$code" = 124 ] && [ -n "$batch_capped" ] &&
        say "this batch passed its ${batch_max}s line and was ended, exit 124; run it in groups under 3 min, each its own --long, so a lane's suite goes between"
    [ "$slot" = long ] && [ -z "$is_suite$is_hold$is_cut" ] && [ "$ran" -gt "$batch_max" ] &&
        say "this run kept the long turn ${ran}s; a batch runs in groups under 3 min, each its own --long, so a lane's suite goes between"
    exit "$code"
}
leave
batch=
batch_capped=
line=
batch_max=${GATE_QUEUE_BATCH_MAX:-180}
# TERM, then KILL for what ignored it: a group's id stays its own while any member lives
end_group() {
    kill -TERM -- "-$1" 2>/dev/null || return 0
    sleep "${GATE_QUEUE_KILL_GRACE:-2}"
    kill -KILL -- "-$1" 2>/dev/null
    return 0
}
# one kill of a group misses a member it lands on mid-fork (macOS), which then outlives it: the line's sleep stayed 3 min
# behind 1 run in 20. so the kill repeats until the group is gone, about 2 s at most, and one that outlives that is named
end_line() {
    local tries=0
    while kill -- "-$1" 2>/dev/null; do
        tries=$((tries + 1))
        [ "$tries" -ge 40 ] && say "the batch line's group $1 still lives after 2 s of kills; going on" && return 0
        sleep 0.05
    done
    return 0
}
trap release EXIT
trap - HUP
# pid, its start, the command on one line, when the turn was taken, the session, the folder
printf '%s\n%s\n%s\n%s\n%s\n%s\n' "$$" "$(started_at $$)" "$cmd_line" "$took" "${CLAUDE_CODE_SESSION_ID:-}" "$PWD" >"$turn/holder"
[ "$waited" -gt 0 ] && say "took the turn after ${waited}s"
[ -n "$is_hold" ] && hold_until_told "$@"
[ -n "$is_cut" ] || { GATE_QUEUE_HELD="${held:+$held }$mark" "$@"; exit $?; }
# a batch run whole kept every suite behind it: two held the turn 21 min each while four suites stood 7 to 16 (2026-11-24). so a
# batch ends at its line, in its own process group so every process it started goes; a terminal's stdin stays with this shell, since
# a group outside the terminal's foreground that reads it stops
# a signal between a fork and its pid's read would leave that group unkilled, so it waits until both pids are read; caught, not
# ignored, so the children still hear it
deferred=
trap 'deferred=129' HUP
trap 'deferred=130' INT
trap 'deferred=143' TERM
# a fork that hears a TERM before it drops the traps it was born with runs the EXIT one: the line, killed the moment it was made, freed
# the turn and ended the batch's children (1 run in 25 on linux under load). no signal ends this shell here, so it needs none meanwhile
trap - EXIT
set -m
if [ -t 0 ]; then
    GATE_QUEUE_HELD="${held:+$held }$mark" "$@" </dev/null &
else
    GATE_QUEUE_HELD="${held:+$held }$mark" "$@" &
fi
batch=$!
# the line marks a batch still alive, before its TERM, so the mark is there when the wait returns; it sends the KILL itself, since
# a leader that ignores TERM keeps the wait below from returning
# it leads its own group, so a kill of the group takes its sleep too: a killed subshell leaves a plain sleep child behind under
# launchd, and a trap killing the sleep by its pid missed one a TERM caught before the pid was read (ci, 2026-11-30)
(
    sleep "$batch_max" && kill -0 -- "-$batch" && : >"$sample.capped" && end_group "$batch"
) </dev/null >/dev/null 2>&1 &
line=$!
set +m
trap release EXIT
trap - HUP
trap 'exit 130' INT
trap 'exit 143' TERM
[ -z "$deferred" ] || exit "$deferred"
wait "$batch"
code=$?
end_line "$line"
line=
[ -e "$sample.capped" ] && end_group "$batch"
batch=
exit "$code"
}
