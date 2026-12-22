#!/bin/bash
# index-run [--stage | --same-path] <command…> — runs a pre-commit gate against what the commit holds: a temp copy of the index,
# so a peer session's half-done edit in the shared checkout never blocks another session's commit.
# --stage owns the one checkout a commit's gates share: it makes it, runs the command (a hook, or x's hold) with INDEX_RUN_STAGE naming
# it, and removes it at the end. each gate inside clones it, so a gate that writes changes no other's tree; a gate with no stage, or
# whose index holds another tree, checks out its own (FRM-741).
# --same-path gives the command the one path this checkout keeps for it, and the vitest cache kept beside it: vitest knows a cached module
# by its full path, so at a new path it read all ~640 modules again only to learn that no test is related (1.8 s of cpu against 0.6, FRM-741).
# a second run at the same time gets a path of its own, as without the flag.
# git exports GIT_INDEX_FILE to a hook, so a pathspec commit's temp index is the one copied.
# node_modules entries are symlinked from the tree, workspace packages to their copy; the mods' ignored
# tsconfig and engine types are copied in. the copy holds git-crypt ciphertext, and a peer's unstaged edit never reaches it.
# the copy's git sees exactly the commit: its gitfile points at a private admin dir beside it (the real objects and refs
# through commondir, HEAD detached at the current commit, a byte copy of the hook's index), so a peer's staged file
# never shows to a test's `git ls-files`, and no worktree is registered. a gate only reads through it.
set -euo pipefail
# a failed step names itself: under set -e it exited 1 with no word, and x lane commit's go step read «red» with nothing above
trap 'echo "index-run: line $LINENO failed: $BASH_COMMAND" >&2' ERR
is_stage=
is_same_path=
case ${1-} in
--stage) is_stage=1 ;;
--same-path) is_same_path=1 ;;
esac
[ -z "$is_stage$is_same_path" ] || shift
repo=$(git rev-parse --show-toplevel)
# checkout-index -a copies only the cwd's subtree, so a gate started in x/go got a copy of x/ alone
cd "$repo"
temp=${TMPDIR:-/tmp}
stage=${INDEX_RUN_STAGE:-}
# a run ended by a KILL leaves its dir: its name holds its pid, and the next commit's first run takes the dead ones away
if [ -z "$stage" ]; then
    for left in "$temp"/index-run.*.*; do
        pid=${left##*/index-run.} pid=${pid%%.*}
        case $pid in '' | *[!0-9]*) continue ;; esac
        # a sandboxed session may signal no peer, so a pid is dead only when ps finds none either
        kill -0 "$pid" 2>/dev/null || ps -p "$pid" >/dev/null 2>&1 || rm -rf "$left" || true
    done
fi
tmp=
# deleted, never trashed (dima, 2026-10-10). the tree is renamed first: a gate that cloned it while it went sees that and drops its clone
remove_copy() {
    # a timeout signals its whole group right after the first TERM: unshielded, that one ended this rm, or bash before it began
    trap '' HUP INT TERM
    [ -n "$tmp" ] || return 0
    mv "$copy" "$tmp/gone" 2>/dev/null || true
    rm -rf "$tmp"
}
copy=
trap remove_copy EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
tmp=$(mktemp -d "$temp/index-run.$$.XXXXXX")
copy=$tmp/tree admin=$tmp/git
mkdir "$admin"
# --git-path index names the hook's GIT_INDEX_FILE when git set one, the real index otherwise
cp "$(git rev-parse --path-format=absolute --git-path index)" "$admin/index"

