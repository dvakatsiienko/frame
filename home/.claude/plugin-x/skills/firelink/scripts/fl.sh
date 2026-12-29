#!/bin/zsh
# fl — dima's game tools behind one door: `fl` asks game, tool, action one key each; `fl v s` and `fl vm start` run straight.
# a new game is one block in `pick` and one in `run`. the `fl` shell function in aliases.zsh adds the resolved line to history (FL_LINE_FILE).
set -euo pipefail
here=${0:A:h}
words=()

# ask «title, then options as key:word:emoji:what it does» and read one key, or take the next arg as a key or a word;
# sets $choice to the word. an asked menu folds into one path line once answered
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
    local pink=$'\e[38;5;212m' gray=$'\e[38;5;244m' bold=$'\e[1m' off=$'\e[0m' k i=0 wide=0 n
    for n in $names; do (( ${#n} > wide )) && wide=${#n}; done
    print -r -- "$pink┃$off $bold$title$off $gray${(j: › :)words}$off"
    for o in $opts; do
      local -a f=("${(@s.:.)o}")
      print -r -- "$pink┃$off   $bold$pink${f[1]}$off  ${f[3]} ${(r:wide:)f[2]}  $gray${f[4]}$off"
    done
    print -rn -- "$pink┃$off $gray a letter, esc leaves$off "
    while (( ! i )); do
      read -sk1 k </dev/tty
      [[ $k == $'\e' || $k == $'\n' ]] && { print; exit 0; }
      i=${keys[(Ie)$k]}
    done
    choice=${names[i]}
    print -n -- "\r\e[$(( ${#opts} + 1 ))A\e[J"
  fi
  words+=($choice)
}

args=("$@")
asked=0
pick '🔥 fl' 'v:vm:🎮:steam games in the vm'
case $choice in
  vm)
    pick '🔥 fl' 's:start:🚀:launch the vm' 'u:update:📥:update steamac'
    case $choice in
      start) cmd=($here/fl-steamac-play.sh) ;;
      update) cmd=($here/fl-steamac-update.sh) ;;
    esac ;;
esac

line="fl ${words[*]}${args:+ ${(q-)args}}"
(( asked )) && print -P "%F{244}→ $line%f"
(( asked )) && [[ -n ${FL_LINE_FILE:-} ]] && print -r -- "$line" > "$FL_LINE_FILE"
exec $cmd "${args[@]}"
