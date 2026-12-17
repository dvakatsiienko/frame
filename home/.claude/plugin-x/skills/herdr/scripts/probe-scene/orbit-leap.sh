#!/bin/zsh
# orbit's leap in the probe window: orbit empty, then one made-up ask fired while it runs, shot at 0 asks and as it leaps.
# the asks live in the scene home (~/.cache/herdr-probe/scene, plant.py); wrap.py points the probe's orbit there, so his
# own ~/.claude/shelf is never read or written. usage: orbit-leap.sh <layout.json> <out dir>
setopt err_return pipe_fail
HERE=${0:A:h}; P=$HERE/../probe-window.ts; out=${2:?usage: orbit-leap.sh <layout.json> <out dir>}
mkdir -p $out
python3 -I $HERE/plant.py empty >/dev/null
bun $P launch --layout ${1:?a layout} --mods x-herdr-orbit >/dev/null
python3 -I $HERE/wrap.py x-herdr-orbit 0 >/dev/null
sleep 7
bun $P shot $out/leap-0-asks.png >/dev/null
python3 -I $HERE/plant.py asks1 >/dev/null
for i in 1 2 3 4 5 6; do bun $P shot $out/leap-1-ask-$i.png >/dev/null; done
bun $P status | jq -c .errors
bun $P close >/dev/null
echo $out
