#!/bin/bash
# index-run <command…> — runs a pre-commit gate against what the commit holds: a temp copy of the index,
# so a peer session's half-done edit in the shared checkout never blocks another session's commit.
# git exports GIT_INDEX_FILE to a hook, so a pathspec commit's temp index is the one copied.
# node_modules entries are symlinked from the tree, workspace packages to their copy; the mods' ignored
# tsconfig and engine types are copied in. the copy holds git-crypt ciphertext, and a peer's unstaged edit never reaches it.
# the copy's git sees exactly the commit: its gitfile points at a private admin dir beside it (the real objects and refs
# through commondir, HEAD detached at the current commit, a byte copy of the hook's index), so a peer's staged file
# never shows to a test's `git ls-files`, and no worktree is registered. a gate only reads through it.
set -euo pipefail
# a failed step names itself: under set -e it exited 1 with no word, and x lane commit's go step read «red» with nothing above
trap 'echo "index-run: line $LINENO failed: $BASH_COMMAND" >&2' ERR
repo=$(git rev-parse --show-toplevel)
# checkout-index -a copies only the cwd's subtree, so a gate started in x/go got a copy of x/ alone
cd "$repo"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/index-run.XXXXXX")
# the copy is ~21 MB a gate, three gates a commit: it is deleted, never trashed (dima, 2026-10-10)
trap 'rm -rf "$tmp"' EXIT
copy=$tmp/tree admin=$tmp/git
mkdir "$copy" "$admin"

# git-crypt files stay ciphertext, as on the ci runner: no plaintext secret lands in a temp dir or the Trash
git -c filter.git-crypt.smudge=cat -c filter.git-crypt.required=false checkout-index -a --prefix="$copy/"
git rev-parse --path-format=absolute --git-common-dir >"$admin/commondir"
git rev-parse HEAD >"$admin/HEAD"
# the copy's HEAD is detached, so a gate that depends on the branch reads it here
INDEX_RUN_BRANCH=$(git symbolic-ref --short -q HEAD || true)
export INDEX_RUN_BRANCH
# --git-path index names the hook's GIT_INDEX_FILE when git set one, the real index otherwise
cp "$(git rev-parse --path-format=absolute --git-path index)" "$admin/index"
echo "gitdir: $admin" >"$copy/.git"

# a workspace package resolves to its copy, so a peer's edit in one never reaches the gate through a link
link() {
    local target
    target=$(realpath "$1")
    case $target in
    "$repo"/node_modules/* | "$repo"/*/node_modules/* | "$repo"/*/*/node_modules/*) ln -s "$1" "$2" ;;
    "$repo"/*) ln -s "$copy/${target#"$repo"/}" "$2" ;;
    *) ln -s "$1" "$2" ;;
    esac
}
for dir in . $(jq -r '.workspaces // [] | .[]' "$repo/package.json"); do
    # a real dir of links: a workspace run refuses a node_modules that is itself a symlink
    [ -d "$repo/$dir/node_modules" ] && [ -d "$copy/$dir" ] || continue
    mkdir "$copy/$dir/node_modules"
    for entry in "$repo/$dir/node_modules"/* "$repo/$dir/node_modules"/.[!.]*; do
        name=${entry##*/}
        [ -e "$entry" ] || continue
        if [[ $name == @* ]] && [ -d "$entry" ] && [ ! -L "$entry" ]; then
            mkdir "$copy/$dir/node_modules/$name"
            for scoped in "$entry"/*; do link "$scoped" "$copy/$dir/node_modules/$name/"; done
        else
            link "$entry" "$copy/$dir/node_modules/"
        fi
    done
done
# the engine types come from the main checkout: live engines rewrite them there at each reload, while a worktree keeps the
# copy its seed made, so a wing's tree once typechecked against 2.1.317 and refused today's props
main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
(cd "$main" && git ls-files --others --ignored --exclude-standard --directory -- 'home/.claude/plugin-x/mods/*/tsconfig.json' 'home/.claude/plugin-x/mods/*/.claude-plugin/types/') |
    while read -r path; do
        if [ -e "$copy/$(dirname "$path")" ]; then cp -R "$main/${path%/}" "$copy/${path%/}"; fi
    done

cd "$copy"
# one row a gate in gate-steps.log, read by docs/test-drive/gate-speed.md. only git exports GIT_EXEC_PATH, and only a commit's hook
# has an index beside it: a push hook has none, x's own gate runs have no git above them, and cc sets GIT_EDITOR in every shell
step_source=other
[ -n "${GIT_EXEC_PATH:-}" ] && [ -n "${GIT_INDEX_FILE:-}" ] && step_source=commit
export INDEX_RUN_SOURCE=$step_source
step_head=$(git rev-parse --short HEAD)
# a hook exports GIT_DIR and friends: inherited, a fixture's `git init` and `git config` write the real repo (core.bare, 2026-11-06)
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)
step_start=$(date +%FT%T%z)
step_load=$(uptime | sed -E 's/.*load averages?: *([0-9.]+).*/\1/')
step_code=0
# user + sys in the row's last column, only for a run the suite marks whole; bash's own count of its children, no spawn, and a $(times) would read a fresh subshell's zeros
children_ms() {
    local user sys total=0 value minutes seconds
    times >"$tmp/times"
    {
        read -r _
        read -r user sys
    } <"$tmp/times"
    for value in "$user" "$sys"; do
        minutes=${value%%m*} seconds=${value#*m}
        seconds=${seconds%s}
        seconds=${seconds/,/.}
        total=$((total + 10#$minutes * 60000 + 10#${seconds%.*} * 1000 + 10#${seconds#*.}))
    done
    step_ms=$total
}
export INDEX_RUN_WHOLE_MARK=$tmp/whole
children_ms
step_before=$step_ms
"$@" || step_code=$?
children_ms
step_cpu=-
if [ -e "$INDEX_RUN_WHOLE_MARK" ]; then
    step_used=$((step_ms - step_before))
    step_cpu=$((step_used / 1000)).$((step_used % 1000 / 100))
fi
# the one config line that stops git in every tree: a gate that set it goes red and it goes back (core.bare, 2026-11-06)
if [ "$(git config --local core.bare)" = true ]; then
    git config --local core.bare false
    echo "index-run: a gate in this commit set core.bare=true in the shared repo, put back; seen after: $*" >&2
    step_code=1
fi
# a nested run under vitest is a fixture, not a gate
if [ -z "${VITEST:-}" ]; then
    step_state=${X_STATE:-$HOME/.local/state/x}
    mkdir -p "$step_state"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$step_start" "$step_load" "$step_source" "$INDEX_RUN_BRANCH" "$step_head" "$SECONDS" "$step_code" "$*" "$step_cpu" >>"$step_state/gate-steps.log"
fi
exit "$step_code"
