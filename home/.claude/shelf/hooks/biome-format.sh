#!/usr/bin/env bash
# PostToolUse hook — formats a file right after an edit, with the formatter the edited file's
# OWN repo installs: `oxc-polish` where the nearest config is oxfmt's, biome elsewhere.
#
# Why walk up for the config instead of running one global biome: every repo pins its own
# biome version and rule set, so formatting with the wrong one writes a diff that repo's
# `check` would immediately undo. No biome.json(c) above the file, or no biome inside that
# repo's node_modules, means this is not a biome repo — stand down.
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

# A nested `"root": false` config only extends the root one; biome resolves it itself once it
# runs from the root, so the walk skips it.
# A folder holding both configs is still on biome: bytes' root oxfmt config only guards editors.
root=""
polished=""
while [ -n "$dir" ]; do
    for cfg in "$dir/biome.json" "$dir/biome.jsonc"; do
        [ -f "$cfg" ] || continue
        grep -Eq '"root"[[:space:]]*:[[:space:]]*false' "$cfg" && continue
        root=$dir
        break 2
    done
    if [ -f "$dir/oxfmt.config.ts" ]; then
        polished=$dir
        break
    fi
    [ "$dir" = "/" ] && break
    dir=$(dirname "$dir")
done

# the formatter and the look, never the code rules: those run at the commit. `bun x --bun` reaches the oxfmt it starts,
# whose shebang names node
if [ -n "$polished" ]; then
    while [ "$dir" != "/" ]; do
        polish="$dir/node_modules/.bin/oxc-polish"
        [ -x "$polish" ] && { (cd "$dir" && bun x --bun --no-install oxc-polish "$path") >/dev/null 2>&1; break; }
        dir=$(dirname "$dir")
    done
    exit 0
fi
[ -n "$root" ] || exit 0

# biome's own binary, from the package beside its real folder: the .bin shim starts node first
case $(uname -m) in arm64 | aarch64) cpu=arm64 ;; *) cpu=x64 ;; esac
package=$(cd "$root/node_modules/@biomejs/biome" 2>/dev/null && pwd -P) || exit 0
biome="$package/../cli-$(uname -s | tr '[:upper:]' '[:lower:]')-$cpu/biome"
[ -x "$biome" ] || exit 0

# biome reads its config from the cwd, never from the file's location — run anywhere else and
# it formats with its defaults (tabs, double quotes) or panics on a path outside its root.
cd "$root" || exit 0
# linter off: its safe fixes run mid-edit, deleting a not-yet-used import and turning `let` into `const`
"$biome" check --write --linter-enabled=false --no-errors-on-unmatched --files-ignore-unknown=true "$path" >/dev/null 2>&1
exit 0
