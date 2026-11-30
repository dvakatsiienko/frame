#!/bin/sh
# exit C2 of FRM-148: every frame script importing child_process, minus child-process-skip.txt beside this file
# (a path, a tab, its one-line reason). prints nothing when done. out of scope: tests, other lanes' fences
# (_clio, _crow, _helga, the mods, herdr-app) and bytes code in cc/
repo="${1:-.}"
skip="$(cd "$(dirname "$0")" && pwd)/child-process-skip.txt"
cd "$repo" || exit 2
git ls-files -z '*.ts' '*.tsx' '*.mts' '*.cts' '*.js' '*.mjs' '*.cjs' |
  grep -z -v -E '^(_clio|_crow|_helga|cc)/|plugin-x/mods/|home/\.config/herdr-app/|\.test\.tsx?$' |
  xargs -0 rg -l -e "child_process['\"]" 2>/dev/null |
  awk -F'\t' 'NR == FNR { listed[$1] = 1; next } !($0 in listed)' "$skip" -
