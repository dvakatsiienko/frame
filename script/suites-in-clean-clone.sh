#!/bin/bash
# suites-in-clean-clone <sha> <push task…> — the tasks on that commit as the ubuntu runner sees the repo: a clean clone (no git-crypt
# key, so ciphertext), an empty HOME and CI=1. a test that reads dima's mac goes red here, before GitHub reads it.
# node_modules are symlinked from the main checkout, so no install runs.
set -euo pipefail
repo=$(git rev-parse --show-toplevel)
sha=$1
shift
# turbo's one cache, shared by the main checkout, every worktree and this copy: the clone's own git dir would start it cold (FRM-740)
export TURBO_CACHE_DIR=${TURBO_CACHE_DIR:-$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/.turbo/cache}
# a hook may export GIT_DIR and friends: a fixture's git, or this clone's, must never write the real repo, as in index-run.sh
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/clean-clone.XXXXXX")
trap 'rm -rf "$tmp"' EXIT

# --shared reads the objects in place: a --no-local clone packed and copied the whole 450 MB object store, ~20 s of the run
git clone -q --shared --no-checkout "$repo" "$tmp/frame"
git -C "$tmp/frame" checkout -q "$(git -C "$repo" rev-parse "$sha")"
for dir in . $(jq -r '.workspaces // [] | .[]' "$repo/package.json"); do
    [ -d "$repo/$dir/node_modules" ] && ln -s "$repo/$dir/node_modules" "$tmp/frame/$dir/node_modules"
done

cd "$tmp/frame"
code=0
# through turbo: a task whose files a green run already read replays; each task takes its own empty HOME, CI=1 and vitest module
# cache (script/turbo-vitest.ts), and a red is never stored
bash script/turbo.sh run "$@" --continue --output-logs=errors-only --concurrency=2 --summarize || code=$?
# turbo's run summary sits inside this copy, which dies at exit: it moves to the state dir, named by its time and the tested sha, so
# `bun run turbo:report` reads each task's hit and seconds
if [ -z "${X_TEST:-}" ]; then
    state=${X_STATE:-$HOME/.local/state/x}
    mkdir -p "$state/turbo-runs"
    for summary in .turbo/runs/*.json; do
        [ ! -e "$summary" ] || mv "$summary" "$state/turbo-runs/$(date +%Y%m%dT%H%M%S)-$(git rev-parse --short HEAD).json"
    done
fi
exit "$code"
