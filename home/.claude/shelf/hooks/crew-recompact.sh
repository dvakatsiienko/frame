#!/usr/bin/env bash
# SessionStart:compact — a crew member re-reads its contract after every compaction, and every thread meets what binds it and dima's
# lines since its last handoff (`x thread after-compaction`). claude code re-attaches loaded skills cut at 19,995 chars, and none at all
# when a resumed process compacts (probe 2026-09-30), so the contract comes back from disk. stdout lands in the compacted context, cut
# at 10,000 characters. any fault ends with exit 0 and says what was not read
set -u
input=$(cat)
transcript=$(jq -r '.transcript_path // empty' <<<"$input" 2>/dev/null)
session=$(jq -r '.session_id // empty' <<<"$input" 2>/dev/null)
[ -n "$session" ] || session=$(basename "${transcript:-none}" .jsonl)

# a crew member's opening prompt is the command; a later mention (clio talking about it) is not one
opening=$(head -40 "$transcript" 2>/dev/null | grep -m1 '"type":"user"')
skills=~/frame/home/.claude/plugin-x/skills
# read-both: coder and verifier are the skill ids before the 10-29 rename
for role in codie sixth-sense coder verifier designer cloud; do
  printf '%s' "$opening" | grep -q "<command-name>/x:crew-${role}</command-name>" || continue
  case $role in coder) role=codie ;; verifier) role=sixth-sense ;; esac
  case $role in sixth-sense) who="sixth sense" ;; designer) who="the designer" ;; cloud) who="a cloud session" ;; *) who=$role ;; esac
  files="${skills}/crew-${role}/SKILL.md"
  [ "$role" = codie ] && files="$files and ${skills}/crew-codie/how-you-work.md"
  echo "🛑 STOP — you are ${who} and this session was just compacted; your crew-${role} contract did not survive it whole. your NEXT tool call is Read ${files}, in full — no other tool, message, comment or reviewer request before it, even when the summary says what to do next. they bind as they did at spawn; then resume from the summary."
  echo
  break
done

# x gives up on the transcript after 5 s by itself; the alarm is for an x that never answers. from the main checkout: in a worktree the
# x on the path is that tree's own, older than this verb or half edited
said=$(cd ~/frame 2>/dev/null; perl -e 'alarm 15; exec @ARGV' x thread after-compaction "$session" --transcript "$transcript" --json 2>/dev/null | jq -r '.data.text // empty' 2>/dev/null)
if [ -n "$said" ]; then
  printf '%s\n' "$said"
else
  echo "⚠️ the limits that bind this seat and dima's lines since your last handoff were not read: x did not answer. the transcript: ${transcript:-not found}. search it for both before the next step."
fi
exit 0
