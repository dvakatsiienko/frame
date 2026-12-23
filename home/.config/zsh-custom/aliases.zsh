# Delete all built-in aliases
unalias -m '*'

# system
alias _=sudo
alias -- -='cd -'
alias -g ...=../..
alias -g ....=../../..
alias -g .....=../../../..
alias -g ......=../../../../..
alias 1='cd -1'
alias 2='cd -2'
alias 3='cd -3'
alias 4='cd -4'
alias 5='cd -5'
alias 6='cd -6'
alias 7='cd -7'
alias 8='cd -8'
alias 9='cd -9'
alias kk='kill -9'
alias rmx='trash'
alias snd='sounds-toggle'                       # claude code's sounds, on or off; herdr's settings show the same switch
alias fpson='/bin/launchctl setenv MTL_HUD_ENABLED 1'   # metal fps overlay in games, on
alias fpsoff='/bin/launchctl setenv MTL_HUD_ENABLED 0'  # …and off

# shell + editor
alias rezsh='exec zsh'
alias ezsh='nvim ~/frame/home/.zshrc'                # ~/.zshrc is a stub that sources this
alias erex='nvim ~/frame/home/.config/rex/init.lua'
alias ealiases='nvim ~/.config/zsh-custom/aliases.zsh'
alias evim='nvim ~/.vimrc'
alias code='cursor'                           # the vscode cask's /opt/homebrew/bin/code shadows cursor's on PATH

# git vibe — dima's hands; the words mirror ~/.claude/rules/fleet-vibe.md (a test keeps them in sync)
alias grab='git add .'
alias mana='git commit'                     # commit, editor opens
alias vibe='git commit -m'
alias vibetune='git commit --amend'
alias slay='git push'
alias slayer='git push --force'             # raw force, overwrites whatever is there
alias yolo='git push --force-with-lease'    # force, but refuses if the remote moved since your last fetch
alias sup='git sup'
alias warp='git switch'                     # jump to an existing branch
alias spawn='git switch -c'                 # create a branch and jump to it
alias loot='git pull'
alias scout='gprune -d'                      # fetch --prune, then drop every branch github already merged — worktree included
alias onward='git rebase --continue'
alias oops='git reset --soft HEAD~1'        # undo the last commit, keep the changes staged
alias lore='git --no-pager lg -20'          # the story so far: git lg, last 20, no pager
alias peek='git diff'                       # unstaged changes: what you edited but did not grab yet
alias peeked='git diff --staged'            # staged changes: what the next commit will contain
alias camp='git worktree add'
alias decamp='x lane decamp'
alias reforge='git rebase -i $(git merge-base HEAD main)'  # rewrite every commit of this branch since it left main

# git — only the shortcuts with no vibe word above and no better git alias below.
# the recipes (lg, ship, standup, br, vs, who) live in .gitconfig [alias] instead,
# where scripts, other shells and agents reach them too.
alias gca='git commit -a -m'   # stage every tracked change and commit, one move
alias gsw='git switch'
alias gswb='git switch -c'
alias gp='git push'
alias gpf='git push --force'
alias gpl='git pull'
alias gcl='git clone'
alias gba='git br'
alias gbD='git branch -D'
alias grh='git reset --hard' # destructive: throws away every uncommitted change
alias gwl='git worktree list'

# package managers
alias tb='turbo'

alias pn='pnpm'
alias pna='pnpm add'
alias pnar='pnpm add -r'
alias pni='pnpm install'
alias pno='pnpm outdated'
alias pnor='pnpm outdated -r'
alias pnup='pnpm update --latest'
alias pnun='pnpm uninstall'
alias pnx='pnpm dlx'
alias pnt='pnpm typecheck'
alias pnd='pnpm dev'
alias pns='pnpm start'
alias pnb='pnpm build'

alias bn='bun'
alias bna='bun add'
alias bni='bun install'
alias bno='bun ~/frame/script/bun-outdated.ts'   # every workspace, folded; `bno -g` for globals
alias bnup='bun update --latest'
alias bnun='bun remove'
alias bnx='bun x'
alias bnt='bun typecheck'
alias bnd='bun dev'
alias bns='bun start'
alias bnb='bun run build'                          # `bun build` is bun's bundler, so build needs `run`
# no twin: pnar (bun add has no -r; add in the app's dir), pnor (bno is already every workspace)

