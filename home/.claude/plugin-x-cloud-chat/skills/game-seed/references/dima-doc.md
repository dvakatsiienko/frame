# his doc and everything he reads — the look, the layout, read-aloud

every game skill writes into his `dima-<game>` doc or a file he reads; this is the one home of how they look. the folder side (index.md sections, topic files, finishing) is project file `games/README.md`.

## the two sides of a game folder

- [dima 16 Oct 2026] «my file is human readable and optimised for me. everything else is your side, keep it efficient for you. no chaos… you're maintaining a local mini db about each game, so this part should be properly set up as well.»
- 🧑 his side: a claude doc `dima-<full-game-name>`, one per played or planned game, name = folder name, no abbreviations; he pins it; its url in the game's `index.md`. he edits it himself: re-read (`sinceRev`) before any change. shape: project file `games/_template-dima.md` + the layout below
- 🤖 every project file is my side; older copies of a finished game (backups, pre-docs .md files) sit in its `_finished/_archive/<game>/_pre-finish/`
- a new game → `index.md` + his doc in tabs once he plays or plans it
- beyond, chorus and nms docs were exported to their archive `doc/` and deleted 2 Nov 2026

## tabs — one doc per game

[dima 25 Oct 2026] separate docs load slowly, tabs are fast (his test); one predictable doc to pin per game.

- tab 1 = 🚀 main, his tab: the most essential compact info + his flowlog (✍🏼 notes and to-do list; leave it as he wrote it)
- tab 2 = 📬 q&a (the sweep: `game-play-boot` § 3)
- then one tab per topic (nms: 🧭 expedition 23, 🔥 refining, 🛸 your fleet, 💰 farming and trading, 🏡 base building, 🏆 trophies)
- a main section that grows becomes its own tab. tab layout: `#` emoji title, `##` emoji sections each followed by `---`, `###` for sub-parts

## sync — his doc is a dupe of my db, never a move [dima 17 Oct 2026]

- he clears settled parts to keep it small; my files keep everything; his own additions get folded into my files on the next read
- 📌 pre-approved: a done trophy is cleared from his doc at once; the record goes to the `index.md` log / `trophies.md`. cleared trophies and steps leave his doc as soon as they're done (his habit); history stays in my files
- 📌 untagged doc comments never wake me: on every message he sends in a game thread, list comments on all his tabs and answer every unanswered one
- a read shows `<highlight>` around text he highlighted: treat it as «this matters to me»

## the look

- 🔤 serif, always [dima 16 Oct 2026]: «make all content serif in docs (both body and titles) always… i don't like sans serifs». docs have `display.headingFont` (seen 17 Oct 2026, value `sans`) but agents may only set `tabsLocation`; he switches it in the doc menu: remind him once per new doc
- 🖼 images are the opposite [dima 21 Oct 2026]: charts and rendered images in a clean sans (Inter, at `/usr/share/fonts/opentype/inter`) («pretty sans like inter, futura»)
- 🎛 the default emoji set [dima 22 Oct 2026: «not random»], same meaning everywhere: 💬 answer, ❓ his question, 📎 attachment / pointer, 📌 caveat, ⚠️ outdated or harmful, 🔎 unverified / inference, ✅ done, ➡️ next step, 🔁 sources / maintenance, 🧾 steps / recipe, 💰 money, 🧮 maths
- game-specific emoji sparingly, one per item that has a natural one (🔮 gravitino ball, 🧲 coil, 🚢 freighter)
<!--
why: he wants one look everywhere; random emoji and sans docs read as noise to him.
-->

## the layout [dima 15 Oct 2026]

guides that read clearly: not too bare, not over-explained. the approved model is chorus's main tab, archived at project file `games/_finished/_archive/chorus/doc/01-dima-chorus.md` («new format reads much better»).

- inside a tab, fixed order: callout → 🎯 left → ▶ next → body → ⚡ tips → 🔧 notes for claude; unused sections dropped, order never changes
- top: `#` title with an emoji, then a `>` callout with the live state in one or two lines (what's left, tracker numbers, date)
- then two or three bold-labelled one-liners (🧭 how hard, ⏱ eta…)
- sections: `##` with an emoji + «step N — name», separated by `---`
- one `###` per trophy or task, with an emoji and «name — tier, rarity»
- under it: short prose, 1–2 sentences per paragraph, blank lines between; every line break needs a blank line (else the «overcompacted» look)
- 📌 [dima 20 Oct 2026, a/b screenshots] a line that opens with an emoji gets no bullet: emoji + bullet looks ugly, the emoji already marks the line. emoji lines are separate paragraphs (blank line between); bullets only for plain lines with no leading emoji. applies to docs, files and chat replies. exception: a real list of short parallel items keeps its bullets even with emoji (the race list)
- bullets only where they're truly a list (rites per row), never a wall of them; nested bullets only when the parent is a label
- 📌 [dima 24 Oct 2026] bold key items in guide steps: things to get, farm, buy, sell or craft + targets (`**30 Condensed Carbon**`, `**marked pillar**`)
- caveats go in `>` callouts with 📌 or ⚠️
- emoji generously, from the set above; no `·` separators, no md tables
- [dima 18 Oct 2026] a «what to do next» line is labelled `➡️ **next**:` and holds only the next picks; «✅ done» history never goes in his doc
- the end, never inline at the top: everything for me, not for him (sources, «unverified/inference» notes, tracker ids, maintenance notes) → a final `<sub>` line or a `## 🔧 notes` block; a visible inline «(inference)» tag is fine when it changes what he does
<!--
why: he reads these while playing; bulk notes up top and paragraph walls bury the steps.
-->

## read-aloud — anything he reads [dima 20 Oct 2026]

he plays files aloud (text-to-speech, F4). «steam 2021-10-02» in a source label «reads aloud badly» (two comments on answers-2026-10-20.md).

- 📌 research results he reads: no inline dates, links or source labels at all; facts in plain sentences; sources go in one «sources» block at the very end, or stay in my topic files. keyword links (a wiki article on the word itself) are fine, he asked for those
- 📌 conflict, named: `x-cloud-chat:research`'s print says «each fact with its number and a link»; in this project his rule wins: numbers yes, links and dates no
- 📌 conflict, named [groom, 2 Nov 2026]: the fleet rule «every named web resource is a link» loses to this in research answers here; links go in the end «sources» block
- dates in anything he reads: words, «2 Oct 2021», «Sep 2019», never ISO `2021-10-02`
- source labels: a spoken name, «Steam, 2 Oct 2021», «Hello Games patch notes, Jul 2025»
- ISO stays fine in paths, file names, ids and my own side-notes he never reads (index log lines)
- applies to answer files, his claude docs, and chat replies with sources
<!--
why: iso strings and slug-like labels turn into digit soup when spoken.
-->
