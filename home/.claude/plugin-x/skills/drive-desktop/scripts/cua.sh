#!/bin/sh
# one Cua Driver call, its server started when none answers. usage: cua.sh <tool> '<json args>' [flags]; cua.sh stop
# embedded: it borrows the terminal's macOS grants and asks nothing (docs/test-drive/cua-driver.md)
set -eu
dir="$HOME/.local/state/cua-driver"
sock="$dir/s.sock"
export DO_NOT_TRACK=1
mkdir -p "$dir"
[ "${1:?a tool name}" = stop ] && exec cua-driver stop --socket "$sock"
if ! cua-driver status --socket "$sock" >/dev/null 2>&1; then
    # a server that died leaves its socket, and the next one refuses to start over it
    [ ! -S "$sock" ] || pgrep -f "cua-driver serve .*$sock" >/dev/null || rm -f "$sock"
    nohup cua-driver serve --embedded --no-overlay --no-permissions-gate --no-automation-prompts --socket "$sock" >"$dir/serve.log" 2>&1 &
    for _ in 1 2 3 4 5 6 7 8 9 10; do
        cua-driver status --socket "$sock" >/dev/null 2>&1 && break
        sleep 0.3
    done
fi
tool=$1
shift
exec cua-driver call "$tool" "$@" --socket "$sock"
