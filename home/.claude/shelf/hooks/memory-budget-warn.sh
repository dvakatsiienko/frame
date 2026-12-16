#!/usr/bin/env bash
# PostToolUse hook — warns the turn an edit pushes a budgeted memory file past its row in
# recipes/nurture-memory/scripts/memory-budgets.tsv, instead of the commit refusing it later.
# Silent on any file without a row; never fails the edit.
set -uo pipefail

# a Bash write (sd, a python replace) names its .md paths in the command: each is checked as an Edit's would be
input=$(cat)
cwd=$(jq -r '.cwd // empty' <<<"$input")
paths=$(jq -r '.tool_input.file_path // empty' <<<"$input")
if [ -z "$paths" ]; then
  paths=$(jq -r '.tool_input.command // empty' <<<"$input" | grep -oE "[^ \"'=]+\.md\b" | sort -u)
fi

msgs=()
while IFS= read -r path; do
  [ -n "$path" ] || continue
  case "$path" in "~/"*) path="$HOME/${path#\~/}" ;; /*) ;; *) path="$cwd/$path" ;; esac
  [ -f "$path" ] || continue
  root=$(git -C "$(dirname "$path")" rev-parse --show-toplevel 2>/dev/null) || continue
  tsv="$root/recipes/nurture-memory/scripts/memory-budgets.tsv"
  [ -f "$tsv" ] || continue
  real=$(cd "$(dirname "$path")" && pwd -P)/$(basename "$path")
  rel=${real#"$(cd "$root" && pwd -P)/"}
  budget=$(awk -F'\t' -v p="$rel" '$1 == p { print $2; exit }' "$tsv")
  [ -n "$budget" ] || continue
  size=$(wc -c <"$path" | tr -d ' ')
  [ "$size" -gt "$budget" ] || continue
  msgs+=("memory budget: $rel is $size B, $((size - budget)) B over its $budget B row — regroom it now (x:author-memory), or raise its row in memory-budgets.tsv with the reason; the commit gate refuses it as is")
done <<<"$paths"

[ ${#msgs[@]} -gt 0 ] || exit 0
jq -n --arg m "$(printf '%s\n' "${msgs[@]}")" '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $m}}'
