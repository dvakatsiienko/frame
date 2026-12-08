# his docs — Claude Docs, the look, the sync, the q&a ritual

his view of a game is a Claude Doc; the repo is cc's side. contents: the two sides · the tools · when the doc changes · tabs · the look · the layout · read-aloud · the q&a ritual · comments

## the two sides

- [dima 16 Oct 2026] «my file is human readable and optimised for me. everything else is your side, keep it efficient for you»
- 🧑 his side: one Claude Doc per game he plays or plans, `dima-<full-game-name>`, its id on the game's `index.md` line 4 (`doc:`); two shared docs, `dima-games-scores` and `dima-games-inbox`, ids in the repo's `README.md`
- 🤖 cc's side: every file in the repo; the doc is a distilled dupe of it, never the only copy [dima 17 Oct 2026]
- he clears settled parts to keep it small; the files keep everything; his own additions fold into the files on the next read
- a done trophy leaves his doc at once (pre-approved); its record stays in the game's `trophies.md` and the `index.md` log

## the tools

- the Claude Docs tools are deferred: `ToolSearch` `select:mcp__claude_ai_Claude_Docs__read,mcp__claude_ai_Claude_Docs__update,mcp__claude_ai_Claude_Docs__batch,mcp__claude_ai_Claude_Docs__query,mcp__claude_ai_Claude_Docs__guide` once per session
- a doc id from `doc:` → `read` with `ref {"object":"project","id":"<id>"}` lists its tabs; a tab's body is `read` with `ref {"object":"node","id":"<content id>"}` and `container {"kind":"project","id":"<id>"}`
- `guide` `topic.editing` and `topic.comments` before the first edit or reply of a session
- he edits between sessions: read the tab fresh right before every edit
- a tab link for him: `https://claude.ai/artifact/<id>#<tab file id>`
- an export (the finish): `export` per tab, markdown, written byte-exact; a line starting `: ` is escaped `\: ` on a rebuild

## when the doc changes

the doc changes only when what he reads changes; everything else stays in the files:

- an answer to a ❓ in 📬 q&a, or a reply to his comment
- a new ▶ next (where he is, the next step)
- a fact he reads in a tab: a missable, a trophy step, a tip he uses while playing, a correction to a line already there
- a done trophy or step leaving the doc
- new content beyond these (a new tab, a new section) is proposed in one line first and added on his yes [proj instructions, 3 Nov 2026]

## tabs — one doc per game

[dima 25 Oct 2026] separate docs load slowly, tabs are fast; one predictable doc to pin per game.

- tab 1 = 🚀 main, his tab: the most essential compact info + his flowlog (✍🏼 notes and to-do list, never touched)
- tab 2 = 📬 q&a
- then one tab per topic (nms: 🧭 expedition, 🔥 refining, 🛸 your fleet, 💰 farming and trading, 🏡 base building, 🏆 trophies); a main section that grows becomes its own tab
- 🏆 trophies (PSN) or 🏆 achievements (Steam); a checklist tab for a long surprise trophy (cloudpunk 🗺️ locations) at seed time
- answered q&a moves to «📬 q&a stash» only on his yes
- tab layout: `#` emoji title, `##` emoji sections each followed by `---`, `###` for sub-parts

## the look

- 🔤 serif, always [dima 16 Oct 2026]: «make all content serif in docs (both body and titles) always»; an agent sets only `tabsLocation`, he switches the font in the doc menu: remind him once per new doc
- 🖼 images the opposite [dima 21 Oct 2026]: charts and rendered images in a clean sans (Inter, Futura)
- 🎛 the emoji set [dima 22 Oct 2026: «not random»], one meaning everywhere: 💬 answer, ❓ his question, 📎 attachment or pointer, 📌 caveat, ⚠️ outdated or harmful, 🔎 unverified or inference, ✅ done, ➡️ next step, 🔁 sources or maintenance, 🧾 steps or recipe, 💰 money, 🧮 maths; the tab and status ones: 🚀 main, 📬 q&a, 🏆 trophies, ⚡ tips, 🔧 notes for claude, 🧭 how hard, ⏱ how long, ▶ next, 🏁 status
- game-specific emoji sparingly, one per item that has a natural one (🔮 gravitino ball, 🚢 freighter)
- the fleet's output rules hold in his docs too: links inline, an emoji-led list line keeps its `-` bullet, no md tables (the scores table is his named exception), no `·` separators
<!--
his 8 Dec 2026 grill (FRM-738 Q5): the old doc rules «no inline links» and «no bullet on an emoji-led line» were the desktop app's lagged state; today's fleet rules replace them.
-->

