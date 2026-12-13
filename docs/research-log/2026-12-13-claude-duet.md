---
date: 2026-12-13
query: brief: a relay-free bridge from a cloud Claude client (Claude Duet) to one Mac's shell and files
wish: none
topics: claude duet, remote mcp, mac bridge, desktop commander
verdict: door 1 (Duet starts its own Mac sessions) dropped by dima; a self-hosted shell connector over Tailscale Funnel is the candidate
look-again-when:
follows: none
---

three lanes (researcher, exa, parallel) on a relay-free Duet → Mac door; the researcher's file: [duet-mac-bridge](../research/duet-mac-bridge.md)

- Desktop Commander remote works but holds every call on its relay for 1 min to 1 h ([its README](https://github.com/wonderwhy-er/DesktopCommanderMCP/blob/main/src/remote-device/README.md))
- claude.ai custom connectors take OAuth, a fixed header key or no sign-in, on 443 only ([connector auth](https://claude.com/docs/connectors/building/authentication))
- Tailscale Funnel ends TLS on the Mac; its relay cannot read the content ([Funnel](https://tailscale.com/docs/features/tailscale-funnel)); Cloudflare and ngrok sit inside the trust boundary
- Desktop Commander's open-source server speaks stdio only; supergateway or mcp-proxy put a key-checked HTTP front on it
- prior art: Michelle (shell + Funnel + OAuth, claims Duet support, 0 stars, 4 days old), MacRemote (no shell), remote-claude-code-ssh-bridge (jailed user)
- parallel, unverified: a bypass-mode receiver holds cross-session messages unless the sender also bypasses, which matches the Duet → clio approval prompt
