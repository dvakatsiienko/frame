---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-12-04T16:11:12Z'
labels:
  - s
  - clio-main
dependencies: []
priority: now
type: task
ordinal: 1000
---

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 f132 read the first week's typed look and test asks (mods spec after-merge) — parked: 2026-12-04
- [ ] #2 f137 orbit asks: 7 days of real ones hold a title, a body and a pick (FRM-695 exit 10) — parked: 2026-12-04
- [ ] #3 f223 lanes Monday: a speak codie in bytes, then a frame codie for mods, then herdr (o6) — parked: 2026-12-04
- [ ] #4 f226 seal FRM-717 (herdr slot 2) before the mods codie, morphed, reaches it — parked: 2026-12-04
- [ ] #5 f228 ⏳ mods codie → herdr: rename, glide swap, FRM-654 — waits for: the mods sixth sense clean — parked: 2026-12-04
- [ ] #6 f203 ⏳ names: read the herdr codie message name and the cli pane names at their next start — waits for: the summon
- [ ] #7 f35 ⏳ designer interview for herdr (FRM-591) — waits for: FRM-591
- [ ] #8 f106 ⏳ herdr-lane-3 spec archives with its last open section — waits for: FRM-620
- [ ] #9 f111 ⏳ FRM-407 fresh-eyes: a trial round on speak v2 first screen, then the verdict — waits for: FRM-407
- [ ] #10 f134 ⏳ herdr wisp: a triple click takes one visual line, fixed upstream, waits a herdr release — waits for: FRM-655
- [ ] #11 f218 ⏳ annotation door: W2664–W2665 join FRM-723's wish block at its next touch — waits for: FRM-723
- [ ] #12 f224 📅 FRM-696 hang-heal: read the 3-day shadow diff, then slice 2 with a sixth sense — on: 2026-12-07
- [ ] #13 f204 📅 cli wisps exit 5: cold x-go runs a week under 190 (from 227), read from the budget log — on: 2026-12-08
- [ ] #14 f213 📅 api credit ends: until then spend it (f211, f216 in notes), then re-read how it renews — on: 2026-12-08
- [ ] #15 f221 📅 FRM-730 trial: thread resume a fortnight on, his verdict (adopt, shrink or delete) — on: 2026-12-15
- [ ] #16 f217 📅 slice trial: at most two slices a pr (W2601), read its effect on merges at the halt — on: 2026-12-16
- [ ] #17 f214 🦥 FRM-368 tilde: the retro over 26 Nov to 2 Dec, then the cut grill — later: dima 14:20 («in a few days»)
- [ ] #18 f227 🦥 FRM-697 glide rethink: the shape-idea grill with dima — later: dima 18:10 («later, not in the mood right now»)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-349:W2701 (2026-12-04 13:19, dima) boot mini; no lanes today: we plan and solve chores.
PK-349:W2702 (2026-12-04 13:19, dima) ingest your handoff if you need it.
PK-349:W2703 (2026-12-04 13:19, dima) we resume lanes at about the start of next week anyway.
PK-349:W2704 (2026-12-04 13:19, dima) for now, boot as usual in mini, summon crow and park.
PK-349:W2705 (2026-12-04 13:19, dima) i'm afk brewing coffee and making breakfast; when i'm back we start solving.
PK-349:W2706 (2026-12-04 13:19, dima) ❓ i updated herdr to 0.1.20 — anything interesting there?
PK-349:W2707 (2026-12-04 13:37, dima) the free api credit still has about $100 left: use it.
PK-349:W2708 (2026-12-04 13:37, dima) ❓ can crow run on the api credit?
PK-349:W2709 (2026-12-04 13:49, dima) before we move to my cv, let's first solve the plan for unpausing the lanes on Monday, or any time in the future.
PK-349:W2710 (2026-12-04 13:49, dima) I will resume the lanes; we have three parked and paused: herdr, cc mods and speak.
PK-349:W2711 (2026-12-04 13:49, dima) the speak lane is almost done, and the cc mods lane is almost done too, with a few chunks left; then herdr is left. it has the most in its queue, but there is not much left for herdr either.
PK-349:W2712 (2026-12-04 13:49, dima) ❓ how do we solve the leftover tails optimally and efficiently? the straightforward way starts three lanes and lets them finish one by one, each doing some minor stuff, and we pay the context cost in tokens for each lane.
PK-349:W2713 (2026-12-04 13:49, dima) ❓ instead we could reuse one lane: start the speak lane and let it finish speak v2 fully, then switch it to cc mods to finish them, then switch it to herdr mods. is this a good idea? would it work?
PK-349:W2714 (2026-12-04 13:49, dima) I ask because I want to plan the taxonomy around my moves.
PK-349:W2715 (2026-12-04 13:49, dima) I run cc on the $200 plan and it ends tomorrow; I will resubscribe to the $100 plan, so I will have less usage. that's why I ask about token optimization.
PK-349:W2716 (2026-12-04 13:56, dima) ❓ lanes: what about the spawn place? the folder where you summon a cc matters. where should we summon it so it covers everything efficiently, or is that not so important?

PK-349:W2717 (2026-12-04 14:41, dima) I asked about starry because I'm thinking in parallel about where to spend the leftover weekly usage: about 9 % is left, which is roomy for you alone.
PK-349:W2718 (2026-12-04 14:41, dima) today with you we will spend up to about 97–98 %, so a few percent stay left at least this evening; I plan to finish with you at about 7 pm.
PK-349:W2719 (2026-12-04 14:41, dima) I'm thinking about some useful parallel work. starry has nothing, so maybe a parallel lane, maybe speak; I'm still picking.

PK-349:W2720 (2026-12-04 14:50, dima) I would like speak to be fully finished today; let's see if we can make it.

PK-349:W2721 (2026-12-04 15:09, dima) speak stats: the current day's breakdown popup is open by default and a day's popup opens on click; change it: 1. it works on hover instead; 2. it is not shown by default unless hovered.

PK-349:W2722 (2026-12-04 15:37, dima, on the speak stats refresh) confirmed it updates on a page refresh but not when a read-aloud ends. can I have it more live, at least an auto refresh on each read-aloud end? it is based on react query? how do we make it update live in a good way?
<!-- SECTION:NOTES:END -->
