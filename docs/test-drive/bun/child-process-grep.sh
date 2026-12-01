#!/bin/sh
# exit C2 of FRM-148: every frame script importing child_process, minus child-process-skip.txt beside this file
# (a path, a tab, its one-line reason; a `#` line is a note). prints nothing and exits 0 when done; an unlisted
# importer, a skip line with no reason, or one whose file no longer imports it, prints and exits 1.
# out of scope: tests, and the fenced dirs the skip file's head names with why
repo="${1:-.}"
skip="$(cd "$(dirname "$0")" && pwd)/child-process-skip.txt"
cd "$repo" || exit 2
git ls-files -z '*.ts' '*.tsx' '*.mts' '*.cts' '*.js' '*.mjs' '*.cjs' |
  grep -z -v -E '^_clio/|^home/\.claude/plugin-x/mods/|^home/\.config/herdr-app/|\.test\.tsx?$' |
  xargs -0 rg -l -e "child_process['\"]" 2>/dev/null |
  awk -F'\t' '
    NR == FNR {
      if ($1 ~ /^#/ || $1 == "") next
      if ($2 !~ /[^ ]/) { print "skip line with no reason: " $1; bad = 1 }
      listed[$1] = 1; next
    }
    $0 in listed { seen[$0] = 1; next }
    { print "unlisted: " $0; bad = 1 }
    END { for (p in listed) if (!(p in seen)) { print "stale skip line: " p; bad = 1 }; exit bad }
  ' "$skip" -
