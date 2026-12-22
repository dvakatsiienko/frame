#!/bin/bash
# the push's suites, in script/suites-in-clean-clone.sh: a test that reads dima's mac goes red here, before the push.
set -euo pipefail
sha=${1:-}
step_ref=
remote_sha=
# shellcheck source=script/lib/memory-only.sh
. "$(dirname "$0")/lib/memory-only.sh"
state=${X_STATE:-$HOME/.local/state/x}
# a pre-push hook names what it pushes on stdin, one line a ref: a worktree's push runs from the main checkout, whose HEAD is another commit.
# any pushed ref that carries code runs the twin on its own sha, a branch's too: the commit no longer runs the go suite or the mods' vitest,
# so the push is where they run (FRM-740). a push of only pocket, memory or .md skips. a new branch compares with where it left origin/main;
# a hand run (no ref named), a new main, a failed merge base or a failed diff runs it
named=
carries_code=
if [ -z "$sha" ] && [ ! -t 0 ]; then
    # git's order: local ref, local sha, remote ref, remote sha; `x lane push` pushes a sha, so the local ref is that sha
    while read -r -t 1 _ pushed ref remote; do
        [ -n "$ref" ] || continue
        named=1
        [ -n "$step_ref" ] || step_ref=$ref remote_sha=$remote
        # a delete sends nothing to test
        case $pushed in *[!0]*) ;; *) continue ;; esac
        base=$remote
        case $remote in
        *[!0]*) ;;
        *) [ "$ref" = refs/heads/main ] || base=$(git merge-base origin/main "$pushed" 2>/dev/null) || base= ;;
        esac
        # --no-renames: code moved to a .md shows its deleted end too, and runs the twin; a zero or empty base fails the diff, which runs it
        if paths=$(git -c core.quotePath=false diff --no-renames --name-only "$base" "$pushed" 2>/dev/null) && [ -n "$base" ]; then
            code=
            while IFS= read -r path; do
                case $path in '' | _clio/pocket/* | *.md) continue ;; esac
                is_memory_path "$path" || code=1
            done <<<"$paths"
            [ -n "$code" ] || continue
        fi
        carries_code=1
        [ -n "$sha" ] || sha=$pushed step_ref=$ref remote_sha=$remote
        # the twin tests one commit: a second one carrying code would go out untested
        if [ "$sha" != "$pushed" ]; then
            echo "runner-twin: this push carries code on two commits, $sha and $pushed; push them one at a time" >&2
            exit 1
        fi
    done
fi
sha=${sha:-HEAD}
if [ -n "$named" ] && [ -z "$carries_code" ]; then
    echo 'runner-twin: skipped, a push of only pocket, memory or .md'
    if [ -z "${VITEST:-}" ]; then
        mkdir -p "$state"
        printf '%s\t%s\tpush\t%s\t-\t0\t0\ttest:twin:skipped\t-\t%s\n' "$(date +%FT%T%z)" "$(uptime | sed -E 's/.*load averages?: *([0-9.]+).*/\1/')" "$step_ref" "${remote_sha:--}" >>"$state/gate-steps.log"
    fi
    exit 0
fi
tested=$(git rev-parse --short "$sha")
step_start=$(date +%FT%T%z)
step_load=$(uptime | sed -E 's/.*load averages?: *([0-9.]+).*/\1/')
step_code=0
"$(dirname "$0")/suites-in-clean-clone.sh" "$sha" gate:test-gate-tools gate:test-x-go gate:test-sline gate:test-herdr gate:test-clio gate:test-mods gate:test-rest || step_code=$?
# one row in gate-steps.log, read by docs/test-drive/gate-speed.md: a red here on a commit whose test step was related is what the trial counts.
# its 9th column is the cpu one (a dash here), its 10th the remote sha, for a replay
if [ -z "${VITEST:-}" ]; then
    mkdir -p "$state"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\ttest:twin\t-\t%s\n' "$step_start" "$step_load" "$([ -n "$step_ref" ] && echo push || echo other)" "${step_ref:-unnamed}" "$tested" "$SECONDS" "$step_code" "${remote_sha:--}" >>"$state/gate-steps.log"
fi
exit "$step_code"
