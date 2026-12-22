# shellcheck shell=sh
# sourced by every hook lefthook writes (`rc` in lefthook.yaml): a plain `git commit` runs its pre-commit again under the one owner of
# the gates' repo copy. under `x lane commit` x owns it already
case $0 in
*/pre-commit)
    if [ -z "${INDEX_RUN_STAGE:-}" ] && [ -x script/index-run.sh ]; then exec script/index-run.sh --stage "$0" "$@"; fi
    ;;
# lefthook counts a push's files from this checkout's HEAD, never from the pushed sha: level with origin, a worktree's push skipped
# every check here, `mirror` and a red cc mod too. --force runs them (FRM-780)
*/pre-push) set -- "$@" --force ;;
esac
