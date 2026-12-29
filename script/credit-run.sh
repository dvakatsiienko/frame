#!/bin/bash
# one bare Claude Code run billed to the Console credit: credit-run.sh <name> <cwd> <tools> <prompt file>; its switch: credit-run.sh status | off <day> | on
set -uo pipefail
# the switch, read here and by clio's boot digest: status | off <YYYY-MM-DD> | on. the date passes → the credit is back by itself
off_file="${CREDIT_OFF_FILE:-$HOME/.local/state/x/credit/off-until}"
until="$(cat "$off_file" 2>/dev/null || true)"
is_off() { [ -n "$until" ] && [[ "$(date -u +%F)" < "$until" ]]; }
state() { if is_off; then echo "api credit: none until $until, everything runs on the plan"; else echo "api credit: available, read-only cards run on it first (x:crew-subagent)"; fi; }
case "${1:-}" in
  status) state; exit 0 ;;
  on) : >"$off_file"; until=""; state; exit 0 ;;
  off)
    [ "$(date -j -f %F "${2:-}" +%F 2>/dev/null)" = "${2:-}" ] && [ -n "${2:-}" ] || { echo "credit-run: off needs the day it comes back, YYYY-MM-DD" >&2; exit 2; }
    mkdir -p "$(dirname "$off_file")"; echo "$2" >"$off_file"; until="$2"; state; exit 0 ;;
esac
name="$1"
cwd="$2"
tools="$3"
prompt="$4"
out="$HOME/.local/state/x/credit"
if is_off; then state >&2; echo "credit-run: run the card on the plan instead" >&2; exit 3; fi
# a bare run loads no plugins, so x-mod-guard never sees its shell: a card here gets no Bash (3 Dec, a probe heredoc ran force-push and rm)
case ",${tools// /}," in *,Bash,*|*,Bash\(*) echo "credit-run: Bash refused on the credit door (no guard loads in a bare run); give the card Read, Grep, Glob, Write (a bare run offers no web tools)" >&2; exit 2 ;; esac
cd "$cwd" || exit 1
rm -f "$out/$name.result.json" # an older run under this name must never answer for this one
export CR_TOOLS="$tools" CR_PROMPT="$prompt" CR_OUT="$out/$name"
"$HOME/frame/script/op-run.sh" bash -c 'OP_RUN_NO_MASKING=true ANTHROPIC_API_KEY="$ANTHROPIC_CREDITS_KEY" claude -p --bare --model claude-opus-5-6 --output-format json --max-budget-usd 10 --tools "$CR_TOOLS" --allowedTools "$CR_TOOLS" <"$CR_PROMPT" >"$CR_OUT.result.json" 2>"$CR_OUT.err"'
code=$?
echo "$name exit $code"
[ -s "$out/$name.result.json" ] || { echo "credit-run: $name left no answer" >&2; tail -5 "$out/$name.err" >&2; exit 1; }
jq -c '{is_error, subtype, total_cost_usd, num_turns, duration_ms}' "$out/$name.result.json"
jq -r '.result' "$out/$name.result.json" | head -c 2500
exit "$code"
