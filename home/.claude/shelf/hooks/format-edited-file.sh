#!/usr/bin/env bash
# PostToolUse hook: formats a file right after an edit, with the `oxc-polish` the edited file's OWN repo installs.
# every repo pins its own version and config, and another's would write a diff that repo's `lint` undoes, so no
# oxfmt.config.ts between the file and its repo's root, or no oxc-polish installed there, means stand down.
#
# Never prints and never fails. A formatter that interrupts the edit loop, or that reports
# a problem the agent did not ask about, costs more than an unformatted file.
set -uo pipefail

path=$(jq -r '.tool_input.file_path // empty' 2>/dev/null) || exit 0
[ -n "$path" ] || exit 0
[ -f "$path" ] || exit 0

case "${path##*.}" in
    ts | tsx | js | jsx | json | jsonc | css) ;;
    *) exit 0 ;;
esac

dir=$(cd "$(dirname "$path")" 2>/dev/null && pwd) || exit 0
path="$dir/$(basename "$path")"
while [ ! -f "$dir/oxfmt.config.ts" ]; do
    { [ "$dir" = "/" ] || [ -e "$dir/.git" ]; } && exit 0
    dir=$(dirname "$dir")
done

# the formatter and the look, never the code rules: those run at the commit. `bun x --bun` reaches the oxfmt it starts,
# whose shebang names node
while [ "$dir" != "/" ]; do
    if [ -x "$dir/node_modules/.bin/oxc-polish" ]; then
        (cd "$dir" && bun x --bun --no-install oxc-polish "$path") >/dev/null 2>&1
        break
    fi
    [ -e "$dir/.git" ] && break
    dir=$(dirname "$dir")
done
exit 0
