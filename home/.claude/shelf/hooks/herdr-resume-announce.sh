#!/bin/sh
# SessionStart: tells herdr-core how to resume this thread (OSC 7577), so a kept terminal whose holder or core is lost
# starts `claude --resume <id>` again by itself. silent unless the door started the thread as
# `hc run --keep … -- env HERDR_RESUME_FLAGS='<its own flags>' claude …`: a plain terminal announces nothing.
# the format: herdr-core's resume/protocol.rs; `hc kill` and a clean `/exit` stay stopped by herdr's own rule
[ -n "$HERDR_RESUME_FLAGS" ] && [ -n "$OSC7577_TOKEN" ] || exit 0
# the flags split on spaces below, never globbed
set -f
input=$(cat)
sid=$(printf '%s' "$input" | jq -r '.session_id // empty' 2>/dev/null)
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null)
[ -n "$sid" ] || exit 0

# hook shells have no tty: the report goes to the Claude Code process's own, and names that process
pid=$PPID
while [ "${pid:-0}" -gt 1 ] && [ "$(ps -o comm= -p "$pid")" != claude ]; do
    pid=$(ps -o ppid= -p "$pid" | tr -d ' ')
done
[ "${pid:-0}" -gt 1 ] || exit 0
tty=$(ps -o tty= -p "$pid" | tr -d ' ')
case $tty in '' | '?'*) exit 0 ;; esac

encode() { printf '%s' "$1" | base64 | tr -d '\r\n'; }
# the resumed thread runs under the same env, so it announces again after its own resume
argv="$(encode env),$(encode "HERDR_RESUME_FLAGS=$HERDR_RESUME_FLAGS")"
[ -n "$HERDR_RESUME_ROLE" ] && argv="$argv,$(encode "HERDR_RESUME_ROLE=$HERDR_RESUME_ROLE")"
argv="$argv,$(encode claude),$(encode --resume),$(encode "$sid")"
for flag in $HERDR_RESUME_FLAGS; do argv="$argv,$(encode "$flag")"; done
body="pid=$pid:time=$(date +%s):argv=$argv"
case $cwd in /*) body="$body:cwd=$(encode "$cwd")" ;; esac
mac=$(printf '%s:%s' "$body" "$OSC7577_TOKEN" | shasum -a 256)
printf '\033]7577;%s:mac=%s\033\\' "$body" "${mac%% *}" > "/dev/$tty" 2>/dev/null

# a thread herdr resumed by itself has no role record (its old one left with its process): the door's role is recorded
# again once the session's own file exists, off the hook's clock; no HC_TERMINAL_ID, as clio-revive.sh records it, or
# the coordinator gate refuses
source=$(printf '%s' "$input" | jq -r '.source // empty' 2>/dev/null)
# hang-ups ignored, then its own session (perl's setsid, macOS has no setsid command): the hook's terminal and group
# end with the hook, and a hang-up before the setsid killed it in the test pty
if [ "$source" = resume ] && [ -n "$HERDR_RESUME_ROLE" ]; then
    trap '' HUP
    perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' sh -c '
        tries=0
        until grep -qsF "\"$1\"" "$HOME"/.claude/sessions/*.json || [ $tries -ge 30 ]; do
            tries=$((tries + 1))
            sleep 1
        done
        env -u HC_TERMINAL_ID x brief summon --apply --role "$2" --session "$1"
    ' sh "$sid" "$HERDR_RESUME_ROLE" > /dev/null 2>&1 &
fi
exit 0
