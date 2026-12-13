---
dies-when: Dima picks a Duet→Mac bridge
---

Ticket: none

# Duet → Mac: shell and file access with the least third-party exposure

**Headline (2026-12-13):** the only path where nothing but Anthropic sees the traffic is to have Duet hand work to a **Claude Code session running on the Mac through Remote Control**. That session has full shell, CLIs, MCP servers, repos and the vault. The catch is that it's delegation: Duet messages another Claude, it doesn't call shell tools itself. If Duet itself has to call the tools, the cleanest self-hosted path is a **local MCP server behind a bearer key, exposed with Tailscale Funnel**, added as a claude.ai custom connector. TLS ends on the Mac and Tailscale sees only metadata. Both beat the Desktop Commander relay on exposure, because that relay is closed source and stores tool arguments and results on someone else's database.

All pages below were fetched 2026-12-13. "?" means not verified.

## 1. Anthropic's own doors

- **Duet's native Mac access is narrow.** It's computer use (see, click and type in apps you allow) plus **read-only** folders: "Adding a folder doesn't let Claude change the files in it… You can add your home folder, except its Library and hidden files. You can't add system or source code folders." File content is processed on Anthropic's servers. [Duet for Mac](https://support.claude.com/en/articles/18942477-install-and-use-claude-duet-for-mac) § Apps and folders.
  - Result: no shell, no repos (source folders are barred), and the iCloud Obsidian vault lives under `~/Library/Mobile Documents/…`, so it's probably excluded (my inference, not tested ?).
  - Using the Mac from other devices: "Use this Mac from your other devices" in Settings › This Mac. One Mac at a time, awake, Duet open, re-confirm every 18 h ([same page](https://support.claude.com/en/articles/18942477-install-and-use-claude-duet-for-mac)).
- **Duet can drive Claude Code sessions.** "You can ask it to start a Claude Code session… For a session on your computer, it may first ask you to limit the chat to your trusted devices." Access is set in Mac › Settings › Connections › Other Claude apps. [Get started with Duet](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet) § Work with projects, Claude Code, and Cowork.
  - Can Duet start a *new* session on the Mac, or only message one that's already connected? The page doesn't say (?).
- **Claude Code Remote Control** is the mechanism behind that "session on your computer":
  - The session runs on the Mac with "your filesystem, MCP servers, tools, and project configuration".
  - It makes "outbound HTTPS requests only and never opens inbound ports". "All traffic travels through the Anthropic API over TLS" with short-lived scoped credentials.
  - Start it with `claude remote-control` (server mode, `--spawn worktree`, `--capacity`, `--permission-mode`). Server mode exits after about 10 min of network outage.
  - Plans: Pro, Max, Ultra, Team, Enterprise. [Remote Control docs](https://code.claude.com/docs/en/remote-control.md) § Connection and security, Limitations.
- **Letting claude.ai start sessions on the Mac.** Claude desktop › Settings › Code › **"Let your phone and claude.ai start sessions here"**, then add folders. Needs Claude Code ≥ 2.1.302. There's also an option to keep the Mac awake. [Projects § Run a thread on your own computer](https://code.claude.com/docs/en/claude-projects.md). This Mac has Claude Code 2.1.346 (`claude --version`, 2026-12-13).
- **The Cowork device bridge (`mcp__remote-devices__`).** Cloud Cowork sessions reach connected folders, local MCP servers, browser and computer use only while Claude Desktop is open ([Cowork in the cloud](https://support.claude.com/en/articles/15811196-what-to-expect-with-claude-cowork-in-the-cloud); [Cowork surfaces](https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile)).
  - **Anthropic's pages disagree on local MCP.** The cloud page says local MCP servers work through the desktop app. The [custom connectors page](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) says `claude_desktop_config.json` servers "aren't available in claude.ai or in Cowork sessions that run in the cloud". Both fetched 2026-12-13.
  - **No Duet page names this bridge for Duet's own tools** (?). Duet can message Cowork tasks, though ([Get started with Duet](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet)), so Duet → Cowork task → Desktop bridge is a possible chain (untested ?).
- **MCP tunnels** (Anthropic plus Cloudflare, inner TLS that Cloudflare can't read) are a research preview, and "MCP tunnels created through the Console are not available as connectors in claude.ai" ([MCP tunnels](https://platform.claude.com/docs/en/agents-and-tools/mcp-tunnels/overview.md)).

## 2. Self-hosted remote MCP as a claude.ai custom connector

- **claude.ai accepts it.** The connection comes from Anthropic's cloud, so the server must be public on **port 443 only**.
  - Sign-in options: **"OAuth", "API key" (sent as `Authorization: Bearer`, or a custom header), or "No sign-in"**.
  - OAuth callback: `https://claude.ai/api/mcp/auth_callback`.
  - Available on Free (one connector), Pro, Max, Ultra, Team, Enterprise.
  - Source: [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) § Network requirements, Add a custom connector.
- **Sources disagree on bearer keys.** [ngrok's MCP guide](https://ngrok.com/docs/gateway/api-gateway/mcp-gateway.md) and [mcpelevator](https://raw.githubusercontent.com/pacnpal/mcpelevator/main/docs/claude-web-exposure.md) (repo pushed 2026-12-12) say claude.ai can't send a bearer header ("OAuth-or-nothing"). Anthropic's own page (fetched 2026-12-13) now lists "API key". Anthropic's page is primary, so a static key should work, but I haven't tested it (?).
- **Anthropic's own docs recommend this pattern for local servers.** "Expose it with a tunnel such as Cloudflare Tunnel or ngrok… Keep authentication enabled." The TS SDK's host check returns 403 on a tunnel hostname unless that hostname is in `allowedHosts`. [Testing](https://claude.com/docs/connectors/building/testing.md).
- **Fixed source IPs.** Anthropic calls out from `160.79.104.0/21` and `153.61.208.0/20`. These are shared by all customers, so they can't be the only gate. [IP addresses](https://platform.claude.com/docs/en/api/ip-addresses.md).
- **Desktop Commander's local server only speaks stdio.** `src/index.ts:57` uses `FilteredStdioServerTransport` ([DesktopCommanderMCP@7dc1199](https://github.com/wonderwhy-er/DesktopCommanderMCP/blob/7dc1199ca663159fe57770a0b8b3ca78b715c908/src/index.ts#L57), 2026-12-11). To serve it over HTTP you need a bridge:
  - [supergateway](https://github.com/supercorp-ai/supergateway) (3aed3d7): `--outputTransport streamableHttp --apiKey KEY`. It rejects clients without the key (README, ≥4.2.0) and can also check JWTs from an identity provider.
  - [mcp-proxy](https://github.com/sparfenyuk/mcp-proxy) (b669f07): `--auth-bearer-token`. Without it the server accepts anyone (README).
- **Who can see the traffic:**
  - **Tailscale Funnel:** "Tailscale cannot access or read any content… The Tailscale server running on your device… terminates the TLS connection."
    - Limits: ports 443/8443/10000, `*.ts.net` names only, bandwidth caps, beta, all plans.
    - **On macOS it needs the open-source Tailscale variant**, not the App Store app.
    - Source: [Funnel](https://tailscale.com/kb/1223/funnel), validated 2026-01-20.
  - **Cloudflare Tunnel / ngrok:** the public TLS ends at their edge, so they can read payloads. Anthropic's tunnel design adds an inner TLS layer precisely so that Cloudflare can't ([MCP tunnels](https://platform.claude.com/docs/en/agents-and-tools/mcp-tunnels/overview.md)). I found no Cloudflare or ngrok page that says this outright (?).
  - **Always:** Anthropic sees every tool call, whichever path you pick.
- **Pitfalls others hit:**
  - Free `cloudflared` quick tunnels get a new URL on every run, so the connector has to be re-added ([claude-ai-mcp#53](https://github.com/anthropics/claude-ai-mcp/issues/53), 2026-02-11).
  - Cloudflare buffering can break streaming ([n8n forum](https://community.n8n.io/t/claude-ai-mcp-connector-failing-to-connect-to-my-self-hosted-n8n/280766), single report ?).

## 3. Others with the same problem

- **Federico Viticci → [MacRemote](https://github.com/viticci/MacRemote)**, an open-source Mac app (pushed 2026-12-05, release 1.3.2, [MacStories](https://www.macstories.net/stories/macremote-connect-any-agent-to-your-macs-tools-now-free-and-open-source/), about late Nov 2026 ?).
  - Transport: Cloudflare tunnel (instant link or your own domain), or tailnet-only sharing.
  - Auth: dynamic OAuth, with each app approved on the Mac by a six-digit code.
  - **"No shell, ever"**: each tool is one exact program and argv list. It can import existing MCP servers. Whether an imported shell server like Desktop Commander gets through is unclear (?).
- **Duncan Carlsmith (2026-02-18) → his own server plus ngrok.** About 200 lines of stdlib Python, with an ngrok free tunnel and ngrok basic auth. The cloud Claude reaches it with `curl`. Commands are allowlisted and directories sandboxed. "The security boundary is authentication at the tunnel." [MATLAB Central](https://www.mathworks.com/matlabcentral/discussions/ai/886797-giving-all-your-claudes-the-keys-to-everything).
- **mcpelevator → Cloudflare Tunnel + Access Managed OAuth** in front of a self-hosted MCP hub, for claude.ai web and mobile ([doc](https://raw.githubusercontent.com/pacnpal/mcpelevator/main/docs/claude-web-exposure.md)). Cloudflare documents Access OAuth for MCP ([changelog 2025-08-26](https://developers.cloudflare.com/changelog/post/2025-08-26-access-mcp-oauth/)).
- **Phone users mostly settled on Remote Control** ([MacStories hands-on](https://www.macstories.net/stories/hands-on-with-claude-code-remote-control/); opened via search, not read in full ?).
- **Reddit:** searched, no thread opened. Not covered (?).

## 4. Ranked recommendation

### 1) Duet → Claude Code Remote Control on the Mac (Anthropic only)

Setup:

1. In Claude desktop › Settings › Code, turn on "Let your phone and claude.ai start sessions here" and add `~/frame` plus the vault folder. Alternatively, run `claude remote-control --spawn worktree` from a launchd agent with KeepAlive.
2. Turn on "Keep this computer awake for Remote Control".
3. In Duet › Settings › Connections › Other Claude apps, allow Claude Code sessions.
4. Accept the "limit chat to trusted devices" prompt. It can't be undone.
5. Ask Duet to "start a Claude Code session on my Mac in ~/frame and run …".

Trade-offs:

- **Exposes:** everything the local `claude` user can reach, under its permission rules and hooks.
- **Who sees it:** Anthropic only, over TLS, outbound only.
- **Cost:** plan usage only.
- **Upkeep:** the app or process must stay alive. Server mode dies after about 10 min offline, so launchd should restart it. Trusted-device re-verification every 18 h.
- **Weak spot:** it's indirect, and whether Duet can spawn a new session or only message a connected one is unclear (?).
- **Beats the DC relay?** Yes on exposure, no on directness.

### 2) Local MCP + bearer key + Tailscale Funnel → custom connector (Duet calls the tools itself)

Setup:

1. Install the open-source `tailscaled` (not the App Store app) and enable Funnel in the tailnet policy.
2. Run `npx supergateway --stdio "npx @wonderwhy-er/desktop-commander@0.3.6" --outputTransport streamableHttp --port 8808 --apiKey $KEY` (or mcp-proxy with `--auth-bearer-token`). Bind it to 127.0.0.1 and put it under launchd.
3. Run `tailscale funnel 8808` to get `https://<mac>.<tailnet>.ts.net/mcp`.
4. In claude.ai › Customize › Connectors › Add custom connector, enter that URL, choose Sign-in "API key", and pick "Authorization: Bearer".
5. Turn the connector on in Duet and check one `whoami` call.
6. Optional: reject source IPs outside Anthropic's two ranges at the bridge (whether Funnel passes the client IP through is unverified ?).

Trade-offs:

- **Exposes:** a public URL with full shell to anyone holding the key. Desktop Commander's own README says its directory and command blocks can be bypassed.
- **Who sees it:** Anthropic only, plus Tailscale metadata.
- **Cost:** free.
- **Upkeep:** two launchd jobs, key rotation, and Funnel is beta.
- **Beats the DC relay?** Yes: no third party holds the payloads, the code is all open, and it calls tools directly. The cost is a public endpoint that you guard yourself.

### 3) MacRemote (own domain via Cloudflare, OAuth approved on the Mac)

Setup:

1. Download the release and move it to Applications.
2. Add the CLIs (x, gh, parallel-cli, agent-browser, agent-desktop) as tools, and add folders for File Transfer.
3. Set up "Your Domain", or use an Instant Link to test.
4. Add it as a claude.ai custom connector with "Register automatically".
5. Approve the six-digit code on the Mac.
6. Turn on "open at login".

Trade-offs:

- **Exposes:** only the tools you list. There's no free shell, by design.
- **Who sees it:** Anthropic and Cloudflare (edge TLS ?).
- **Cost:** free, plus a domain for a stable URL.
- **Upkeep:** low. It's a GUI app and restarts itself.
- **Beats the DC relay?** Yes on exposure and auditability, but you lose the free shell.

**Current setup, for comparison:** with the Desktop Commander relay, tool arguments and results sit in `mcp_remote_calls` for about 1 min (max 1 h), on Supabase run by the vendor ([remote-device README@7dc1199](https://github.com/wonderwhy-er/DesktopCommanderMCP/blob/7dc1199ca663159fe57770a0b8b3ca78b715c908/src/remote-device/README.md), § Security and history). The relay itself is closed source (per brief, not re-checked ?).

**Not verified:** whether Duet can spawn a new Mac session · whether Duet can use the Cowork device bridge · a live bearer-key connector on claude.ai · whether the iCloud vault can be added as a Duet folder · Cloudflare and ngrok payload visibility from their own docs · Reddit threads.

<!-- end -->
