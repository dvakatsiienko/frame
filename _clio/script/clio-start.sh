#!/bin/zsh
# a clio thread in its own herdr tab, from any terminal: `clio-start` main clio, opened with no message (`smn c h`,
# `bun run clio:start`); `clio-start wing <N> [first prompt]` a fresh wing, its prompt before --remote-control
# so the claude apps' card keeps the -n name (FRM-600)
# the role is the record x brief summon writes under the session id it mints, behind its caller gate (FRM-579)
setopt err_return no_unset pipe_fail
usage='usage: clio-start | clio-start wing <N> [first prompt]'
first=()
case "${1:-main}" in
  main) name='🦉 clio'; short=clio; role=coordinator; label=seat=clio ;;
  wing)
    [[ "${2:-}" == <-> ]] || { echo "$usage" >&2; exit 2; }
    name="🦉🪽 clio: wing $2"; short="wing-$2"; role="wing:$2"; label="thread=wing-$2"
    [[ -n "${3:-}" ]] && first=("$3") ;;
  *) echo "$usage" >&2; exit 2 ;;
esac
# right after a reboot herdr may be closed, or open with no space: a thread started then gets no tab
has_space() { herdr-app status 2>/dev/null | jq -e '.space != null' >/dev/null; }
if ! has_space; then
  pgrep -xq Herdr || { open -a Herdr; for _ in {1..30}; do herdr-app status >/dev/null 2>&1 && break; sleep 1; done; sleep 2; }
  has_space || herdr-app do space.new --name frame --folder ~/frame >/dev/null
  has_space || { echo "clio-start: herdr opened no space in time; open one in herdr, or start clio in this terminal (smn c t)" >&2; exit 1; }
fi
# a live thread of this name takes the focus, never a second start; one with no tab gets its tab back;
# a thread resumed after a restart loses its name and keeps its label
T=$(for t in $(hc ls --json | jq -r '.terminals[] | select(.state == "live") | .address'); do hc get "$t" --json || :; done \
  | jq -rs --arg s "$short" --arg label "$label" '[.[] | select(.name == $s or any(.labels // {} | to_entries[]; "\(.key)=\(.value)" == $label))][0].address // empty')
if [[ -n $T ]]; then
  bun "$HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts" "$T" "$name" >/dev/null
  herdr-app do pane.focus "$(jq -nc --arg t "$T" '{terminal: $t}')" >/dev/null
  echo "$name already runs as $T: focused"
  exit 0
fi
line="hc run --bg --no-parent --keep --cwd $HOME/frame/_clio -- env HERDR_RESUME_FLAGS='' claude -n ${(qq)name}"
(( $#first )) && line+=" ${(qq)first[1]}"
line+=' --remote-control'
S=$(x brief summon --apply --role "$role" --json "$line") \
  || { echo "clio-start: x brief summon refused: $S" >&2; exit 1; }
sid=$(jq -er .data.sessionId <<<"$S") && name=$(jq -er .data.display <<<"$S") || { echo "clio-start: no session in: $S" >&2; exit 1; }
# the one place for clio's model and effort: ~/.claude/settings.json, the same two values `claude` in a plain terminal starts on
settings=$HOME/.claude/settings.json
model=${CLIO_MODEL:-$(jq -r '.model // "opus"' "$settings")} effort=${CLIO_EFFORT:-$(jq -r '.effortLevel // "medium"' "$settings")}
model=${model%%\[*}  # «opus[1m]» would glob in the resume flags
# --keep and the flags a resume needs, so herdr brings the thread back after its own restart (FRM-730)
J=$(hc run --bg --no-parent --no-notify --keep --json --name "$short" --label "$label" --cwd ~/frame/_clio -- \
  env -u CLAUDECODE -u CLAUDE_CODE_CHILD_SESSION -u CLAUDE_CODE_SKIP_PROMPT_HISTORY -u CLAUDE_JOB_DIR -u SESSION_KIND HERDR_RESUME_FLAGS="--model $model --effort $effort --remote-control" HERDR_RESUME_ROLE="$role" \
  claude --session-id "$sid" -n "$name" --model "$model" --effort "$effort" "${first[@]}" --remote-control) || exit 1
T=$(printf '%s' "$J" | jq -er .address) || { echo "clio-start: no address in: $J" >&2; exit 1; }
bun -e "import('$HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts').then(m => process.exit(m.keepThreadInTab('$T', '$name') ? 0 : 1))" \
  || { echo "clio-start: $T runs in hc but got no herdr tab, retry: bun $HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts $T '$name'" >&2; exit 1; }
(( $#first )) && next='its first prompt sent' || next='type your first message there'
echo "$name is open in herdr as $T on session $sid: $next"
