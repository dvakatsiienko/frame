---
id: PK-480
title: >-
  desktop app off: the cw leftover exports, then the cloud chat plugin, mcp and
  memory-sync parts weighed
status: open
assignee: []
created_date: '2026-12-08T18:05:09Z'
updated_date: '2026-12-11T09:58:34Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 14000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
20:05 — his 20:04 drop, groomed:
PK-480:W1 (2026-12-08 20:04, dima): after firelink is proven, only a few remaining exports parked in projects/cw need care; we peek at them some day and solve them.
PK-480:W2 (2026-12-08 20:04, dima): when all is migrated, I'll move off the Claude desktop app for chatting nearly completely: kept only for quick one-offs and for cc threads in its Code tab, still useful sometimes through RC mode; I no longer summon native Code-tab threads there.
PK-480:W3 (2026-12-08 20:04, dima): a lot of maintenance burden falls off with it: the memory syncing flows and splits, maybe some memory lines; the cloud chat plugin and its mcp also come under question.
PK-480:W4 (2026-12-08 20:04, dima): lookout and firelink: I like them private but don't like a zoo of private repos. ❓ do you remember my «home folder» ask? that approach could solve the zoo by colocating stuff like firelink and lookout in a home folder (we could start from these two). how do you think?

20:27 — PK-480:W5 (2026-12-08 20:15, dima): the home folder is https://www.aihero.dev/the-home-repo-pattern in short; I drop more info when we get to build one (soon, I've wanted it for a while).

20:38 — firelink dedupe: asked of the «🎮 firelink» thread 8 Dec 20:38 on the free credit (dima: «if deduped successfully, leave a note in your pocket so you won't dedupe again»); its [done] lands after this clio stopped: at the boot, read it in that thread; done → this line says «firelink deduped 8 Dec, never again», and the 15 Dec reminder drops its dedupe part

20:56 — firelink deduped 8 Dec, never again: f637b86 (14 history files, ~140 duplicate lines, cloud-era lines, 45 «?» + 3 «⚠️» → 🔎; md 1,086 KB → 1,003 KB, 138 → 124 files; $7.89 credit). left on purpose: history/README + 2 _done records, sources/ and doc/ frozen, two conflicts marked (nms creative trophies 🔎, rl2 pillow ⚖️)

11:58 kept: 2026-12-11 — the cloud chat plugin and memory-sync parts still to weigh; out to linear at today's halt sort if untouched
<!-- SECTION:NOTES:END -->
