#!/bin/sh
# exit B1 of FRM-148: every tracked line where node starts a frame .ts file, minus node-skip.txt beside
# this file; then the three launchd plists, whose program sits on its own line. prints nothing when done.
# the skip list holds only: other lanes' fences (_clio, the mods, herdr-app, dima's aliases), test fixture
# strings, bytes code, and five dated records that quote an old command as it ran
repo="${1:-.}"
skip="$(dirname "$0")/node-skip.txt"
cd "$repo" || exit 2
git ls-files -z | grep -zv '^cc$' | xargs -0 rg -n --no-heading -P '(?<![\w@/.-])node\s+(?:--\S+\s+)*[^\s`"]*\.ts\b' 2>/dev/null | grep -v -E -f "$skip"
for p in schedule/jobs/x-cc-otel/com.dima.x-cc-otel.plist schedule/jobs/x-cpu-roast-culprit-log/com.dima.x-cpu-roast-culprit-log.plist schedule/jobs/x-monitor-hotkey-live/com.dima.x-monitor-hotkey-live.plist; do
  grep -q '<string>/opt/homebrew/bin/bun</string>' "$p" || echo "$p: does not start /opt/homebrew/bin/bun"
done