# a workspace package resolves to its copy, so a peer's edit in one never reaches the gate through a link; relative, so a clone's
# link stays in the clone
link() {
    local target up=
    target=$(realpath "$1")
    case $target in
    "$repo"/node_modules/* | "$repo"/*/node_modules/* | "$repo"/*/*/node_modules/*) ln -s "$1" "$2" ;;
    "$repo"/*)
        up=${2#"$copy"/} up=${up#./} up=${up%/}
        up=$(printf '%s/' "$up" | sed -E 's|[^/]+/|../|g')
        ln -s "$up${target#"$repo"/}" "$2${1##*/}"
        ;;
    *) ln -s "$1" "$2" ;;
    esac
}
checkout_copy() {
    local dir entry name scoped main path
    mkdir "$copy"
    # git-crypt files stay ciphertext, as on the ci runner: no plaintext secret lands in a temp dir or the Trash
    git -c filter.git-crypt.smudge=cat -c filter.git-crypt.required=false checkout-index -a --prefix="$copy/"
    for dir in . $(jq -r '.workspaces // [] | .[]' "$repo/package.json"); do
        # a real dir of links: a workspace run refuses a node_modules that is itself a symlink
        [ -d "$repo/$dir/node_modules" ] && [ -d "$copy/$dir" ] || continue
        mkdir "$copy/$dir/node_modules"
        for entry in "$repo/$dir/node_modules"/* "$repo/$dir/node_modules"/.[!.]*; do
            name=${entry##*/}
            [ -e "$entry" ] || continue
            # vitest's caches stay out: a vitest with another lockfile wipes the tree's, and a commit that read it through a link was
            # refused, ENOENT on a module (2026-12-10). with none to link, each copy makes its own
            case $name in .vite | .vite-temp | .vitest-cache) continue ;; esac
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
}
# the tree this index commits, off the private index: a second write-tree on the hook's own would meet its lock
tree_of_index() { GIT_INDEX_FILE=$admin/index git write-tree 2>/dev/null; }
# a clone of a whole folder in one call, 0.04 s against 0.4 s for `cp -cR` and 0.9 s for a checkout (2026-12-10). Apple's manual
# advises against it for a folder in use: nobody writes to the stage's tree once its sha is there. 462 is clonefileat, -2 the cwd
clone_tree() {
    if [ "$(uname)" = Darwin ]; then
        perl -e 'my ($from, $to) = @ARGV; exit(syscall(462, -2, $from, -2, $to, 0) == 0 ? 0 : 1)' "$1" "$2" 2>/dev/null && return
        rm -rf "$2"
        cp -cR "$1" "$2" 2>/dev/null && return
        rm -rf "$2"
    fi
    cp -R "$1" "$2" 2>/dev/null
}
# the stage's copy serves only the very tree this run's index holds, and only while its owner keeps it
clone_stage() {
    local held
    [ -r "$stage/sha" ] && read -r held <"$stage/sha" || return 1
    [ "$held" = "$(tree_of_index)" ] || return 1
    clone_tree "$stage/tree" "$copy" && [ -d "$stage/tree" ] && return
    rm -rf "$copy"
    return 1
}

# the kernel drops the lock with its holder, so a killed run blocks nobody; its tree is moved away, as a child it left may still write there
take_same_path() {
    local kept
    kept=$temp/index-run-same-path.$(printf %s "$repo" | git hash-object --stdin | cut -c1-12)
    mkdir -p "$kept"
    exec 9>"$kept/lock"
    if ! perl -MFcntl=:flock -e 'open(my $lock, ">&=", 9) or exit 1; flock($lock, LOCK_EX | LOCK_NB) or exit 1'; then
        exec 9>&-
        return
    fi
    [ ! -e "$kept/tree" ] || mv "$kept/tree" "$tmp/left"
    copy=$kept/tree
    same_path=$kept
}
# a cached module keeps the paths its imports resolved to, so the cache holds for one set of code paths, manifests and lockfile: a new file
# may be what an unchanged import now means
link_vitest_cache() {
    local resolves held=
    [ -d "$copy/node_modules" ] || return 0
    resolves=$({
        git ls-files -- '*.ts' '*.tsx' '*.mts' '*.cts' '*.js' '*.jsx' '*.mjs' '*.cjs' '*.json'
        git ls-files -s -- '*package.json' '*tsconfig*.json' '*bun.lock' '*vitest.config.*' '*vite.config.*'
    } | git hash-object --stdin)
    [ ! -r "$same_path/resolves" ] || read -r held <"$same_path/resolves" || true
    if [ "$held" != "$resolves" ]; then
        rm -rf "$same_path/vitest-cache"
        echo "$resolves" >"$same_path/resolves"
    fi
    mkdir -p "$same_path/vitest-cache"
    ln -s "$same_path/vitest-cache" "$copy/node_modules/.vitest-cache"
}

if [ -n "$is_stage" ]; then
    # an index with no tree (a conflict) has no copy to share: each gate says what is wrong with its own
    export INDEX_RUN_STAGE=none
    if sha=$(tree_of_index); then
        checkout_copy
        echo "$sha" >"$tmp/sha"
        INDEX_RUN_STAGE=$tmp
    fi
    trap - ERR
    stage_code=0
    "$@" || stage_code=$?
    exit "$stage_code"
fi
# a gate's own children are no part of this stage
unset INDEX_RUN_STAGE
same_path=
[ -z "$is_same_path" ] || take_same_path
clone_stage || checkout_copy
[ -z "$same_path" ] || GIT_INDEX_FILE=$admin/index link_vitest_cache
git rev-parse --path-format=absolute --git-common-dir >"$admin/commondir"
git rev-parse HEAD >"$admin/HEAD"
# the copy's HEAD is detached, so a gate that depends on the branch reads it here
INDEX_RUN_BRANCH=$(git symbolic-ref --short -q HEAD || true)
export INDEX_RUN_BRANCH
echo "gitdir: $admin" >"$copy/.git"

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
# a child that outlives the gate must not keep the path's lock
"$@" 9>&- || step_code=$?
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
# a nested run under a test is a fixture, not a gate; X_TEST is set in every test worker, whichever runner starts it
if [ -z "${X_TEST:-}" ]; then
    step_state=${X_STATE:-$HOME/.local/state/x}
    mkdir -p "$step_state"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$step_start" "$step_load" "$step_source" "$INDEX_RUN_BRANCH" "$step_head" "$SECONDS" "$step_code" "$*" "$step_cpu" >>"$step_state/gate-steps.log"
fi
exit "$step_code"
