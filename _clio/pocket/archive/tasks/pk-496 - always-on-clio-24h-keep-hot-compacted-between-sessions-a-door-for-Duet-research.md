---
id: PK-496
title: >-
  always-on clio: 24h keep hot, compacted between sessions, a door for Duet
  (research)
status: done
assignee: []
created_date: '2026-12-13T12:47:11Z'
updated_date: '2026-12-15T14:21:01Z'
labels:
  - s
dependencies: []
priority: later
type: task
ordinal: 101000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
the 24-hour clio trial, its plan in one place so dima never repeats it (PK-496:W7).

## the idea (W1–W6)
- clio stays on for 24 h; keep hot pings her every 50 min, so the cache stays warm
- after a work block she is compacted, so each ping reads a small context and costs little
- she becomes the always-on fleet agent, and Duet (dima through it, from the phone) can knock any time
- first try: Mon 14 Dec, after the weekly reset; the next day dima asks how it went and clio checks herself

## cost (inference, unmeasured)
- a ping re-reads the cached context: ~40k tokens at the cache price, ~29 a day, about 0.1 % of a typical day

## the gotchas to design for
- memory loads only at start: an edit from another thread, a wing or a lane never reaches a 24-h clio; needs a reload door (a re-read of the changed leaves at each ping or each prompt)
- boot and halt assume a fresh daily session: which parts run at a day's turn without a restart
- the 5h and weekly windows: idle pings must never be the thing that hits a cap
- compaction loses the day: the handoff (CST) is written before each compact

## the research before the trial
- how people run long-lived Claude Code agents: cron vs keep-alive, compaction cadence, memory refresh, failure recovery
- the done test: a full day on, the next morning clio names what went stale and what broke
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
14:47 groomed:
PK-496:W1 (2026-12-13 14:46, dima): an idea for you: today I stop you each time and boot you fresh; what if I leave you on for 24 h, with keep hot keeping you alive? ❓ how expensive would that be?
PK-496:W2 (2026-12-13 14:46, dima): in that mode you could be a kind of always-running fleet agent, and Duet could always knock to you too (me, through it).
PK-496:W3 (2026-12-13 14:46, dima): ❓ when I finish with you I could compact you, so keep hot pings you on a low context and spends stay minimal: would that work?
PK-496:W4 (2026-12-13 14:46, dima): it's only an idea, and probably worth a research on how to properly set up a 24-h running agent, with good best practices.

14:55 groomed:
PK-496:W5 (2026-12-13 14:54, dima): I know that gotcha: I sharpened you the whole time with the current boot model in mind, starting you fresh each time and stopping you when we finish the day; that's why the 24-hour version is an idea that needs sharpening and probably research on how to actually run a 20- to 24-hour version of you.
PK-496:W6 (2026-12-13 14:54, dima): I expect some glitches, so let's try: I leave you on for 24 hours, and the next day we ask you how you're doing, and you check up on yourself; probably not today, since today we spend 100 % of the weekly; it resets Monday, so we'll likely try it tomorrow.

15:01 groomed:
PK-496:W7 (2026-12-13 14:59, dima): create a small pocket item with this 24-hour plan, so we grow and explore the idea without me repeating the why and how next time.

PK-496:W8 (2026-12-14 02:34, dima): tomorrow night clio stays parked with keep hot on until morning, to see how much weekly usage plain parking spends; the research on optimizing the always-on mode comes after, tomorrow or the day after

16:50 research landed: ~/frame/.scratch/always-on/{opus,exa,parallel}.md; headline: idle pings ~$0.25–2/day at API list prices (estimate), cc already idle-compacts at ~54 min over 200K; ranked practices in opus.md § Ranked; next: the 24 h trial plan with dima

PK-496:W9 (2026-12-14 16:52, dima): a small habit for the 24 h clio, v1, in a memory leaf: whenever I ask you to stay overnight, always compact first; keep hot pings are cheap.

PK-496:W10 (2026-12-14 21:32, dima): the boot and the halt were sharpened without 24 h mode in mind; both must work with it and without it: a fresh start without 24 h mode boots and halts as usual.
PK-496:W11 (2026-12-14 21:32, dima): in 24 h mode the halt properly finishes every running activity, then clio moves into a kind of watch mode; what she does there is not designed yet, we are probing it.
PK-496:W12 (2026-12-14 21:32, dima): a boot from 24 h mode (I come back in the morning after an overnight stay) moves clio from 24 h mode into day mode, when we run the lanes; the boot is adaptive.
PK-496:W13 (2026-12-14 21:32, dima): tomorrow: you start tilde and the herdr lane to finish them, and you and I tweak your halt and boot to work with and without 24 h mode.

PK-496:W14 (2026-12-15 00:17, dima): I have few ideas yet for what you could do in 24 h mode, since nothing runs at night for you to try or watch; for now it is a curiosity test.
PK-496:W15 (2026-12-15 00:17, dima): still, it is good to have you flexible, also for shift mode when you could run a lane; I will try leaving you with a lane for one night, and you observe for yourself how you behave during the night and what is with you in the morning.
PK-496:W16 (2026-12-15 00:17, dima): in the morning you report how many tokens you spent during the overnight watch; then I most likely stop you and boot you fresh, so the skills that stuck to you overnight do not ride the whole day.
❓ PK-496:W17 (2026-12-15 00:17, dima): what is the full list of skills that currently stick to you and get through the compaction?

01:08 clio: dima at 01:08 leans to a dedicated 24 h thread, maybe as an option, to be calculated; the skill pile (23 after a day) blurs attention, boot and halt stay loaded all day

16:20 moved to linear: FRM-754 (someday), his 16:17 word: fold the trial, no actions now

ticket: FRM-754
close: folded into FRM-754 as a someday ticket on dima's 16:17 word

close: PK-496:W1–W17 moved to FRM-754 as FRM-754:W1–W17, his 16:17 words joined as W18–W19
<!-- SECTION:NOTES:END -->
