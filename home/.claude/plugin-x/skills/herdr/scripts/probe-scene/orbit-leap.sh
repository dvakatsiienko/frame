#!/bin/zsh
# orbit's leap in the probe window: orbit empty, then one made-up ask fired while it runs. the asks live in the scene
# home (~/.cache/herdr-probe/scene, plant.py); wrap.py points the probe's orbit there, so his own ~/.claude/shelf is
# never read or written.
# usage: orbit-leap.sh <layout.json> <out dir>   shots at 0 asks and six as the first one lands
#        orbit-leap.sh <layout.json> --watch     no shots: 5 s at 0 asks, the ask, 20 s held up for his eyes, closed
setopt err_return pipe_fail
HERE=${0:A:h}; P=$HERE/../probe-window.ts
layout=${1:?usage: orbit-leap.sh <layout.json> <out dir> | --watch}; out=${2:?usage: orbit-leap.sh <layout.json> <out dir> | --watch}
trap 'bun $P close >/dev/null 2>&1' EXIT
python3 -I $HERE/plant.py empty >/dev/null
bun $P launch --layout $layout --mods x-herdr-orbit >/dev/null
python3 -I $HERE/wrap.py x-herdr-orbit 0 >/dev/null
if [[ $out == --watch ]]; then
  sleep 5
  python3 -I $HERE/plant.py asks1 >/dev/null
  sleep 20
  bun $P status | jq -c .errors
  exit 0
fi
mkdir -p $out
sleep 7
bun $P shot $out/leap-0-asks.png >/dev/null
python3 -I $HERE/plant.py asks1 >/dev/null
for i in 1 2 3 4 5 6; do bun $P shot $out/leap-1-ask-$i.png >/dev/null; done
bun $P status | jq -c .errors
echo $out
