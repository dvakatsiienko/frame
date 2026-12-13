#!/usr/bin/env bash
# Duet's door to the mac: Desktop Commander's remote device agent, pinned; started in a Rex tab when it is down
set -euo pipefail
VERSION=0.3.6
if pgrep -f 'desktop-commander.* remote' >/dev/null; then
  echo "dc-remote: up"
  exit 0
fi
S=$(rex client ls --json | jq -er '[.clients[]|select(.info.kind=="app")|.session_ids[]?]|unique|if length==1 then .[0] else empty end') ||
  S=$(rex ls --json | jq -er '.sessions|if length==1 then .[0].session_id else empty end') ||
  { echo "dc-remote: no single rex session, start it by hand"; exit 1; }
rex run -s "$S" -c "$HOME" --label dc-remote --keep-open --focus=false --json -- \
  npx -y "@wonderwhy-er/desktop-commander@$VERSION" remote >/dev/null
echo "dc-remote: started $VERSION in the rex tab dc-remote"