# llms
alias cc='claude --remote-control "💻 cc"'
# a plain cc in its own herdr tab, kept (claude flags after the name): hc run alone starts it tabless, and a lost core or a reboot resumes it (FRM-730)
cc-herdr() {
  local t name=${2:-💻 cc}
  t=$(hc run --bg --no-parent --no-notify --keep --json --name "cc-$(date +%H%M%S)" --cwd "${1:-$HOME/frame}" -- \
    env HERDR_RESUME_FLAGS='--remote-control' claude -n "$name" --remote-control "$name" "${@:3}" | jq -er .address) || { echo "cc-herdr: hc run gave no terminal" >&2; return 1; }
  bun ~/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts "$t" "$name" >/dev/null \
    || { echo "cc-herdr: $t runs but got no herdr tab" >&2; return 1; }
  echo "$name is open in herdr as $t"
}
alias cc-lean='(cd "$(mktemp -d)" && claude --safe-mode --strict-mcp-config)'
alias clio='cd ~/frame/_clio && claude -n "🦉 clio" --remote-control "🦉 clio"'
alias clio-herdr='~/frame/_clio/script/clio-start.sh'   # clio in a herdr tab, no first message
alias clio-list='~/frame/_clio/.claude/hooks/boot-prefetch.sh'
alias clio-revive='~/frame/_clio/script/clio-revive.sh'   # a dead clio thread back in its own tab: clio-revive main | wing <N>
# summon a thread: who (c clio, k cc, l a lean cc: no memory, plugins, hooks or mcp, t tilde, always in herdr), then where (t this terminal, h a herdr tab), one key each; `smn c h` skips both; a cc takes a name and a folder, `smn k h '🔥 firelink' ~/projects/bytes` (a herdr tab starts in ~/frame, this terminal where you are); a lean takes a folder, a temp one by default
smn() {
  local who=$1 where=$2 name=${3:-💻 cc} dir=$4
  [[ -n $who ]] || { print -n '🔮 summon  c 🦉 clio · k 💻 cc · l 🫧 lean · t 🪼 tilde  › '; read -k1 who; print; }
  [[ $who == t ]] && where=h
  [[ -n $where ]] || { print -n '   where   t terminal · h herdr  › '; read -k1 where; print; }
  [[ $who == k && -z $3 ]] && { local typed; print -n '   name    enter keeps 💻 cc  › '; read -r typed; [[ -n $typed ]] && name=$typed; }
  local home_dir=$PWD label; [[ $where == h ]] && home_dir=$HOME/frame
  label=${home_dir/#$HOME/~}; [[ $who == l ]] && { home_dir=$(mktemp -d); label='a temp folder'; }
  [[ $who == [kl] && -z $3 && -z $dir ]] && { print -n "   folder  enter keeps $label  › "; read -r dir; }
  dir=${${dir:-$home_dir}/#\~/$HOME}
  [[ -d $dir ]] || { print "smn: no folder «$dir»" >&2; return 1; }
  case "$who$where" in
    ct) clio ;;
    ch) clio-herdr ;;
    kt) (cd "$dir" && claude -n "$name" --remote-control "$name") ;;
    kh) cc-herdr "${dir:A}" "$name" ;;
    lt) (cd "$dir" && claude --safe-mode --strict-mcp-config) ;;
    lh) cc-herdr "${dir:A}" '🫧 lean' --safe-mode --strict-mcp-config ;;
    th) ~/frame/_tilde/script/tilde-start.sh ;;
    *) print "smn: «$who $where» — who is c, k, l or t, where is t or h" >&2; return 1 ;;
  esac
}
alias hk='bun --cwd ~/frame --silent hotkeys:top'   # which chords + apps i actually use
alias pk='BACKLOG_CWD=~/frame/_clio backlog'   # clio's pocket (Backlog.md): pk board, pk search <word>

# games
# fl — the game tools, one key each like smn: `fl` asks, `fl a r i` or `fl ats recipes import` runs straight; a line the wizard built joins history, so ↑ enter repeats it
fl() {
  local f=$(mktemp "${TMPDIR:-/tmp}/fl.XXXX")
  FL_LINE_FILE=$f ~/frame/home/.claude/plugin-x/skills/firelink/scripts/fl.sh "$@"
  local rc=$?
  [[ -s $f ]] && print -s -- "$(<$f)"
  command rm -f -- "$f"
  return $rc
}
