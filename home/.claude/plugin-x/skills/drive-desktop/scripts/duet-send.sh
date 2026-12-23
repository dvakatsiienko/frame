#!/bin/sh
# sends one message into Claude Duet's chat, proven: the text is read back in the field before Send, the field is empty after.
# usage: printf '%s' "$text" | duet-send.sh [channel]   with a channel it sends only when that one is open; exit 0 sent · 2 field not empty (dima typing) · 3 text never landed · 4 still in the field after Send · 5 no chat field on screen
set -eu
S="duet-send-$$"
APP='Claude Duet'
text=$(cat)
# an empty field can read back as one space, and typed text then keeps it in front
# a channel's field reads «Message #<word joiner>lookout», the plain chat's «Message Claude Duet»
channel=${1:-}
head=$(printf '%s' "$text" | head -c 40)

field() {
    agent-desktop find --app "$APP" --role textfield --session "$S" | jq -c --arg channel "$channel" '
        [.data.matches[] | select((.name // "" | gsub("\u2060"; "")) == (if $channel == "" then "Message Claude Duet" else "Message #" + $channel end))][0]
        | {ref: .ref_id, value: (.value // "" | sub("^\\s+"; ""))}'
}

f=$(field)
[ "$(printf '%s' "$f" | jq -r .ref)" != null ] || { echo "duet-send: Duet's ${channel:+#$channel }chat field is not on screen (window closed or another view)" >&2; exit 5; }
[ -z "$(printf '%s' "$f" | jq -r .value)" ] || { echo "duet-send: the field holds text already, dima may be typing" >&2; exit 2; }

landed=no
for try in 1 2; do
    ref=$(printf '%s' "$f" | jq -r .ref)
    printf '%s' "$text" | agent-desktop type "$ref" --stdin --session "$S" >/dev/null
    f=$(field)
    case "$(printf '%s' "$f" | jq -r .value)" in
    "$head"*) landed=yes; break ;;
    esac
    echo "duet-send: try $try typed nothing readable, retrying" >&2
done
[ "$landed" = yes ] || { echo "duet-send: the text never landed in the field" >&2; exit 3; }

send=$(agent-desktop find --app "$APP" --role button --name Send --session "$S" | jq -r '[.data.matches[] | select(.name == "Send")][0].ref_id')
agent-desktop click "$send" --session "$S" >/dev/null
sleep 2
[ -z "$(field | jq -r .value)" ] || { echo "duet-send: the text is still in the field after Send" >&2; exit 4; }
echo "duet-send: sent, read back before Send and gone from the field after"
