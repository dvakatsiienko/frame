---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-11-29T16:24:20Z'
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
- [ ] #1 f142 your one listening session on speak: cut-off sound, double read, pauses (FRM-288:W22) — with: dima
- [ ] #2 f139 FRM-596: the seat switch, 3 test lines and 4 gaps left (its 25 Nov comment) — with: dima
- [ ] #3 f150 mini boot: how herdr marks a message as a proposal, FRM-582 herdr half — with: dima
- [ ] #4 f165 UA trial: one rerun after a mods change, its cost against the first (stress list) — parked: 2026-11-29
- [ ] #5 f166 blueprints: diagram-design taste rules on excalidraw boards (grid, ≤9 boxes, right angles) — parked: 2026-11-29
- [ ] #6 f156 FRM-289 exit 6: the 200-read run, a read only — on: 2026-11-29 — parked: 2026-11-29
- [ ] #7 f35 ⏳ designer interview for herdr (FRM-591) — waits for: FRM-591
- [ ] #8 f106 ⏳ herdr-lane-3 spec archives with its last open section — waits for: FRM-620
- [ ] #9 f111 ⏳ FRM-407 fresh-eyes: a trial round on speak v2 first screen, then the verdict — waits for: FRM-407
- [ ] #10 f134 ⏳ herdr wisp: a triple click takes one visual line, fixed upstream, waits a herdr release — waits for: FRM-655
- [ ] #11 f145 ⏳ stray 2nd chore: x lane gate passes on any herdr file (lefthook.yaml:128) — waits for: FRM-707
- [ ] #12 f160 📅 Monday: the stray's cli batch (FRM-707, FRM-572) with a parked verifier — on: 2026-11-30
- [ ] #13 f148 📅 CPU on Monday's four lanes: his read, still an open topic (FRM-678 want line) — on: 2026-11-30
- [ ] #14 f151 📅 resume speak and herdr from their handoffs, the missed reviews first, then build — on: 2026-11-30
- [ ] #15 f152 📅 speak: kokoro marks' wire shape, your pick before slice 62 (FRM-290) — on: 2026-11-30
- [ ] #16 f155 📅 bun migration lane, grilled with wing 1, prepped; who runs it is his word — on: 2026-11-30
- [ ] #17 f168 📅 Monday: the herdr lane resumes with FRM-713 first, sealed at its resume, then its handoff queue — on: 2026-11-30
- [ ] #18 f171 📅 Monday with wing 1: grill your cv and plan its build (his «important», moved 17:59) — on: 2026-11-30
- [ ] #19 f173 📅 Monday: main coordinates only, a dated line in FRM-368 each mode day; wing 1 on his word — on: 2026-11-30
- [ ] #20 f172 📅 FRM-368 tilde: the retro over 26 Nov + Mon–Tue–Wed, then the cut grill — on: 2026-12-02
- [ ] #21 f146 📅 FRM-677 exit 6: 7 days of asks, none hiding what dima must read — on: 2026-12-03
- [ ] #22 f132 📅 read the first week's typed look and test asks (mods spec after-merge) — on: 2026-12-04
- [ ] #23 f137 📅 orbit asks: 7 days of real ones hold a title, a body and a pick (FRM-695 exit 10) — on: 2026-12-04
- [ ] #24 f110 📅 usage trial, all-fable, a fable reset only at fable 100 %: the 3-week verdict — on: 2026-12-11
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
13:19 groomed lines of 26 Nov, each landed:
PK-349:W2473 (2026-11-26 12:53, dima): stray's handoff is relevant? ❓ → landed: answered on the board / in the 13:1x replies
PK-349:W2474 (2026-11-26 12:53, dima): in a boot message tell what stray could do today. → landed: answered on the board / in the 13:1x replies
PK-349:W2475 (2026-11-26 13:11, dima): FRM-360: is this about my wish for a pretty board/stats look with charts in cli? if yes - snooze it, and remove its milestone. ❓ → landed: answered on the board / in the 13:1x replies
PK-349:W2476 (2026-11-26 13:11, dima): i do not see assumptions in herdr yet. (not implemented). → landed: answered on the board / in the 13:1x replies
PK-349:W2477 (2026-11-26 13:11, dima): FRM-660: sign it so it can be picked up by someone, or maybe a stray. → landed: answered on the board / in the 13:1x replies
PK-349:W2478 (2026-11-26 13:11, dima): FRM-660: summon it only if more scope for a bigger batch appears for stray. → landed: answered on the board / in the 13:1x replies
PK-349:W2479 (2026-11-26 13:11, dima): FRM-707: what is it? looks like a freebie? ❓ → landed: answered on the board / in the 13:1x replies

