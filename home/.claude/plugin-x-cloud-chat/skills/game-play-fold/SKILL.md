---
name: game-play-fold
description: load when dima says «fold», «fold everything» or «wrap up» in a 🎮 play thread or 🔍 game thread of the «stuff» project — the thread's last turn.
---

# game-play-fold — end a game thread, nothing lost

`game-play-boot` opens a thread, this ends it: everything folded, the thread resolved [dima 3 Nov 2026]. on «fold», run it without asking. the next thread boots from the folder alone. a game that is finished goes to `game-finish` instead. where answers go: `game-play-boot` § 3; the look of his doc: [../game-seed/references/dima-doc.md](../game-seed/references/dima-doc.md).

- [dima 13 Oct 2026] he runs threads short: «fold everything», sign off, a fresh thread. the game folder is the shared store every new thread reads first, so no CST handoff inside this project
<!--
why: a CST on the mac reaches one thread and only while the mac is linked; the folder reaches every thread and the coordinator.
-->

## 1. live numbers first

- trophies and progress from the `firelink` tracker; never stored as current state, only as a dated log line

## 2. sort the thread into the folder

`/mnt/project-files/games/<game>/`; re-read each file just before patching, patch in place, never rewrite a whole file.

- his words and in-game reports → `corrections.md`, dated, newest first; his reports win: an older line it beats is marked superseded, never silently overwritten
- decisions, one line of why each → his doc `dima-<game>` in place, after a `sinceRev` read; a superseded line struck through with its date
- where he is and the exact next step → the «▶ next» block at the top of `index.md`, rewritten; a step waiting on him reads «waiting on you: …»
- facts learned → the topic file (`trophies.md`, `tips.md`, …), each sourced or marked 🔎
- tool gotchas paid for → one line each under `## 🔧 gotchas` in `index.md`
- one dated line in `index.md`'s run log
- taste, verdicts, the journal → project memory (`games-journal`, the taste files), never the folder; a new rule of how game threads work → the game skill that owns it (`x-cloud-chat:author-memory` first), memory keeps only a pointer

## 3. sweep once more

- [dima 25 Oct 2026] the 📬 q&a tab, open comments on every tab, `dima-games-inbox` (this game's and «any game» items): answer, then delete the swept inbox items; a fold empties his inbox items for that game
- 📌 answered q&a pairs are his to clear

## 4. the last reply, then resolve

- one reply: what went where, each file linked, and «safe to start a fresh thread»
- `set_thread_resolved` true; the thread name stays `🎮 <game> ✦ N`
