#!/bin/zsh
# fl — dima's game tools behind one door: `fl` asks game, tool, action one key each; `fl a r i` and `fl ats recipes import` run straight.
# a new game is one block in `pick` and one in `run`. the `fl` shell function in aliases.zsh adds the resolved line to history (FL_LINE_FILE).
set -euo pipefail
here=${0:A:h}
words=()

# ask «title  k 🎮 word · …» and read one key, or take the next arg as a key or a word; sets $choice to the word
pick() {
  local title=$1; shift
  local -a opts=("$@") keys names
  local o
  for o in $opts; do keys+=(${o%%:*}); names+=(${${o#*:}%%:*}); done
  if (( ${#args} )); then
    local a=${args[1]}; shift args
    local i=${keys[(Ie)$a]}; (( i )) || i=${names[(Ie)$a]}
    (( i )) || { print -u2 -P "%F{red}fl: «$a» is not one of: ${(j:, :)names}%f"; exit 1; }
    choice=${names[i]}
  else
    asked=1
    local hint='' k
    for o in $opts; do hint+="%B%F{214}${o%%:*}%f%b ${${o#*:}#*:} ${${o#*:}%%:*} · "; done
    print -n -P "%F{244}${(mr:7:)title}%f ${hint% · }  › "
    read -k1 k </dev/tty; print
    local i=${keys[(Ie)$k]}
    (( i )) || { print -u2 -P "%F{red}fl: no «$k» here%f"; exit 1; }
    choice=${names[i]}
  fi
  words+=($choice)
}

args=("$@")
asked=0
pick '🔥 fl' 'a:ats:🌪️' 'v:vm:🖥️'
case $choice in
  ats)
    pick '  tool' 'g:game:🎮' 'r:recipes:📜' 'p:peek:💾'
    case $choice in
      game)
        pick '  do' 'r:restart:🔁' 's:start:▶️' 't:stop:⏹️'
        ats=steam:1336490
        case $choice in
          start) cmd=(highball play $ats) ;;
          stop) cmd=(highball quit --keep-app) ;;
          # highball's own running.json lists the game for a moment after its process dies, and a play then meets
          # «already running»: play the moment both are clear, checked every 0.1 s, 30 s at most
          restart) cmd=(zsh -c "highball quit --keep-app; r=~/Library/Application\ Support/Highball/running.json; for i in {1..300}; do pgrep -qf 'Against the Storm.exe' || [[ \$(jq -r '.games | index(\"$ats\")' \"\$r\") != null ]] || break; sleep 0.1; done; highball play $ats") ;;
        esac ;;
      recipes)
        pick '  do' 'e:export:📤' 'i:import:📥' 's:status:🔎' 'o:show:📋' 'r:restore:⏪'
        cmd=($here/fl-ats-recipes.py $choice) ;;
      peek) cmd=($here/fl-ats-peek-save.sh) ;;
    esac ;;
  vm)
    pick '  do' 's:start:🎮' 'u:update:⬆️'
    case $choice in
      start) cmd=($here/fl-steamac-play.sh) ;;
      update) cmd=($here/fl-steamac-update.sh) ;;
    esac ;;
esac

line="fl ${words[*]}${args:+ ${args[*]}}"
(( asked )) && print -P "%F{244}→ $line%f"
(( asked )) && [[ -n ${FL_LINE_FILE:-} ]] && print -r -- "$line" > "$FL_LINE_FILE"
exec $cmd $args
