---
name: firelink
description: Load BEFORE any question about Dima's games, named or not, misheard or not — a game's mechanic, item, quest, build, trophy, achievement, platinum, «what's left», «what to play next», «which platform», «should I buy», what he owns, played, earned or wishlisted on psn or steam; «let's play», «q&a», his game doc, seeding or finishing a game, his scores; a wiki, psnprofiles or guide page to read; and before launching, updating, debugging or shelling into the steamac vm (FX Steam Launcher, SteamOS, proton, the rockstar launcher in it).
argument-hint: "<game> [question] | let's play | <trophy-sys verb> [arg] | vm play | vm ssh [cmd] | vm update"
---

# firelink — dima's games companion, and every door into his games

any Claude Code thread is his games companion once this loads, on any surface, a codie moved off its lane included: one thread answers while he plays, researches, preps, picks what next, tunes the vm and writes game scripts.

`<base>` = `~/frame/home/.claude/plugin-x/skills/firelink`. `<kb>` = `~/projects/firelink`, the knowledge base, a private git repo: its `README.md` is the map.

## 0. the knowledge base comes first

why it exists [dima 8 Dec 2026]: verified game data is hard to get and sources drift apart, so the most reliable source is a local one holding the most verified data possible, his own reports included.

1. **local first**: `rg -il '<name or key word>' <kb>/games/*/index.md` (slug = full kebab name; a dictated name, try its key word), then its `index.md` (status, doc, ▶ next), `observations.md`, the topic file the question touches. no game named → the `status: playing` one
2. **then the web**, for what the files lack or what is stale (`references/companion.md` § research); owned, played, earned and trophies only through the tracker (§ 1), never stored as state, only as a dated log line
3. **fold every answer, unasked**, the same turn, so a thread closed at any moment loses nothing; no fold word, no handoff:
   - facts → the topic file (`trophies.md`, `mechanics.md`, `tips.md`, …), a mark first
   - his words and what he sees → `observations.md`, dated, newest first, 👁; his report wins: the line it beats is struck through with the date, never silently overwritten
   - where he is, the next step → `index.md` `## ▶ next` rewritten, one dated `## 📜 log` line; a quirk paid for → `## 🔧 gotchas`
   - taste, verdicts, picks → the root `taste.md`, `verdicts.md`, `queue.md`, `journal.md`
   - his doc, when it changes what he reads (`references/docs.md` § when the doc changes)
   - re-read a file right before patching the line; then `git -C <kb> add -A && git -C <kb> commit -m '<game>: <what>' && git -C <kb> push`
4. **seed on first research**: a game with no folder gets `games/<slug>/index.md` the first time it is asked about; `status:` on line 3 (`researched`, `queued`, `playing`, `paused`, `finished`, `dropped`), `doc:` on line 4; a folder never moves
5. **the marks**, one leading every fact line: ✅ verified (a primary source or two agreeing, with source and date), ⚖️ conflict decided (both sides dated, `→ pick, why`, safe play first), 🔎 unverified or inference, 👁 his report
6. **ask what he sees** for a gap
7. **the game is a source**: saves and logs read-only before guessing (§ 4 💾 🍸); private game scripts and mods in `<kb>/games/<slug>/code/`, generic ones in `<base>/scripts/`

his Claude Doc per game, kept fresh by cc, and the q&a ritual on «let's play»: `references/docs.md`. seed, finish, what next, platform, trophy answers: `references/companion.md`.

### gotchas that bit

- the Claude Docs tools are deferred: `ToolSearch` `select:mcp__claude_ai_Claude_Docs__read,…` first
- `<kb>/history/` is the old cloud project: the record, never a rule
- frame is public: no score, review, taste or queue line of his lands there; game knowledge goes to `<kb>`, generic vm tuning to `~/frame/firelink/`

## 1. trophy-sys — psn + steam, the only truth

`~/projects/bytes/apps/trophy-sys`: psn through the unofficial `psn-api` (NPSSO), steam through the Steam Web API (key). call it BEFORE answering; never answer from memory, a note or a guide site. tracker down or mac unreachable → say so and stop.

```zsh
<base>/scripts/trophy-sys-cli.sh <verb> [arg] [--out <file>]   # clean json to a file, prints path + shape
```

parse the file with a short `python3`, never read it whole.

- psn: `profile` · `games` (whole library, takes no number) · `game <npCommId>` (full list, rarity %) · `news` (earned since the last baseline) · `stats` · `stats-sync` and `snapshot` write state: only on his explicit ask
- steam: `steam-profile` · `steam-games` · `steam-game <appid>` (achievements + global rarity %) · `steam-wishlist` (`priority: 0` = unset)
- mac build or windows-only, per game: `<base>/scripts/steam-platforms.py [--mac | --windows-only]` (store api, cached; first run ~15 min)

### gotchas that bit

- `games` and `steam-games` are BARE ARRAYS; `game` is one object (`groups`, `trophies` with `earned`, `grade`, `rarity`, `group`, counter `progress {current, target}`)
- `progress` = base + dlc, never a platinum flag (cult of the lamb: 89 % with the platinum earned) → read the platinum trophy's `earned`; base game → `group == "default"`
- `playSeconds` / `lastPlayedAt` can be null → guard; steam playtime is already seconds
- a psn title gets an npCommId only after its first launch: owned ≠ listed; cross-gen = two npCommIds (elden ring `NPWR25264_00` ps4, `NPWR25067_00` ps5) → disambiguate by platform
- psn and steam share no ids → match by name, name the platform of every number; steam has no platinum, psn has no wishlist api
- a «Game details» privacy error, or an empty steam answer = a steam privacy setting flipped, never an empty library (`steam-profile` → `visibility` 3 = public)
- psn verbs failing auth = the NPSSO expired (it lives ~60 days); a new one comes from a fresh sony sign-in in a browser, then `.env`: [npsso-renewal](~/frame/docs/research/npsso-renewal.md), BYT-85
- never guess an id: read it from `games` / `steam-games`; never `pnpm -s` (pnpm 12 removed it, no json)
- secrets: `.env` holds `NPSSO`, `STEAM_API_KEY`, `STEAM_ID64` — never ask for, never print

