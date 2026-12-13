#!/usr/bin/env bash
# Duet's shell door on the mac, no third-party relay: Desktop Commander's open-source stdio server behind
# supergateway's key check on 127.0.0.1, published to the web by Tailscale Funnel; started in a rex tab when down
set -euo pipefail
DC=0.3.6
GATEWAY=4.4.0
PORT=8765
TS_DIR="$HOME/.local/state/tailscale"
S=$(rex client ls --json | jq -er '[.clients[]|select(.info.kind=="app")|.session_ids[]?]|unique|if length==1 then .[0] else empty end') ||
  S=$(rex ls --json | jq -er '.sessions|if length==1 then .[0].session_id else empty end') ||
  { echo "duet-mac-door: no single rex session, start it by hand"; exit 1; }
# tailscaled in userspace keeps its login and the Funnel config in its state dir, so a restart publishes the door again
if ! tailscale --socket="$TS_DIR/tailscaled.sock" status >/dev/null 2>&1; then
  rex run -s "$S" -c "$HOME" --label tailscaled --keep-open --focus=false --json -- \
    /opt/homebrew/opt/tailscale/bin/tailscaled --tun=userspace-networking --statedir="$TS_DIR" --socket="$TS_DIR/tailscaled.sock" >/dev/null
  echo "duet-mac-door: tailscaled started"
fi
if curl -s -o /dev/null "http://127.0.0.1:$PORT/healthz"; then
  echo "duet-mac-door: up on $PORT"
  exit 0
fi
rex run -s "$S" -c "$HOME" --label duet-mac-door --keep-open --focus=false --json -- \
  "$HOME/frame/script/op-run.sh" npx -y "supergateway@$GATEWAY" \
  --stdio "npx -y @wonderwhy-er/desktop-commander@$DC" \
  --outputTransport streamableHttp --stateful --host 127.0.0.1 --port "$PORT" >/dev/null
echo "duet-mac-door: started on 127.0.0.1:$PORT in the rex tab duet-mac-door"
