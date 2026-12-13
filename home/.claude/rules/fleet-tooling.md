# tooling — the tool picks, split by surface

**scope:** which cli does which job. the `shared` section is copied by hand into
the cloud chat leaf `/areas/tooling.md`; the `cc only` section never leaves the mac cli.

## shared — cc and cloud chat

- **cli over mcp, whenever possible** — an mcp only earns its place in a complex multi-surface,
  multi-person collab case, which is currently nowhere in this setup; everywhere else it only
  hurts (resident schemas, slow, expensive). no gmail / slack / notion mcp exists here — the
  clis below are the doors
- **1password holds every api key** — vault `dev`, item `<service>-golden` (the shared key) or `<service>-<purpose>` (a scoped one)
  - configs carry `op://dev/<item>/credential`, never a value; reads run through `script/op-run.sh` (service account `x-fleet`, read-only, no touch id)
  - `op item create|edit` works from an agent shell through his desktop session; dima pastes the key value in the app
  - an item an agent creates carries: `--url` where a new key is minted, a one-line note (what it unlocks, which config reads it), tags `fleet` + the surface (`cc`, `cloud-chat`, `raycast`), the account, and the expiry when the service sets one
- **bun** — the package manager and script runner for node/typescript/javascript projects; **pnpm** stays installed only for an outside pnpm-based project
- **obsidian = raw files, the `obsidian` cli only for rename/move and the link graph; notion = `ntn`; never an mcp for either** — the recipe and the hazards: `x:notes`
- **himalaya** — the mail cli, v3, never its mcp (`envelope list`; a search is `envelope search from:x date:2026-11.. --sort newest-first`; `message read <id>`, `message delete`, `message reply`; `compose|reply|forward --json` with no send prints a decoded template, an email draft's hand-off); one gmail account, app password `gmail-himalaya-golden`, config in `home/.config/himalaya/`; filters are `gmailctl`'s, over `gmail/blocklist.json`
- **fj** — the codeberg cli (`brew "forgejo-cli"`), always `fj -H codeberg.org …`: without `-H` it takes the host from the cwd's git remote and answers 410 Gone; signed in with 1Password `codeberg-golden` (`CODEBERG_TOKEN` in `op.env`). codeberg holds read-only mirrors of frame and bytes, pushed by `.github/workflows/codeberg-mirror.yml`
  - 📌 **codeberg is dima's backup of his code if github dies: alive in every repo, never a cut**; only its schedule may change (dima, 2026-12-09)
- **slk** — slack cli (package `slkcli`; binary is `slk`, auth rides the slack desktop session; `slk --help` is the whole api)
- **jq** — prefer it for JSON parsing, filtering, and transformation
- **a page your fetch can't read → `bun run --cwd ~/frame web-bot-blocked:fetch <url>`** (cloud chat: through Desktop Commander on the mac, wrapped as `zsh -lc '…'` so homebrew's `bun` is on PATH) — a MediaWiki page goes through the wiki's free api, `--index <wiki host>` lists every article; anything else through firecrawl, the escape hatch for bot-blocked sites (1 credit a page, 1,000 free a month, key `op://dev/firecrawl-golden/credential`); reddit, which firecrawl refuses, goes through `~/frame/script/op-run.sh parallel-cli extract <url>` (post bodies only); a docs site that serves `llms.txt` is read directly, never crawled
  - a source a reply names or quotes is opened first, never quoted from a search snippet; «couldn't open» is said only after `WebFetch` and this door both failed
- **code examples across public github → `grep-mcp` first** (regex over ~1M repos, deferred, ~0 resident cost); `gh search code` only for one known repo — no cli exists for grep.app
- **rg** (ripgrep, `brew "ripgrep"`) — the regex search over files
- **yq** — yaml/toml read-write (`settings.toml`, lefthook)
- **sd** — in-place text replace without sed's macos `-i ''` traps
- **trash over rm** — `trash <path>` moves to the recoverable macos trash; prefer it wherever a deletion is approved but regret is possible
- **install order for any tool** — `brew` (formula or cask) first; not in brew → `bun add -g`; never `npm -g`

<!-- measured 2026-09-10 (FRM-228): the mcp lanes lose on every metric, the notion connector costs 34× the time of `ntn` per edit -->

## cc only

- **rex** — dima's terminal and a session server any shell on this mac drives; the door: `rules/fleet-doors.md`, the recipes: `x:rex`
  - `rex capture` reads any pane, `rex block call … program_status` says what a Claude Code in a pane is doing (`working`, `blocked`, `done`)
  - the record: `docs/test-drive/rex.md`
- **package.json** — before printing or writing a manifest, `x:guide-conventions` (`conventions/package-json.md`)
- **`claude plugin eval` only on dima's word** — an eval run spends the weekly usage fast (dima, 2026-10-16)
- **a bare cc for clean runs** — `x probe bare '<prompt>'` (it wraps `claude -p --model haiku --safe-mode --strict-mcp-config` from a temp dir), run in the background: no `CLAUDE.md`, rules, plugins, hooks, mods or MCP, only cc's built-ins. reach for it when our setup must not touch the answer: «is it us or cc?» probes, a model A/B, an upstream bug repro, a blind lane, the token weight of our memory (bare `/context` vs ours). `--bare` needs an API key, so it fails on our login
- **a probe of a settings switch passes `claude -p --settings '<json>'`, never edits a live settings file** — every live session reads that file, and a probe edit cut a running thread's tools (8 Dec)
- **duckdb** — SQL over jsonl, md and git where they lie, no import, no server: `duckdb -json -c "…"`; the measuring engine for transcripts and x traces
- **fnm** — node version manager
- **ctx7** — library docs: `ctx7 library <name>` → id, `ctx7 docs <id> "<query>" --language typescript` (examples in that language first); a library it lacks → `WebSearch`
- **archives → keka's bundled binaries**, `/Applications/Keka.app/Contents/MacOS/Keka --cli <bin>` — `7z`, `unar`, `unrar`, `zstd` and friends. macos ships no `unrar` and no 7z at all, so this is the only door to those; plain `zip`/`tar`/`ditto` still handle the ordinary cases
- **5+ screenshots read for their data → `helper-lite` agents, ≤20 a batch** (a design review looks at the shot itself), every shot transcribed to text, a settings or config review included; you reason on the text, spot-check 2–3 shots yourself, and open any shot whose transcribed value looks doubtful (haiku transcribes like opus but misreads single small values, `crew-lead/references/model-cards.md`)
- **a desktop app → `agent-desktop`** (brew; `agent-desktop skills get desktop` first): the accessibility tree before a screenshot, a click on the app's own button over a sent key; trial [FRM-667](https://linear.app/x-com/issue/FRM-667)
- **big or tiny images → crop first.** a screenshot up to ~2000 px is read directly (≈3k tokens); a larger image, or a detail under ~20 px, is cropped — `sips -c <h> <w> --cropOffset <y> <x> <in> --out <crop>` (an offset of 0 returns the whole image, use 1) or pillow — and the crop is read (≈300 tokens); the harness downscales big images and small text dies
- **uv** — the Python package manager here; pip in any form is not used
  - `uv pip install <package> --system --break-system-packages`, or `uv venv` + `uv pip install`
- **app removal, a cask** → `brew uninstall --zap --cask <name>`; the cask traps: `docs/knowledge/macos-apps.md`
- **app removal, anything else** (app store, dmg, hand-installed) → `mo uninstall` (mole): takes the root-owned bundle and its residue in one pass, where `trash` is refused