## 2. game pages — wikis, psnprofiles, guides

psnprofiles, fandom, miraheze, wikipedia and steam refuse plain fetches; this verb reaches them:

```zsh
ls ~/.local/share/web-bot-blocked-fetch/<game>/   # cache first: a seed leaves the psnp guide and comments here
bun run --cwd ~/frame web-bot-blocked:fetch "<url>" --out ~/.local/share/web-bot-blocked-fetch/<game>/<name>.md   # then rg it
```

- 📌 the verb only: a raw `curl` through the mac is blocked as bot-check circumvention; `WebSearch` finds urls
- trophies: the psnprofiles guide and its comments first (dima 2 Nov 2026: «use psn profiles as your primary source of info for trophies… until a better resource is found», then «use both, psnprofiles primary»); powerpyx fills gaps and cross-checks, never his main read (ugly, dated, ad-heavy to him); platget, trueachievements, steam guides as extra checks; name every disagreement. a better source → propose it, the ranking changes on his word. his survey: `<kb>/research/2026-11-02-trophy-guide-sites.md`
- a mediawiki takes an article url; a search url or a missing title fails with «no wiki page», then `--index <wiki host>`
- a value, price or stat question reads the infobox (`== Infobox ==`), which the plain extract drops
- an answer no page states is an inference from absence, said as one
- cross-checks and measurements: [references/web-bot-blocked-fetch.md](references/web-bot-blocked-fetch.md)

## 3. steamac — windows steam games on the mac

`/Applications/FX Steam Launcher.app` ([fxgl/steamac](https://github.com/fxgl/steamac), on trial: a no-name open-source project, kept only if games run well): valve's arm64 SteamOS in a libkrun vm.

📌 **the vm starts only through `scripts/steamac-play.sh`, never the app or a bare `open`**: those skip the memory caps, which rebooted a 48 GB mac ([fxgl/steamac#50](https://github.com/fxgl/steamac/issues/50)). a running vm keeps the gpu cap it started with (compile threads too: inference). the one exception: a perf run's traced launch, `references/steamac.md`, sets the same caps itself.

📌 **quit the vm when done; wake it only with lanes quiet; one game app at a time**; a dark screen after a restart may be a working boot: wait about 5 min before the power button (inference; 11-05 was still dark at 336 s; the 11-06 freeze: `firelink/AGENTS.md`).

- the scripts (play, ssh, update, trace, swap watch) and the traps that bite before any vm work: [references/steamac.md](references/steamac.md) § the scripts, read before the first vm step
- `~/Library/Application Support/es.fxgam.steamac/game-stats.json` — per-session fps (avg, p50, 1 % low), hitches/min, per appid: read it before calling a game «runs well»

## 4. where every game piece lives

facts about a game go to its home below, never into this skill.

- 🗂 `<kb>` (`~/projects/firelink`, private git, github `dvakatsiienko/firelink`) — `games/<slug>/` one folder per game, the root files (`taste`, `queue`, `journal`, `verdicts`, `scores`, `ids`), `rigs/`, `research/`; its `README.md` is the map
- 📄 Claude Docs — `dima-<game>`, his per-game doc, id on the game's `doc:` line; `dima-games-scores`, `dima-games-inbox`, ids in `<kb>/README.md`
- 🪨 obsidian vault (`x:notes`; writes on his ask) — `games/play next.md`, his by-hand pick list, add or reorder only; older game notes: `sv/`, `z_cotl/`, `z_rim/` (`z_` = finished), `gear/console.md`
- 📓 notion `games` root (`31a63143-8240-808b-9a6f-e8d7e099ca48`, `x:notes`) — retired for games 2 Nov 2026, older pages read only
- 🔥 `~/frame/firelink/` — what a side chore found: `runs/<game>.md` (vm tuning, numbers, open tries), routes and the rig in its `AGENTS.md`
- 🏆 trophy-sys code — `~/projects/bytes/apps/trophy-sys` (its `AGENTS.md` before any edit); research `~/frame/docs/research/npsso-renewal.md`, `trophy-sys-notes-store.md`
- 🌐 game pages — § 2; the cache `~/.local/share/web-bot-blocked-fetch/<game>/`
- 💾 local saves — `~/Library/Application Support/HelloGames` (nms mac), `~/Library/Application Support/Steam` (mac steam), `~/.local/share/Hinterland` (the long dark), `~/.local/share/StardewValley`
- 🍸 highball — the mac launcher that runs some windows steam games natively fast (against the storm, 60–120 fps), not the steamac vm. each game keeps its windows saves and unity `Player.log` in the bottle: `~/Library/Application Support/Highball/bottles/Games/drive_c/users/dima/AppData/LocalLow/<studio>/<game>/`. read them read-only before guessing a mechanic (live state, timers, standing, what the log says happened); never write a save. a game's file layout goes to its `index.md`. against the storm: `scripts/firelink-against-the-storm-peek-save.sh` (alias `fl-ats-peek-save`) prints the last two saves in clock and in-game time; `scripts/firelink-against-the-storm-recipes.py` (alias `ats-recipes`, data `~/.local/share/ats-recipes/`) carries recipe inputs and priorities map to map: `export`, `import [--dry-run] [--all]`, `status`, `show`, `restore`, run from the game's main menu only, never writing a save while the game runs: [references/against-the-storm-recipes.md](references/against-the-storm-recipes.md)
