#!/bin/zsh
# fl ats game <start|stop|restart>: drives Against the Storm through highball and prints each step with its result.
# highball's own running.json lists the game for a moment after its process dies, and a play then meets
# «already running»: start plays the moment both are clear, checked every 0.1 s.
set -uo pipefail
zmodload zsh/datetime
id=steam:1336490
exe='Against the Storm.exe'
running=~/Library/Application\ Support/Highball/running.json
t0=$EPOCHREALTIME

gray=$'\e[90m' off=$'\e[0m'
step() { print -r -- "$1 $2${3:+ $gray$3$off}"; }
took() { printf '%.1f s' $(( EPOCHREALTIME - t0 )); }
up() { pgrep -qf $exe; }
listed() { [[ -f $running && $(jq -r --arg id $id '.games | index($id)' $running 2>/dev/null) != null ]]; }

# wait_for <seconds> <test…>: true once the test passes, false when the time runs out
wait_for() {
  local n=$(( $1 * 10 )); shift
  repeat $n; do "$@" && return 0; sleep 0.1; done
  "$@"
}
gone() { ! up; }
free() { ! up && ! listed; }

# highball itself, its own output dimmed and indented under the step
hb() {
  local out rc
  out=$(highball "$@" 2>&1); rc=$?
  [[ -n $out ]] && print -r -- "$out" | sed "s/^/   $gray│ /; s/\$/$off/"
  (( rc == 0 )) || step '❌' "highball $1 failed" "exit $rc"
  return $rc
}

stop() {
  if up; then step '⏹️ ' 'stopping the game'; else step '💤' 'game not running' "closing Steam and highball's environments"; fi
  hb quit --keep-app || return
  wait_for 30 gone || { step '⚠️ ' 'game still running after 30 s'; return 1; }
  step '✅' 'stopped' "$(took)"
}

start() {
  up && { step '🎮' 'already running' 'nothing to do'; return 0; }
  if listed; then
    step '🧹' 'waiting for highball to let go of the last run'
    wait_for 15 free || { hb quit --keep-app; wait_for 30 free; } || { step '⚠️ ' 'highball still lists the game' 'quit highball, then try again'; return 1; }
  fi
  step '▶️ ' 'launching Against the Storm' 'through highball'
  hb play $id || return
  step '⏳' 'waiting for the game process'
  wait_for 120 up || { step '⚠️ ' 'no game process after 2 min' 'check the highball window'; return 1; }
  step '✅' 'game running' "pid $(pgrep -f $exe | head -1), $(took)"
}

restart() {
  stop && start
}

case ${1:-} in
  start|stop|restart) step '🌪️ ' "against the storm: $1"; $1 ;;
  *) print -u2 'usage: fl-ats-game.sh start|stop|restart'; exit 2 ;;
esac
