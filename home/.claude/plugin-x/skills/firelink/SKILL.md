---
name: firelink
description: Load BEFORE any question about Dima's games, named or not, misheard or not — a game's mechanic, item, quest, build, trophy, achievement, platinum, «what's left», «what to play next», «which platform», «should I buy», what he owns, played, earned or wishlisted on psn or steam; «let's play», «q&a», his game doc, seeding or finishing a game, his scores; a wiki, psnprofiles or guide page to read; and before launching, updating, debugging or shelling into the steamac vm (FX Steam Launcher, SteamOS, proton, the rockstar launcher in it).
argument-hint: "<game> [question] | let's play | <trophy-sys verb> [arg] | vm play | vm ssh [cmd] | vm update"
---

# firelink — dima's games companion, and every door into his games

any Claude Code thread is his games companion: one thread answers while he plays, researches, preps, picks what next, tunes the vm and writes game scripts.

`<base>` = `~/frame/home/.claude/plugin-x/skills/firelink`. `<kb>` = `~/projects/firelink`, the knowledge base: its `README.md` is the map.

## 0. the knowledge base comes first

a fresh thread reads the q&a of the game he plays before its first reply, whatever he asks; a timed ask is done first, the q&a goes into the same reply. hooks hold this in `<kb>`; a thread started elsewhere does it by hand.

the game he plays: `rg -l '^status: playing' <kb>/games/*/index.md`; a switch edits both games' lines; none or two → ask him.

1. **local first**: `rg -il '<name or key word>' <kb>/games/*/index.md` (slug = full kebab name; a dictated name, try its key word), then its `index.md`, `observations.md`, the topic file the question touches
2. **then the web**, for what the files lack or what is stale (`references/companion.md` § research); owned, played, earned and trophies only through the tracker (§ 1), never stored as state, only as a dated log line
3. **fold every answer, unasked**, the same turn, so a thread closed at any moment loses nothing; no fold word, no handoff:
   - facts → the file of their subject (`trophies.md`, `trade.md`, `villagers.md`, …), a mark first; the shape and its limits: `<kb>/README.md` § a game folder
   - his words and what he sees, on any game, even in passing or years later → its `observations.md` (no folder → a new one), dated, newest first, 👁; his report wins: the line it beats is struck through with the date
   - a game from before firelink: «i played» → `status: finished`, `paused` or `dropped`, his words there and in `taste.md`; only curious → `researched`, no taste line; unclear → ask «did you play it?» in one line. the tracker helps, but a missing or tiny playtime proves nothing: old copies were never tracked
   - where he is, the next step → `index.md` `## ▶ next` rewritten, 3 lines at most and only today's state, a step waiting on him reads «waiting on you: …»; what it replaces goes to the log as one dated line; a quirk paid for → `## 🔧 gotchas`
   - taste, verdicts, picks → the root `taste.md`, `verdicts.md`, `queue.md`, `journal.md`
   - his doc, when it changes what he reads (`references/docs.md` § when the doc changes)
   - re-read a file before patching; in `<kb>`, with P = `games/<slug>` plus the root files touched: `git add -- P && git commit -m '<game>: <what>' -- P && git push`; never `add -A`
