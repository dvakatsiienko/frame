#!/usr/bin/env bash
# SessionStart:compact — re-prints clio's last reply that carried a ⏳ block, verbatim from the
# transcript: an auto-compact cannot be steered, and its summary dropped open asks twice (2026-10-08).
set -u
t=$(jq -r '.transcript_path // empty' 2>/dev/null)
# a lane past its round cap: its stop survives this compact, read from the mod's shelf store (FRM-504); only a lane that still
# runs is named (FRM-729): its card has no end, parked included, or its codie is a live session
shelf="$HOME/.claude/shelf"
s="$shelf/fleet/lane-rounds.json"
live=$(for f in "$HOME"/.claude/sessions/*.json; do
  [ -r "$f" ] && jq -r 'select(.pid) | "\(.pid) \(.sessionId)"' "$f" 2>/dev/null
done | while read -r pid sid; do kill -0 "$pid" 2>/dev/null && echo "$sid"; done)
[ -r "$s" ] && jq -r --arg live "$live" \
  --slurpfile lanes <(cat "$shelf/fleet/lanes.json" 2>/dev/null) --slurpfile threads <(cat "$shelf/fleet/threads.json" 2>/dev/null) '
  ($live | split("\n")) as $up
  | [$threads[0] | (.threads? // .) | .[]? | select(type == "object" and .role == "codie")] as $codies
  | [$lanes[0].lanes[]? | select(.endedAt | not)] as $cards
  | ([$cards[] | .plan // empty | capture("/lanes/(?<l>[^/]+)/").l]
    + [$cards[] | select(.plan | not) | .linkedIds.codie as $c | $codies[] | select(.sessionId == $c) | .lane]
    + [$codies[] | select(.sessionId as $c | $up | index($c)) | .lane]) as $running
  | .rounds | to_entries[]? | ((.value.count? // 0) - (.value.clean? // 0)) as $open
  | select($open >= 3) | select((.key | split(" | ")[0]) as $l | $running | index($l))
  | "📌 \(.key): \($open) open rounds, at or past the cap of 3"' "$s" 2>/dev/null
[ -r "$t" ] || exit 0
last=$(jq -r 'select(.type=="assistant") | .message.content[]? | select(.type=="text") | .text | @json' "$t" 2>/dev/null \
  | grep -F '⏳ waiting on your word' | tail -1 | jq -r .)
[ -n "$last" ] || exit 0
echo "📌 your last reply before the compaction, verbatim — its ⏳ asks are still open unless dima answered them after it:"
printf '%s\n' "$last" | tail -c 6000
