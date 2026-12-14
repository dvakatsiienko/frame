#!/bin/zsh
# 🪼 tilde, the lane coordinator, in its own herdr tab (FRM-368): `tilde-start` opens it with no message, `--dry` prints
# the two launch lines and the would-do log path and runs nothing
# its role is the record x brief summon writes under the session id it mints, behind its caller gate (FRM-579)
setopt err_return no_unset pipe_fail
usage='usage: tilde-start [--dry]'
dry=0
case "${1:-}" in
  '') ;;
  --dry) dry=1 ;;
  *) echo "$usage" >&2; exit 2 ;;
esac
name='🪼 tilde' short=tilde role=tilde home=$HOME/frame/_tilde
model=claude-opus-5-5 effort=medium
would=$HOME/.local/state/x/tilde/would.jsonl
line="hc run --bg --no-parent --keep --cwd $home -- env HERDR_RESUME_FLAGS='' claude -n ${(qq)name} --remote-control"
summon=(env -u HC_TERMINAL_ID x brief summon --apply --role "$role" --json "$line")
launch=(hc run --bg --no-parent --no-notify --keep --json --name "$short" --label "seat=$short" --cwd "$home" --
  env -u CLAUDECODE -u CLAUDE_CODE_CHILD_SESSION -u CLAUDE_CODE_SKIP_PROMPT_HISTORY -u CLAUDE_JOB_DIR -u SESSION_KIND
  HERDR_RESUME_FLAGS="--model $model --effort $effort --remote-control" HERDR_RESUME_ROLE="$role"
  claude --session-id '<minted>' -n "$name" --model "$model" --effort "$effort" --remote-control)
if (( dry )); then
  print -r -- "${(q-)summon[@]}"
  print -r -- "${(q-)launch[@]}"
  print -r -- "would-do log: $would"
  exit 0
fi
S=$("${summon[@]}") || { echo "tilde-start: x brief summon refused: $S" >&2; exit 1; }
sid=$(jq -er .data.sessionId <<<"$S") && name=$(jq -er .data.display <<<"$S") || { echo "tilde-start: no session in: $S" >&2; exit 1; }
launch[${launch[(i)<minted>]}]=$sid
mkdir -p "${would:h}"
J=$("${launch[@]}") || exit 1
T=$(printf '%s' "$J" | jq -er .address) || { echo "tilde-start: no address in: $J" >&2; exit 1; }
bun -e "import('$HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts').then(m => process.exit(m.keepThreadInTab('$T', '$name') ? 0 : 1))" \
  || { echo "tilde-start: $T runs in hc but got no herdr tab, retry: bun $HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts $T '$name'" >&2; exit 1; }
echo "$name is open in herdr as $T on session $sid: type its first message there; its would-do log is $would"