13:26 homes, corrected: W2473 answered on the boot board (the stray's handoff is stale) · W2474 → clio:boot SKILL.md, the 🐕 stray line (a7d52c1b) · W2475 → FRM-387 holds his charts wish (someday, no milestone); FRM-360 left its milestone · W2476 → FRM-620:W88 · W2477–W2478 → FRM-660 already built, o2 · W2479 → FRM-707 signed, held for a stray batch

13:27 homes: W2480, W2481, W2482, W2483, W2484, W2485 → FRM-360 out of its milestone, milestone deleted (13:16); herdr codie answer in the 13:17 reply

13:59 PK-349:W2484 and PK-349:W2485 (2026-11-26 13:16, dima): so the verifier completed his part but codie did not wake up? → answered 13:17 (it woke at 13:02; its turn had ended on its commit's checks), the gap a herdr wisp in herdr-lane-3's lane plan

14:00 home: PK-349:W2485 so the verifier completed his part but codie did not wake up? ❓ → answered 13:17

14:00 home: PK-349:W2484 so yes, he is working, but he was 20m inactive when i wrote to him. → answered 13:17, the herdr wisp in herdr-lane-3's lane plan

14:00 homes:
PK-349:W2480 (2026-11-26 13:16, dima): FRM-360 — looks like another type of «my wish for cli»? not charts, but this ticket is about functionality more useful for me, right? ❓ → FRM-360 out of its milestone, the milestone deleted 13:16
PK-349:W2481 (2026-11-26 13:16, dima): that was an experiment idea. i am not planning it soon. → FRM-360 out of its milestone, the milestone deleted 13:16
PK-349:W2482 (2026-11-26 13:16, dima): so remove it out of a mil and close a mil. → FRM-360 out of its milestone, the milestone deleted 13:16
PK-349:W2483 (2026-11-26 13:16, dima): it will not be done soon most likely, no need for a parked mil. → FRM-360 out of its milestone, the milestone deleted 13:16

19:08 dima o12 steer: «I think Monday will be the test because I think we will have four lanes on Monday… today I saw a red CPU … a few times a day … much calmer than it was before. I treat the current picture as acceptable but I still think that we are somewhere near the edge… Any uncareful move will roast my CPU again so this area is not solved. It is an open topic currently.»

PK-349:W2486 (2026-11-29 13:10, dima): /clio:boot mini mode. we have ~7% weekly window ctx budget for cleanin/planning seession today.
PK-349:W2487 (2026-11-29 13:10, dima): my goal is to close all your tails, grill all stuff needs to be cleared, so all lanes are green for tomorrow.
PK-349:W2488 (2026-11-29 13:10, dima): then, i'll drop on you my side asks, many of them realted to current or future planes/plans or just questions to search/test stuff etc. we process them one by one.
PK-349:W2489 (2026-11-29 13:10, dima): let's start with booting and tell me the tails you have that we can solve via /clio:lowtide .
PK-349:W2490 (2026-11-29 13:10, dima): from what i remember, thursday before boot you told at least one grill is pending for one of the lanes.
PK-349:W2491 (2026-11-29 13:10, dima): today standing: you are not allowed do create tails for yourself. we have no lanes planned. although you can summon stray and propose work for him.
PK-349:W2492 (2026-11-29 13:10, dima): +2 days to all test drives/gated events/reviews - there was no activity for 2days this week.
PK-349:W2493 (2026-11-29 13:17, dima): which version? ❓
PK-349:W2494 (2026-11-29 13:17, dima): i just installed 1.9.161.
PK-349:W2495 (2026-11-29 13:17, dima): how do you handle changedetector refreshes/closes? ❓
PK-349:W2496 (2026-11-29 13:17, dima): for example if this steamac issues is solved - do you autoclaen watched items or they get cluttered? ❓
PK-349:W2497 (2026-11-29 13:17, dima): if cluttered - how to have changedetector autocleaning mechanism? ❓
PK-349:W2498 (2026-11-29 13:17, dima): this is a place that would be better to keep tidy.
PK-349:W2499 (2026-11-29 13:17, dima): because if not-you will keep dupe-updating me and do double work, not goodl.
PK-349:W2500 (2026-11-29 13:17, dima): ok do this now
PK-349:W2501 (2026-11-29 13:17, dima): then this
PK-349:W2502 (2026-11-29 13:17, dima): then this
PK-349:W2503 (2026-11-29 13:17, dima): then few more chorse asks
PK-349:W2504 (2026-11-29 13:17, dima): then this when i ask
PK-349:W2505 (2026-11-29 13:31, dima): in mini boot what is your policy of summoning crow and helga? do you summon them? if yes - at which conditions? ❓
PK-349:W2506 (2026-11-29 13:31, dima): good,
PK-349:W2507 (2026-11-29 13:31, dima): remind what the ask was? ❓
PK-349:W2508 (2026-11-29 13:31, dima): why? ❓
PK-349:W2509 (2026-11-29 13:31, dima): i think mini boot is exactly the good time for changedetector review, because in mini mode we usually solve chores and plan,
PK-349:W2510 (2026-11-29 13:31, dima): so add changedetector review to boot mini — open your miniboot message with changedetector review.
PK-349:W2511 (2026-11-29 13:31, dima): and let's do it right after we solve this grill fully.
PK-349:W2512 (2026-11-29 13:31, dima): then, do another ask about «learn anything» (i will drop), before next grill we planned.
PK-349:W2513 (2026-11-29 13:31, dima): you did not answered about crow and helga.
PK-349:W2514 (2026-11-29 13:45, dima): summon crow, and consult with it on a grill before finishing it.
PK-349:W2515 (2026-11-29 13:45, dima): grill - looks good
PK-349:W2516 (2026-11-29 13:45, dima): why i do not see helga in antenna? ❓
PK-349:W2517 (2026-11-29 13:50, dima): this is not good.
PK-349:W2518 (2026-11-29 13:50, dima): how to make you summon everyone consistently so you never forget? ❓
PK-349:W2519 (2026-11-29 13:50, dima): i currently use herdr 99% of time and want to see everyone here only.
PK-349:W2523 (2026-11-29 14:05, dima): and btw — when we do changedetector review, i expect CTA's from you on changed items.
PK-349:W2524 (2026-11-29 14:05, dima): whenever you see updates about areas we are active in, you should propose what we can do/change on our surfaces based on the updates.
PK-349:W2525 (2026-11-29 14:05, dima): let's triage noise so maybe something is cleared out? ❓
PK-349:W2526 (2026-11-29 14:44, dima): herdr - so stray finding to be solved by a lane tomorrow? ❓
PK-349:W2527 (2026-11-29 14:44, dima): o3 - who draws? ❓
PK-349:W2528 (2026-11-29 14:44, dima): and who drawn our excali board? ❓
PK-349:W2529 (2026-11-29 14:44, dima): i want a clean a/b test with and without a skill.
PK-349:W2530 (2026-11-29 14:44, dima): also diagram design - does it needs special wiring? ❓
PK-349:W2531 (2026-11-29 14:44, dima): i remember impeccable had some tricks to work properly it needs to be initted per app, seed product.md etc.
PK-349:W2532 (2026-11-29 14:44, dima): does diagram design needs any wiring? and configuring? ❓
PK-349:W2533 (2026-11-29 14:44, dima): i saw it at least have some settings.
PK-349:W2534 (2026-11-29 14:44, dima): at least font.
PK-349:W2535 (2026-11-29 14:44, dima): it usese serif from what i saw by default, i want sans-serif.
PK-349:W2536 (2026-11-29 14:44, dima): what else settings are tweakable? ❓
PK-349:W2537 (2026-11-29 14:44, dima): does it have some sort of a way to peek into full list of tweakable stuff. ❓
PK-349:W2538 (2026-11-29 14:44, dima): let's properly install and, test drive and configure.
PK-349:W2539 (2026-11-29 14:55, dima): and let's configure.
PK-349:W2520 (2026-11-29 13:31, dima, o8 steer): is it a freebie? can you solve? or stray? ❓
PK-349:W2521 (2026-11-29 13:31, dima, o8 steer): and btw - what stray could solve today? ❓
PK-349:W2522 (2026-11-29 13:31, dima, o8 steer): let's process this after the grill

17:40 reopened f161 as a dated line: the parked herdr codie's handoff queue never named FRM-713 (wishkeeper 17:39)

18:04 f155 bun: Monday's lanes start without bun; dima decides who runs it around midday, main or wing 1 (his 17:59)

18:24 f155 bun: the spec is written first thing Monday, before the summon; Monday aims at all three slices (FRM-148:W62)
<!-- SECTION:NOTES:END -->