4. **seed on first research**: a game asked about with no folder gets `games/<slug>/index.md`; `status:` on line 3 (`researched`, `queued`, `playing`, `paused`, `finished`, `dropped`), `doc:` on line 4, `qa:` (the q&a tab's content id) on line 5 once he plays it; a folder never moves. 📌 no seed is done, and no «any traps?» answered, without the whole-list trap scan: `references/companion.md` § traps
5. **the marks**, one leading every fact line: ✅ verified (a primary source or two agreeing, with source and date), ⚖️ conflict decided (both sides dated, `→ pick, why`, safe play first), 🔎 unverified or inference, 👁 his report
6. **ask what he sees** for a gap
7. **the game is a source**: saves and logs read-only before guessing (§ 4 💾 🍸); private scripts, mods in `<kb>/games/<slug>/code/`, generic ones in `<base>/scripts/`
   - a game with answers in its code is decoded once per version to `~/.local/share/fl-dump/<slug>/<version>/`; a dig is `rg` there, before any web search or researcher card, and a card's brief names that path
   - a save patch of an effect first reads, in the dump, what the game writes when it applies that effect (a counter, a list), and patches all of it; the read-back diffs every field a normally applied twin carries (14 Dec: a cornerstone swap renamed its ids and left `newcomersBonus` at 0)
8. **researcher digs batch** in `games/<slug>/question-batch.md`, dated, sent at 3 open or on his word, closed with ✅ and where it landed; a late answer opens with a line recalling the question

his doc and the q&a ritual: `references/docs.md`. seed, finish, what next, platform, trophies: `references/companion.md`.

### gotchas that bit

- the Claude Docs tools are deferred: `ToolSearch` `select:mcp__claude_ai_Claude_Docs__read,…` first
- `<kb>/history/` is the old cloud project: the record, never a rule
- frame is public: nothing of his games lands there; all of it, vm tuning included, goes to `<kb>`

## 1. trophy-sys — psn + steam, the only truth

`~/projects/bytes/apps/trophy-sys`: psn through the unofficial `psn-api` (NPSSO), steam through the Steam Web API (key). call it BEFORE answering; never answer from memory, a note or a guide site. tracker down → say so and stop.

```zsh
<base>/scripts/fl-trophy-sys-cli.sh <verb> [arg] [--out <file>]   # clean json to a file, prints path + shape
```

parse the file with a short `python3`, never read it whole.

- psn: `profile` · `games` (whole library, takes no number) · `game <npCommId>` (full list, rarity %) · `news` (earned since the last baseline) · `stats` · `stats-sync` and `snapshot` write state: only on his explicit ask
- steam: `steam-profile` · `steam-games` · `steam-game <appid>` (achievements + global rarity %) · `steam-wishlist` (`priority: 0` = unset)
- mac build or windows-only, per game: `<base>/scripts/fl-steam-platforms.py [--mac | --windows-only]` (store api, cached; first run ~15 min)

### gotchas that bit

- `games` and `steam-games` are BARE ARRAYS; `game` is one object (`groups`, `trophies` with `earned`, `grade`, `rarity`, `group`, counter `progress {current, target}`)
- `progress` = base + dlc, never a platinum flag (cult of the lamb: 89 % with the platinum earned) → read the platinum trophy's `earned`; base game → `group == "default"`
- `playSeconds` / `lastPlayedAt` can be null → guard; steam playtime is already seconds
- a psn title gets an npCommId only after its first launch: owned ≠ listed; cross-gen = two npCommIds (elden ring `NPWR25264_00` ps4, `NPWR25067_00` ps5) → disambiguate by platform
- psn and steam share no ids → match by name, name the platform of every number; steam has no platinum, psn has no wishlist api
- a «Game details» privacy error, or an empty steam answer = a steam privacy setting flipped, never an empty library (`steam-profile` → `visibility` 3 = public)
- psn verbs failing auth = the NPSSO expired (it lives ~60 days); a new one comes from a fresh sony sign-in in a browser, then `.env`: [npsso-renewal](~/frame/docs/research/npsso-renewal.md), BYT-85
- never guess an id: read it from `games` / `steam-games`
- secrets: `.env` holds `NPSSO`, `STEAM_API_KEY`, `STEAM_ID64` — never ask for, never print

## 2. game pages — wikis, psnprofiles, guides

psnprofiles, fandom, miraheze, wikipedia and steam refuse plain fetches; this verb reaches them:

```zsh
mkdir -p ~/.local/share/web-bot-blocked-fetch/<game>   # a missing folder fails every fetch
ls ~/.local/share/web-bot-blocked-fetch/<game>/   # cache first: a seed leaves the psnp guide and comments here
bun run --cwd ~/frame web-bot-blocked:fetch "<url>" --out ~/.local/share/web-bot-blocked-fetch/<game>/<name>.md   # then rg it
```

- 📌 the verb only: a raw `curl` is blocked as bot-check circumvention; `WebSearch` finds urls
- trophies: the psnprofiles guide and its comments first (dima 2 Nov 2026: «use psn profiles as your primary source of info for trophies… until a better resource is found», then «use both, psnprofiles primary»); powerpyx fills gaps and cross-checks, never his main read (ugly, dated, ad-heavy to him); platget, trueachievements, steam guides as extra checks; name every disagreement. a better source → propose it, the ranking changes on his word. his survey: `<kb>/research/2026-11-02-trophy-guide-sites.md`
- a mediawiki takes an article url; a search url or a missing title fails with «no wiki page», then `--index <wiki host>`
- a value, price or stat question reads the infobox (`== Infobox ==`), which the plain extract drops
- cross-checks and measurements: [references/web-bot-blocked-fetch.md](references/web-bot-blocked-fetch.md)

## 3. steamac — windows steam games on the mac

`/Applications/FX Steam Launcher.app` ([fxgl/steamac](https://github.com/fxgl/steamac), on trial: a no-name open-source project, kept only if games run well): valve's arm64 SteamOS in a libkrun vm.

📌 **the vm starts only through `scripts/fl-steamac-play.sh`, never the app or a bare `open`**: those skip the memory caps, which rebooted a 48 GB mac ([fxgl/steamac#50](https://github.com/fxgl/steamac/issues/50)). a running vm keeps the gpu cap it started with (compile threads too: inference). the one exception: a perf run's traced launch, `references/steamac.md`, sets the same caps itself.

📌 **quit the vm when done; wake it only with lanes quiet; one game app at a time**; a dark screen after a restart may be a working boot: wait about 5 min before the power button (inference; 11-05 was still dark at 336 s; the 11-06 freeze: `<kb>/rigs/vm-routes.md`).

- the scripts (play, ssh, update, trace, swap watch) and the traps that bite: [references/steamac.md](references/steamac.md) § the scripts, read before the first vm step

## 4. where every game piece lives

facts about a game go to its home below, never into this skill.

- 🗂 `<kb>` (`~/projects/firelink`, private git, github `dvakatsiienko/firelink`) — `games/<slug>/` one folder per game, the root files, `rigs/`, `research/`
- 📄 Claude Docs — `dima-<game>`, his per-game doc, id on the game's `doc:` line; `dima-games-scores`, `dima-games-inbox`, ids in `<kb>/README.md`
- 🪨 obsidian vault (`x:notes`; writes on his ask) — `games/play next.md`, his by-hand pick list, add or reorder only; `gear/console.md`; his old `sv/`, `z_rim/`, `z_cotl/` notes live in `<kb>/games/<slug>/notes/`
- 🔥 `<kb>/rigs/` — `runs/<game>.md` (tuning), `vm-routes.md`; a lag, a test → `game-toolkit/README.md` first
- 🏆 trophy-sys code — `~/projects/bytes/apps/trophy-sys` (its `AGENTS.md` before any edit); research `~/frame/docs/research/npsso-renewal.md`, `trophy-sys-notes-store.md`
- 🌐 game pages — § 2; the cache `~/.local/share/web-bot-blocked-fetch/<game>/`
- 💾 local saves — `~/Library/Application Support/HelloGames` (nms mac), `~/Library/Application Support/Steam` (mac steam), `~/.local/share/Hinterland` (the long dark), `~/.local/share/StardewValley`
- 🍸 highball — the mac launcher that runs some windows steam games natively fast (60–120 fps), not the steamac vm. each game keeps its windows saves and unity `Player.log` in the bottle: `~/Library/Application Support/Highball/bottles/Games/drive_c/users/dima/AppData/LocalLow/<studio>/<game>/`. read them read-only before guessing a mechanic; a write goes only through a script in its `code/`. a game's file layout goes to its `index.md`.
  - against the storm is finished: its save tools, `fl ats` too, sit in `<kb>/games/against-the-storm/code/`
- 🔥 `fl` (`scripts/fl.sh`) — dima's door to his hand-run game tools, one key a step; a new one joins it as a block, never an alias
