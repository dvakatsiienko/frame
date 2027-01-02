# the game companion — research, seed, finish, what next

the procedures behind `SKILL.md` § 0. contents: research · judging sources · traps · seed · finish · what next · a psn purchase · his standing style

## research

- before any search: `rg -il '<game>' ~/projects/firelink` and the game's `index.md`; a fresh file answers, with its date
- owned, played, earned → the tracker only (`SKILL.md` § 1)
- one fact → `WebSearch` standard, one confirming page through the fetch (`SKILL.md` § 2)
- anything bigger (a state, a «why», a comparison, several games) → the `x:research` skill: exa + parallel through `bun run --cwd ~/frame research:lanes <brief> <out>`, plus a `researcher` card as the source lane on the primary pages; the brief carries his context (`taste.md`, `rigs/setup.md`), the synthesis is cc's; out dir `~/.local/share/research-lanes/games/<date>-<slug>/`
- a game he might play: the brief asks for its traps, by the kinds in § traps
- firecrawl caps at about 15 fetches a research
- the result: one game → `games/<slug>/sources/<date>-<topic>.md` plus its `index.md` ▶ next; several games → `research/<date>-<topic>.md`; each game touched gets an `index.md` at least; its `engine:` and release date go in it and in the reply; a game he might play: the file and the reply carry its traps (§ traps), or «no traps»
- the reply: verdict, three to five reasons, the file named; read-aloud shape (`references/docs.md`), which wins over `x:research`'s «each fact with its number and a link»: numbers yes, links and dates no

## judging sources

- label each claim official, insider or rumour; an «official» article with no studio post behind it is a rumour
- a conflict names both sides with their dates; decidable → ⚖️ with the pick and why, safe play first; not decidable → 🔎
- wikis: wiki.gg first, fextralife for souls, fandom last; his in-game report beats every wiki
- console mods and jailbreaks are never his path
- 🏠 [dima 4 Oct 2026] every game named: the platform it was built for first and whether the others are ports, one line «🏠 native: ps4 → pc port», sourced or an inference, kept in its `index.md`; a strong signal, never a verdict
- a «why hasn't X happened» answer ranks the reasons and marks each fact or inference
- a number he will repeat (sales, a date, a version) gets one confirming page, else 🔎

## traps — trophies that punish a late start

a trap is a trophy that costs him a replay or a long cleanup when nobody warned him at the start. the word is his: «traps», «any traps?» [dima 2 Jan 2027: «on game seeding phase it is a must and very important not-to-miss for you»].

- when: every seed, before its `status: queued` or `playing`; any new or in-progress game, on his ask
- the whole list is read, trophy by trophy, until the number read equals the tracker's total (never launched → the psnprofiles list); then the guide's missable tags, its comments and one newer guide, since patches change what a trophy needs
- each trophy is held against every kind:
  - **extra run** — the platinum wants more than one playthrough; the biggest trap, named first
  - **no count** — the game never shows what is done or left (visit all, talk to all, cook all); signals: a guide says «note down» or «keep track», a rarity far below the story trophies
  - **missable** — a choice, a character or a place that closes
  - **one save** — all of it in one playthrough, or only in a mode picked at the start (difficulty, duo, order): that mode is run 1
  - **either-or** — one choice gives one of two trophies: a save before it
  - **last call** — the ending or a point of no return locks the cleanup
  - **buggy** — reports of not unlocking, with the order or the workaround that helps
  - **online** — other players, servers or an event that may be gone
  - **timed** — real days, a date, or a deadline inside the game
  - **late grind** — cheap along the way, long at the end
- per trap: name, kind, when it closes, what he does from day one; two sources, else 🔎; no story spoilers; a no-count trap gets a tick list in his doc the same day
- 📌 the scan ends on how many playthroughs the platinum needs and the setup that makes them the fewest, one if it can be; he hears it before run 1, a chill story run included [dima 2 Jan 2027: «i definitely don’t want to replay game 4 times if i can get platinum in 1. so at least warn me about such stuff»]
- an extra run is cut before it is planned: its mode, choice or order moves into run 1, a chapter replay takes the rest; what can't be cut is told with its hours. «trophies as sidecar activity… the game itself is main one» [dima 2 Jan 2027]: a step that would break the immersion of the first run waits for the cleanup
- in a game in progress the closed traps come first, each with the way back, earned ones read from the tracker
- where it lands: `trophies.md` § traps; 🚀 main, above the missables; the reply names every trap or says «no traps»; the game's `index.md` header gets `traps: <date>, <read> of <total>, <n> runs`, and `session.py check` names a seeded game without it; an older file's «🕵️ track from day one», «🕵️ track from the start» or «none found» line is the no-count kind alone, so its list is scanned again

## seed — before he presses start

[dima 16 Oct 2026, 8 Nov 2026] every seed runs this, any thread. every missable and run-shaped requirement is verified by two sources before it reaches his doc: a miss costs him a full replay.

- his rules, any size:
  - one playthrough: batch trophies, never plan replays when a single run carries them
  - run-shaped requirements (modes, duo, difficulty, new-game-only) at the very top, before he starts; weigh a replay's cost against how much he enjoys the gameplay
  - grindy, tricky and time-gated trophies first in the route; natural-progression ones left to him, listed briefly
  - «chill» = no sweat, no needless replays; trophies are a side chore
  - L games: «smooth, not turned off»: cut friction, keep the economy and progression; qol and grind-skipping moves welcome, never early overpowered builds or free-crafting presets
  - 📌 the trap scan (§ traps) is part of every seed: a seed without its `traps:` line is not done [dima 8 Nov 2026: «warn me upfront that some stuff have to be tracked right away»]
