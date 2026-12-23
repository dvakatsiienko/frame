#!/bin/zsh
# 🪼 tilde, the lane coordinator, in its own herdr tab (FRM-368): `tilde-start` opens it with no message, `--dry` prints
# the two launch lines and runs nothing; a live tilde is focused, never doubled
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
model=opus effort=medium
line="hc run --bg --no-parent --keep --cwd $home -- env HERDR_RESUME_FLAGS='' claude -n ${(qq)name} --remote-control"
summon=(env -u HC_TERMINAL_ID x brief summon --apply --role "$role" --json "$line")
launch=(hc run --bg --no-parent --no-notify --keep --json --name "$short" --label "seat=$short" --cwd "$home" --
  env -u CLAUDECODE -u CLAUDE_CODE_CHILD_SESSION -u CLAUDE_CODE_SKIP_PROMPT_HISTORY -u CLAUDE_JOB_DIR -u SESSION_KIND
  HERDR_RESUME_FLAGS="--model $model --effort $effort --remote-control" HERDR_RESUME_ROLE="$role"
  claude --session-id '<minted>' -n "$name" --model "$model" --effort "$effort" --remote-control)
if (( dry )); then
  print -r -- "${(q-)summon[@]}"
  print -r -- "${(q-)launch[@]}"
  exit 0
fi
tab_of() {
  bun -e "import('$HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts').then(m => process.exit(m.keepThreadInTab('$1', '$name') ? 0 : 1))" \
    || { echo "tilde-start: $1 runs in hc but got no herdr tab, retry: bun $HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts $1 '$name'" >&2; return 1; }
}
live=$(hc ls --json | jq -r --arg n "$short" 'first(.terminals[] | select(.name == $n and .state == "live") | .address) // empty') \
  || { echo 'tilde-start: hc did not list its terminals, so a live tilde would be doubled: hc ls --json' >&2; exit 1; }
if [[ -n $live ]]; then
  tab_of "$live" || exit 1
  herdr-app do pane.focus "{\"terminal\":\"$live\"}" >/dev/null || { echo "tilde-start: $live is live, but herdr did not focus it" >&2; exit 1; }
  echo "$name is already live in herdr as $live, focused"
  exit 0
fi
S=$("${summon[@]}") || { echo "tilde-start: x brief summon refused: $S" >&2; exit 1; }
sid=$(jq -er .data.sessionId <<<"$S") && name=$(jq -er .data.display <<<"$S") || { echo "tilde-start: no session in: $S" >&2; exit 1; }
launch[${launch[(i)<minted>]}]=$sid
J=$("${launch[@]}") || exit 1
T=$(printf '%s' "$J" | jq -er .address) || { echo "tilde-start: no address in: $J" >&2; exit 1; }
tab_of "$T" || exit 1
echo "$name is open in herdr as $T on session $sid: type its first message there"
