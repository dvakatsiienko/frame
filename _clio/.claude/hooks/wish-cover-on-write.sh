#!/bin/bash
# a .scratch spec or -proposal write that carries «wish: PK-N» or «wish: FRM-N» runs wish-cover and hands a red back to the session; a red, a missing wish line or a failed run blocks the write; a section that is not red and leaves out a wish stamped in the last 7 days gets a note, never a block
set -uo pipefail
event="$(cat)"
watched() {
	case "$1" in
	*/.scratch/*/spec.md | */.scratch/spec.md | */.scratch/*proposal*.md | */.scratch/*review*.md | */.scratch/*brief*.md | */scratchpad/*brief*.md) return 0 ;;
	*) return 1 ;;
	esac
}
# a Bash write (a heredoc, sd, cp) names its target in the command: every watched path in it is checked
if [ "$(jq -r '.tool_name // ""' <<<"$event")" = "Bash" ]; then
	cmd="$(jq -r '.tool_input.command // ""' <<<"$event")"
	cwd="$(jq -r '.cwd // ""' <<<"$event")"
	for tok in $(grep -oE "[^ \"'<>|;&]*\.md" <<<"$cmd" | sort -u); do
		case "$tok" in /*) f="$tok" ;; "~"/*) f="$HOME/${tok#\~/}" ;; *) f="$cwd/$tok" ;; esac
		watched "$f" && [ -f "$f" ] || continue
		# a command that only names a spec (a read, a spawn argv) leaves its mtime old
		[ $(($(date +%s) - $(stat -f %m "$f"))) -le 10 ] || continue
		out="$(jq -n --arg f "$f" '{tool_name: "Write", tool_input: {file_path: $f}}' | "$0")"
		[ -n "$out" ] && { echo "$out"; exit 0; }
	done
	exit 0
fi
file="$(jq -r '.tool_input.file_path // ""' <<<"$event")"
watched "$file" || exit 0
[ -f "$file" ] || { jq -n --arg msg "wish-cover: $file not found, skipped" '{systemMessage: $msg}'; exit 0; }
# a wish line is «wish: FRM-N», or its linked form «wish: [FRM-N](url)»
idline='^wish: *\[?(PK|FRM|BYT)-[0-9]+'
if ! head -n 10 "$file" | grep -qiE "$idline"; then
	# `none` stands only while no «wish: <id>» line exists anywhere in the file; a later chunk section still runs the loop below
	if head -n 10 "$file" | grep -qiE '^wish: *none *$'; then
		grep -qiE "$idline" "$file" || exit 0
	else
		jq -n --arg reason "wish-cover: $file has no wish line in its first 10 lines — add \`wish: PK-N\` (or FRM-N, BYT-N), or \`wish: none\` when no wish of dima's stands behind it" '{decision: "block", reason: $reason}'
		exit 0
	fi
fi
command -v bun >/dev/null || { jq -n '{systemMessage: "wish-cover: bun missing, skipped"}'; exit 0; }
# a lane spec holds a wish line per chunk section: every id in the file is checked against its own section
reds=""
notes=""
sections="$(mktemp -d "${TMPDIR:-/tmp}/wish-cover.XXXXXX")"
trap 'rm -rf "$sections"' EXIT
# the lines above the first wish line join the first section
awk -v d="$sections" '
	/^[Ww]ish: *\[?(PK|FRM|BYT|pk|frm|byt)-[0-9]+/ { match($0, /[A-Za-z]+-[0-9]+/); cur = toupper(substr($0, RSTART, RLENGTH)) }
	cur == "" { pre = pre $0 "\n"; next }
	{ if (pre != "") { printf "%s", pre >> (d "/" cur ".md"); pre = "" } print >> (d "/" cur ".md") }
' "$file"
for id in $(grep -iE "$idline" "$file" | grep -iEo '(PK|FRM|BYT)-[0-9]+' | tr a-z A-Z | sort -u); do
	# an id named beside another on one wish line has no section of its own: the whole file is its draft
	draft="$sections/$id.md"
	[ -f "$draft" ] || draft="$file"
	cover="$(dirname "$0")/../../script/wish-cover.ts"
	if out="$(bun "$cover" "$id" "$draft" 2>&1)"; then
		# not red: a recent wish (7 days) the draft neither cites nor settles is flagged, never blocked
		late="$(bun "$cover" "$id" --since "$(date -v-7d +%F 2>/dev/null || date -d '7 days ago' +%F)" "$draft" 2>/dev/null)"
		[ -z "$late" ] || notes+="wish-cover: $id $late. name each left-out wish in the spec's out or tell dima"$'\n'
		continue
	else
		code=$?
		# 3: the wish moved to another home, not re-checked here
		[ $code -ne 3 ] || { notes+="wish-cover: $out"$'\n'; continue; }
		# a crash exits 1 too, and prints no ✗ line
		{ [ $code -eq 1 ] && grep -q '^✗' <<<"$out"; } || { jq -n --arg reason "wish-cover: could not run for $id on $file — ${out}" '{decision: "block", reason: $reason}'; exit 0; }
	fi
	reds+="$(grep '^✗' <<<"$out")"$'\n'
done
# a red blocks exactly as before and wins over the notes
if [ -z "${reds//$'\n'/}" ]; then
	[ -z "$notes" ] || jq -n --arg note "${notes%$'\n'}" '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $note}}'
	exit 0
fi
jq -n --arg reason "wish-cover is red on $file — copy the wish's words verbatim: $reds" '{decision: "block", reason: $reason}'