- steps:
  1. the tracker: owned, platform, ps4 vs ps5 list (a never-launched psn game is a bare `CUSA` id); an `engine: <name> (<source>)` line under `status:` in `index.md`, «unknown» said plainly (dima, 14 Dec: «identify the engine for each game I'm interested in»); no folder → `<kb>/engines.md`
  2. the trophy truth: the psnprofiles guide with comments through the fetch (`WebSearch site:psnprofiles.com/guide <game>`), parsed into `trophies.md`; powerpyx for gaps; two lists (ps4, ps5) → name both and which one he earns; no guide there → say so, never guess a url, and his paste (a .txt) is the fallback
  3. size, proposed, he confirms in a word: S (linear): `index.md` + `trophies.md`, doc = 🚀 main + 🏆 trophies + 📬 q&a, no tips, no cheats, no tools; L (sandbox, long): adds `platform.md` and one file per subject and a doc tab per topic
  4. his doc: 🚀 main (run-shaped requirements and settings first, then the traps, missables in order, tips), 🏆 trophies, 📬 q&a; its id onto the game's `doc:` line; remind him once to switch to serif
  5. `status: queued` or `playing`, `queue.md` updated, the reply: his doc link and a short pre-start brief

## finish — nothing lost

[dima 2 Nov 2026] a deleted doc must not take his review or his tabs with it; the finish is done when the tails check is clean.

1. close what is open: the 📬 q&a, open comments, this game's inbox items; the tracker's final numbers, platinum `earned`, the finish month
2. mini-interview, one message, easy by voice, then wait: what hooked you and what dragged; the moment you'll remember; would you replay it, and on what condition; who is it for; your score in %. a skipped question is fine, never re-asked
3. his raw words → `games/<slug>/review-raw.md`, untouched; a full review groomed in his voice (`x:writing-for-humans`) → its own tab in `dima-games-scores`, plus a row in its 🏆 scores table (read first, his edits win): **game** bold, built for and played on, finished month, his score in % (a /10 ×10), verdict in his few words linked to the review tab; the same row in `scores.md`; while a game is still live (nms before platinum), the groomed review sits in a «dima's <game> review» tab of its doc and leaves with the export
4. no finish date in his words → the tracker: the last story trophy's `earnedAt` (psn) or the completion achievement (steam); none → last played, said as such
5. export every tab of his doc to `games/<slug>/doc/<NN>-<tab>.md` (`references/docs.md` § the tools); the doc is deleted by him, or by cc on his word only
6. `games/<slug>/retro.md`: verdict and score, how it went, useful next time; `status: finished`, `doc:` line says deleted; `journal.md` a dated line; its save backups trashed on his word, its tools tidied; taste lessons (never the review) → `taste.md`; `queue.md`: the next pick moves up
7. tails check: `rg -n '<doc id>' ~/projects/firelink -g '!games/<slug>/**' -g '!history/**'` prints nothing, and no root file calls the game «now»; his `play next.md` line is his to remove: one reminder in the closing reply
8. the next pick: a landed standing game first (`queue.md`), else the what-next below

## what next

his taste and every rule of how he queues games live in `<kb>/taste.md` and `<kb>/queue.md`; read both first.

1. both libraries through the tracker; recommend from what he owns unless he asks for buying ideas; «in his library» only when the tracker output shows it, platform named
2. standing games in `queue.md` jump the queue
3. exclude what `taste.md`, `scores.md` and `verdicts.md` rule out; apply `taste.md`'s queue rules and flag a pick that breaks one
4. per candidate: why it fits, roughly how long, the trophy shape
5. owned on both platforms → say so and recommend the build
6. his own list: obsidian `games/play next.md` (`x:notes`), add or reorder only, never delete; never `find` over `~` (a macOS Documents prompt)

## which platform for game X

1. native platform, stated (🏠 above); ports suspect until proven good
2. port quality on PS5 (Pro-enhanced?), PC, Mac: modes, patches, known issues; he prefers 60fps and notices 30, a caution, never a veto
3. PS5-native features (DualSense, Pro, 3D audio): nice, not decisive
4. user feedback per platform (Steam reviews, Reddit, Digital Foundry), often the deciding factor
5. mods, a mandatory block: where (Workshop, Nexus, in-game, none), quality, impact; he plays fully modded or fully clean, so say when console mods cost trophies
6. his platform split (`<kb>/rigs/setup.md`), then a verdict with one line of why; owned on either platform checked first

## trophy and achievement answers

- open with the live numbers from the tracker: earned/total, %, last played, platform; that is his proof the data is fresh
- never restate trophy names and descriptions; «which ones to tackle?» means only missable, hard or condition-specific ones
- per suggestion: a short how-to (where, when, setup, the common pitfall, a hard prerequisite), rarity % from the tracker
- live numbers are never stored as state, only as a dated log line

## a psn purchase

his buying order is in `<kb>/taste.md`: shape any «should I buy X» answer around it.

## his standing style

- answers short-to-mid unless he asks for depth; deep games (elden ring, bg2, rimworld) get wide and deep research
- name the button for any move he should make [dima 17 Oct 2026]: he often returns to games after years
- metric units
- no numbered headings, even when his question is numbered
- surface a game quirk he would want, unasked
