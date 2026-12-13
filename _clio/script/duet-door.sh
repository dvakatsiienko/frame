#!/usr/bin/env bash
# Duet's shell door on the mac, no third-party relay: Desktop Commander's open-source stdio server behind
# supergateway's key check on 127.0.0.1, published to the web by Tailscale Funnel; started in a rex tab when down
set -euo pipefail
DC=0.3.6
GATEWAY=4.4.0
PORT=8765
if curl -s -o /dev/null "http://127.0.0.1:$PORT/healthz"; then
  echo "duet-door: up on $PORT"
  exit 0
fi
S=$(rex client ls --json | jq -er '[.clients[]|select(.info.kind=="app")|.session_ids[]?]|unique|if length==1 then .[0] else empty end') ||
  S=$(rex ls --json | jq -er '.sessions|if length==1 then .[0].session_id else empty end') ||
  { echo "duet-door: no single rex session, start it by hand"; exit 1; }
rex run -s "$S" -c "$HOME" --label duet-door --keep-open --focus=false --json -- \
  "$HOME/frame/script/op-run.sh" npx -y "supergateway@$GATEWAY" \
  --stdio "npx -y @wonderwhy-er/desktop-commander@$DC" \
  --outputTransport streamableHttp --stateful --host 127.0.0.1 --port "$PORT" >/dev/null
echo "duet-door: started on 127.0.0.1:$PORT in the rex tab duet-door"
