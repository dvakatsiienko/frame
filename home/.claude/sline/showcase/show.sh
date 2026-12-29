#!/bin/zsh
# sline on a clean stage, for render-svg.ts: a throwaway home + shallow clone, so no live stash
# or handoff leaks in. `show.sh stage` builds it, `show.sh ansi` writes each
# fixture state (fresh, mid, heavy) as raw ansi. then: bun render-svg.ts
stage=/tmp/sline-stage
bin=/Users/dima/.claude/sline/bin; dir=/Users/dima/.claude/sline/showcase
if [[ $1 == stage ]]; then
  rm -rf $stage && mkdir -p $stage/.claude/shelf/handoffs $stage/.claude/sline
  git clone -q --depth 1 file:///Users/dima/frame $stage/frame
  # pin the model emoji to 🔮 (pool index 48), stamped fresh so it does not rotate mid-clip
  printf '{"current_index":48,"last_update_time":%s}' "$(date +%s)" > $stage/.claude/sline/sline-state.json
  exit
fi
# `show.sh ansi` writes each state's raw sline output to $stage/sN.ansi for render-svg.ts
export HOME=$stage
cd $stage/frame
i=0
for f in $dir/s{0,1,2}.json; do
  # a reset time in the past draws an empty bar, so both are set from now
  sed "s#/Users/dima/frame#$stage/frame#g" $f | jq '.rate_limits.five_hour.resets_at = (now + 8000 | floor) | .rate_limits.seven_day.resets_at = (now + 300000 | floor)' | FORCE_HYPERLINK=0 $bin > $stage/s$i.ansi; i=$((i+1))
done
