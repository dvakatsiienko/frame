#!/bin/zsh
# brings a dead 🪼 tilde back on its own session, in its own herdr tab (FRM-368), clio-revive.sh's twin: the launch repeats
# tilde-start.sh's line plus --resume, its model and effort read off the dead thread's last request, since any difference
# rewrites the whole history uncached (FRM-575)
setopt err_return no_unset pipe_fail
[[ $# -eq 0 ]] || { echo 'usage: tilde-revive' >&2; exit 2; }
name='🪼 tilde' short=tilde role=tilde

live=$(x thread list --json | jq -r --arg r "$role" '.data.threads[] | select(.role == $r and .pid != null) | .pid')
[[ -z "$live" ]] || { echo "tilde-revive: «$name» is alive (pid $live), nothing to revive" >&2; exit 1; }

needle="\"customTitle\":$(jq -n --arg n "$name" '$n')"
transcript=''
for f in $(ls -t ~/.claude/projects/-Users-dima-frame--tilde/*.jsonl 2>/dev/null); do
  grep -qF "$needle" "$f" && { transcript=$f; break; }
done
[[ -n "$transcript" ]] || { echo "tilde-revive: no transcript of «$name» in ~/.claude/projects/-Users-dima-frame--tilde" >&2; exit 1; }

sid=${transcript:t:r}
params=$(jq -c 'select(.type == "api-request") | .params | {model, effort: (.output_config.effort // .effort)}' "$transcript" | tail -n 1)
model=$(jq -r '.model // empty' <<<"$params"); model=${model:-claude-opus-5-5}
effort=$(jq -r '.effort // empty' <<<"$params"); effort=${effort:-medium}
for f in ~/.claude/sessions/*.json(N); do
  pid=$(jq -r --arg s "$sid" 'select(.sessionId == $s) | .pid // empty' "$f" 2>/dev/null)
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null && { echo "tilde-revive: «$name» is alive on its session (pid $pid), nothing to revive" >&2; exit 1; }
done

J=$(hc run --bg --no-parent --no-notify --keep --json --name "$short" --label "seat=$short" --cwd ~/frame/_tilde -- \
  env HERDR_RESUME_FLAGS="--model $model --effort $effort --remote-control" HERDR_RESUME_ROLE="$role" \
  claude --resume "$sid" -n "$name" --model "$model" --effort "$effort" --remote-control) || exit 1
T=$(printf '%s' "$J" | jq -er .address) || { echo "tilde-revive: no address in: $J" >&2; exit 1; }
for _ in {1..30}; do
  jq -e --arg s "$sid" 'select(.sessionId == $s)' /dev/null ~/.claude/sessions/*.json(N) >/dev/null 2>&1 && break
  sleep 1
done
env -u HC_TERMINAL_ID x brief summon --apply --role "$role" --session "$sid" >/dev/null \
  || { echo "tilde-revive: «$name» is back as $T but has no record: x brief summon --apply --role $role --session $sid" >&2; exit 1; }
bun -e "import('$HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts').then(m => process.exit(m.keepThreadInTab('$T', '$name') ? 0 : 1))" \
  || { echo "tilde-revive: $T runs in hc but got no herdr tab, retry: bun $HOME/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts $T '$name'" >&2; exit 1; }
echo "«$name» is back in herdr as $T on session $sid ($model, $effort): type your next message there"