## the layout [dima 15 Oct 2026]

guides that read clearly: not too bare, not over-explained. the approved model is chorus's main tab, `games/chorus/doc/01-dima-chorus.md` in the repo («new format reads much better»).

- inside a tab, fixed order: callout → 🎯 left → ▶ next → body → ⚡ tips → 🔧 notes for claude; unused sections dropped, the order never changes
- top: `#` title with an emoji, then a `>` callout with the live state in one or two lines (what's left, tracker numbers, the date in words)
- then two or three bold-labelled one-liners (🧭 **how hard**, ⏱ **eta**, ▶ **next**)
- sections: `##` with an emoji, separated by `---`; one `###` per trophy or task, with an emoji and «name — tier, rarity»
- under it: short prose, 1–2 sentences per paragraph, a blank line between; every line break needs a blank line (else the «overcompacted» look)
- bullets only for a real list, never a wall of them
- 📌 [dima 24 Oct 2026] bold the key items in a step: what to get, farm, buy, sell or craft, and targets (`**30 Condensed Carbon**`)
- caveats in `>` callouts with 📌 or ⚠️
- [dima 18 Oct 2026] a «what to do next» line is `➡️ **next**:` with only the next picks; done history never goes in his doc
- missables and trophies in the order he meets them (early, mid, late, cleanup), each with where, when, the setup and the pitfall; story auto-pops get one line or none
- voice: to «you», plain short sentences, cc's view as «my take» or «I'd»; name the button; metric units; his own text (reviews, questions) never corrected, typos kept
- everything for cc, not him (file paths, tracker ids, unverified notes, maintenance) → a closing `## 🔧 notes for claude`; a visible 🔎 inline is fine when it changes what he does
- a fresh seed is about 7 KB over 3 or 4 tabs; research volume stays in the files

## read-aloud — anything he reads [dima 20 Oct 2026]

he plays text aloud (text-to-speech, F4); «steam 2021-10-02» in a source label «reads aloud badly».

- dates as words, «2 Oct 2021», «Sep 2019», never ISO; ISO stays in paths, ids and the files he never reads
- source labels as spoken names, «Steam, 2 Oct 2021», gathered in one `🔁 sources:` line at the end of a tab or an answer
- links: on the keyword itself (the wiki article on the item); key items, npcs, locations and bosses link to their best wiki (wiki.gg first, fextralife for souls)
- applies to his docs, answer files and chat replies with sources

## the q&a ritual — «let's play»

his trigger is «let's play» at a session's start [dima 8 Dec 2026, his pick: faster to type than «q&a»]; «q&a» runs it too. on it, for the game he names or the `status: playing` one:

1. `read` the game's doc: the 📬 q&a tab, every ❓ with no 💬 under it
2. `query` the comments of every tab, the rarely opened ones too (🏆 trophies), one call per tab body, in parallel; open = a root comment with no resolve and no Claude reply
3. answer each: the files first, then the web (a WebSearch for a few, research lanes for many or hard ones, `references/companion.md` § research)
4. write: 💬 indented right under its ❓, 🔎 on unverified bits, one `🔁 sources:` line, read-aloud; a comment gets a reply in its thread; a wish lands in the doc in place
5. fold every answer into the game's files (`SKILL.md` § 0) and commit
6. then stay parked and talk with him while he plays: game mode, from «let's play» until he asks for code work. he reads the thread beside his doc in the desktop app, where no board shows [dima 8 Dec 2026], so no orbit call at all (no asks, no phases): a pick or a question goes in the reply as one ➡️ line, and his own questions get full answers there, never slimmed. a code ask ends game mode, he moves to herdr, orbit resumes
7. answered q&a pairs are his to clear, never deleted by cc

the shared `dima-games-inbox` doc (id in `<kb>/README.md`; `?` a question, `do:` an ask) is swept only on his own ask for it, never inside «let's play» [dima 8 Dec 2026]; swept items are deleted there once answered.

## comments

- a doc comment never wakes cc; his comments are read in the q&a ritual above, on his word [dima 8 Dec 2026: manual for now, automated later only for what he finds himself repeating]
- a read shows `<highlight>` around text he highlighted: «this matters to me»
