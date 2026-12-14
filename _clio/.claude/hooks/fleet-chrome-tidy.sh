#!/bin/bash
# PostToolUse on Bash: after a call that drives the fleet Chrome (port 9333), keep exactly one blank tab, so dima sees
# only the pages in work (dima, 2 Dec: «automate it so your chrome profile is always clean»); once only blanks are left the
# read is over and they all close, which quits the Chrome, so no window of ours sits on his screen (dima, 14 Dec, his o1)
port=9333
jq -e --arg p "$port" '.tool_input.command // "" | contains($p)' >/dev/null 2>&1 || exit 0
pages=$(curl -sf --max-time 3 "http://127.0.0.1:$port/json/list") || exit 0
blanks=$(jq -r '[.[] | select(.type == "page")] as $all | [$all[] | select(.url == "about:blank" or .url == "chrome://newtab/")] as $b | if ($b | length) == ($all | length) then $b[].id else $b[1:][].id end' <<<"$pages")
for id in $blanks; do curl -sf --max-time 3 "http://127.0.0.1:$port/json/close/$id" >/dev/null; done
exit 0
