---
name: game-seed
description: load when dima picks his next game, says «seed», «set up», «prep» or «start» a game, or asks for his doc or file for a game he is starting — in any thread, before writing its project files or his dima-<game> doc.
---

# game-seed — seed a game before he presses start

this skill is the order and his seed rules. [dima 16 Oct 2026] he wrote a 15-minute seed prompt for nms and wants it reusable so he never retypes it, flexible by game size. [dima 8 Nov 2026] every seed goes through this skill, in any thread, no exceptions. his doc's look and tabs: [references/dima-doc.md](references/dima-doc.md); trophy sources: `firelink` § 2.

📌 every missable and run-shaped requirement is verified by two sources before it reaches his doc; a miss costs him a full replay.

## his seed rules, any size

- one playthrough: batch trophies, never plan replays of the game or missions when a single run can carry them
- run-shaped requirements (modes, duo, difficulty, new-game-only) go at the very top, before he starts. beyond lesson: duo mode forced a second full run; known upfront, run 1 would have been duo. [dima 17 Oct 2026] he called those replays «too much», worse in a mechanically boring game: weigh replay cost against how much he enjoys the gameplay itself
- grindy, tricky and time-gated trophies first in the route (slight spoilers ok); natural-progression ones left to him, listed briefly
- «chill» = no sweat and no needless replays; trophies are a side chore, the game comes first
- L games [dima 16 Oct 2026]: «smooth, not turned off»: cut friction, keep the economy and progression; never free crafting or purchase presets. qol and grind-skipping «sneaky» moves welcome, no early overpowered builds, only enough to cancel grind
- pre-start brief: missables, run-shaped stuff, settings to pick at new game, and the surprise trophies below
- 🕵️ surprise trophies [dima 2 Nov 2026, cloudpunk ✦ 1]: a trophy you can't track in-game (visit every location, talk to every npc, a collectible with no counter), so finding it after the story means a tedious cleanup. cloudpunk's Nivalis Tourist (100+ locations, no visited list): «I would then discover it after I finished the game… It isn't cool». flag each one and give him a checklist from the start
  - [dima 8 Nov 2026, cloudpunk finish] his standing rule: «try spot trophies like this and warn me upfront that some stuff have to be tracked right away». scan the whole list, warn him before he starts, open the checklist tab on day one, never later; that time the checklist only saved him «by luck and my spotting»
  - [dima 14 Nov 2026, ats ✦ 1 batch A] two nets, on purpose: `game-research` asks the researchers for these by name, and this skill puts them in 🚀 main (not only the trophy tab) and names them in the seed reply, «it must be visible for me». the rule is copied in several places deliberately: a missed one costs «a number of hours spent on some boring cleanup chore»
<!--
why: he plays for fun, plats on the side, and hates replaying even great games.
-->

## 1. boot

- mac link first (`connect_device` if `start_process` is missing, end the turn)
- `firelink` tracker: owned, platform, ps4 vs ps5 list. a never-launched psn game is a bare `CUSA` id with no trophy list yet
- `grep -ril "<game>" /mnt/project-files/games/`: research may already exist; none with its 🕵️ line → run `x-cloud-chat:game-research` + `x-cloud-chat:research` first, in this thread

## 2. the trophy truth

- [2 Nov 2026] psnprofiles guide fetched by me through the mac, comments included (corrections surface there); find it with `WebSearch site:psnprofiles.com/guide <game>`; his paste (an attached .txt) is the fallback. parse it → `trophies.md`, then research around it; the raw dump is never kept in the folder
- powerpyx for gaps; no guide there → say so, never guess a url
- two trophy lists (ps4 + ps5) → name both and which one he earns
- a disagreement → a 📌 callout naming both sides, the safe play first
- 🕵️ tag every surprise trophy (rules above); signals are a guide saying «note down» or «keep track», and a rarity far below the story trophies

## 3. size — propose S or L, he confirms in a word

- S, small or linear (beyond, limbo): `index.md` + `trophies.md`; his doc = 🚀 main (the route) + 🏆 trophies + 📬 q&a; no tips, no cheats, no tools
- L, sandbox or long (nms, elden ring): adds `platform.md`, `mechanics.md` or `economy.md` as needed; a doc tab per topic (tips, get-op-early to cut grind, best wiki, solid tools)

## 4. files

- mine: `/mnt/project-files/games/<full-kebab-name>/index.md` (fixed sections), `trophies.md` with the whole guide, the cross-check and sources
- his doc `dima-<full-game-name>`, one doc in tabs:
  - 🚀 main: run-shaped requirements and new-game settings first, then a «🕵️ track from the start» block for the surprise trophies, then missables in the order he meets them, then tips
  - 🏆 trophies: progression order, grindy and missable first
  - 📬 q&a
  - a checklist tab for a surprise trophy with a long list (cloudpunk 🗺️ locations), at seed time
- remind him once to switch the doc to serif

## 5. hand-off

- memory `games-queue-now`: the pick, platform, doc url
- the reply or the 🎮 thread opener (`game-play-boot` § 4–5): his doc + `dima-games-inbox` linked and attached, then a short pre-start brief
- 📌 the reply names every 🕵️ surprise trophy and what to log from day one, or says «none found»; the 🚀 main block alone is not enough, he has to see it
