#!/bin/bash
# one bare Claude Code run billed to the Console credit: credit-run.sh <name> <cwd> <tools> <prompt file>
set -uo pipefail
name="$1"
cwd="$2"
tools="$3"
prompt="$4"
out="$HOME/.local/state/x/credit"
# until: 2027-01-01 — the Console's spend limit is hit and lifts on 1 Jan 00:00 UTC (17 Dec); a run before it only burns a turn
if [ "$(date -u +%Y%m%d)" -lt 20270101 ]; then echo "credit-run: the credit door is closed until 2027-01-01 (Console spend limit); run the card on the plan instead" >&2; exit 3; fi
# a bare run loads no plugins, so x-mod-guard never sees its shell: a card here gets no Bash (3 Dec, a probe heredoc ran force-push and rm)
case ",${tools// /}," in *,Bash,*|*,Bash\(*) echo "credit-run: Bash refused on the credit door (no guard loads in a bare run); give the card Read, Grep, Glob, Write (a bare run offers no web tools)" >&2; exit 2 ;; esac
cd "$cwd" || exit 1
export CR_TOOLS="$tools" CR_PROMPT="$prompt" CR_OUT="$out/$name"
"$HOME/frame/script/op-run.sh" bash -c 'OP_RUN_NO_MASKING=true ANTHROPIC_API_KEY="$ANTHROPIC_CREDITS_KEY" claude -p --bare --model claude-opus-5-5 --output-format json --max-budget-usd 10 --tools "$CR_TOOLS" --allowedTools "$CR_TOOLS" <"$CR_PROMPT" >"$CR_OUT.result.json" 2>"$CR_OUT.err"'
echo "$name exit $?"
jq -c '{is_error, subtype, total_cost_usd, num_turns, duration_ms}' "$out/$name.result.json"
jq -r '.result' "$out/$name.result.json" | head -c 2500
