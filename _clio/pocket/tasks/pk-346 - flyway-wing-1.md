---
id: PK-346
title: 'flyway: wing 1'
status: open
assignee: []
created_date: '2026-11-07T12:03:00Z'
updated_date: '2026-11-30T16:54:27Z'
labels:
  - s
  - clio-wing-1
dependencies: []
priority: now
type: task
ordinal: 1001
---

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 f113 vellum lane (FRM-614): after the bun lane, its shape on dima's monday word — parked: 2026-11-30
- [ ] #2 f181 his cv: the grill and its build plan (his «important»), from main's f171 — with: dima
- [ ] #3 f185 FRM-696 hang-heal: the shape-idea grill, after his cv (his 12:21 word) — with: dima
- [ ] #4 f191 cv.pdf round with dima on 1 Dec, his 18:53 word: the Typst look refined beside Pages, how he edits it, Reactive Resume fallback (BYT-120) — with: dima
- [ ] #5 f93 ⏳ bytes#176 github-actions pr: merge it once renovate stability-days goes green — waits for: bytes#176 release age
- [ ] #6 f52 📅 FRM-465 exit 5: did a scheduled renovate run open the minors prs inside the wednesday window — on: 2026-12-02
- [ ] #7 f190 📅 FRM-706 lost-ping alarm: 7 days after its land, a true gap since? none → the cut to dima — on: 2026-12-07
- [ ] #8 f31 🦥 redraw the refresh-crew-coordinator board — later: dima 19:21
- [ ] #9 f32 🦥 FRM-525 cpu overload: the sudo read first, then the stopped-sessions A/B — later: dima, after herdr and speak v2
- [ ] #10 f33 🦥 FRM-537 perf probes: a menu to run when usage is spare — later: dima, after herdr and speak v2
- [ ] #11 f35 🦥 FRM-650 measuring, one solution: the shape-idea grill — later: dima 20:47 («later, more important grills first»)
- [ ] #12 f84 🦥 FRM-696 hang-heal: the full shape-idea grill — later: dima 15:08
- [ ] #13 f85 🦥 github event streams: is gh event listen worth it for our ci and pr watches — later: dima 15:08
- [ ] #14 f99 🦥 the guard, an emoji may allow anything (FRM-582:W94): a grill on his time — later: dima 16:55
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-346:W134 (2026-11-30 18:11, dima): go check up and tell me what's left to solve. on the old helga mentions: check with clio, she ran starry today, i think it is solved. on the two slow test files: maybe also solved? on fish (o1 steer): i think fish was checked by main? consult with main on what was done, so there is no double work.
PK-346:W135 (2026-11-30 18:21, dima): then let's do a lanes health check for tomorrow. you will do it, because you are main too: the main thread is overloaded with a lot of lanes, so let's do the health check with you instead. consult with main on today's progress, and let's check the lanes one by one.
PK-346:W136 (2026-11-30 18:21, dima): /clio:lowtide-peek-lanes: first speak + bun. then, when these two are healthy, herdr, then mods.
PK-346:W137 (2026-11-30 18:21, dima): important: consult with main clio before and after each lane is health-checked, because main holds lots of info on today's progress.
PK-346:W138 (2026-11-30 18:21, dima): on each lane, give a short brief of what the lane was able to do today, and roughly how much time each part took (measure by chunks or slices, so the report is not huge). i ask mostly because of the herdr text selection issue: i suspect it took nearly the full day of herdr activity. just for info.

PK-346:W139 (2026-11-30 18:29, dima): on today's speak timeline: good, but tell me how much time was spent on each part, instead of timestamps of when each part started and finished. i'm interested in how much time each part took.
PK-346:W140 (2026-11-30 18:29, dima): «🌗 cli (bun) 🔴»: why is cli red? fix it. and let's go herdr and mods at once.
PK-346:W141 (2026-11-30 18:29, dima, o1 steer): let's do how the tests use cpu, but i want it to be not redundant work, not work for work's sake. are you sure it will improve the perf of the tests? ❓ also look at what other cpu-related stuff is parked that the lane can take. from what i know, today my clio was measuring something related to performance. i had spikes today too: right now i see the cpu go red on my screen occasionally, so the problem is not fully solved. i agree that after the bun lane the lane can switch to the cpu problem, but i want their work efficient and not wasted. take a look yourself first at what is really worth spending effort on.

PK-346:W142 (2026-11-30 18:31, dima): a bun question: my clio told me today that the bun lane has some stuff better done on a calm surface, when no lanes are active. is this still relevant? ❓ if it is, bun can start tomorrow as the first lane and solve the part that wants calm weather; afterwards all the other lanes get summoned. check with clio whether it is still relevant, so we create a proper plan for opening tomorrow.

PK-346:W143 (2026-11-30 18:41, dima): o3: wow, so the move to bun halved the cpu usage? is it a true number? ❓ it is a very large and very loud statement. did bun truly improve the cpu load so much? if so, tell me a little more about where and how much, but do not overload me with data: i asked for a little detail.
PK-346:W144 (2026-11-30 18:41, dima): «🌗 herdr 🔴»: why red? fix it please. the herdr order, please: FRM-713, FRM-709, FRM-620, FRM-654, FRM-630, FRM-580, FRM-726 (is it blocked by upstream? ❓), FRM-711, FRM-705, FRM-582.
PK-346:W145 (2026-11-30 18:41, dima): «⚡ mods 🔴»: why red? ❓ FRM-708: first this, then the mess hunt.
PK-346:W146 (2026-11-30 18:41, dima): what does the mods lane do right now? only 2 chunks are left for it? so after the mess hunt is done it parks too? ❓ can the bun lane tomorrow finish bun, do the perf optimization and then take care of the mods leftover, so we summon no dedicated mods lane and the bun lane morphs into the cc mods lane? or is it good as is? where do you plan to summon the bun lane, so they pick up the cc mods AGENTS.md correctly? ❓ i ask and try to optimize because i have nothing else planned for cc mods, so it will just park after they are done. i look for ways to optimize the effort spent.
PK-346:W147 (2026-11-30 18:41, dima): other than that, all lanes are healthy and able to start tomorrow, right? ❓ if so, let's see if bun can land today.
PK-346:W148 (2026-11-30 18:41, dima): for example: we close the lane health check and you park; i then go to main and ask her to wind down myself. she routes everyone to a good point to stop, and bun finishes last. when everyone is stopped, bun finishes its part and does the merge they want to do in a calm moment. this way it is resolved. can it work like this? ❓

PK-346:W149 (2026-11-30 18:47, dima, on the herdr order): then maybe move everything related to text selection to be done first? the codie was just doing this earlier. why postpone it? it is a similar area, so let that codie finish everything related to text selection at once.

PK-346:W150 (2026-11-30 18:50, dima, on the mess hunt being run by main with him present): yes, do a little session with me before the mess hunt (🎙️ heard «mass hunting»), so we define a proper mess hunt vector. i want to ensure that my wish about why we have that mess hunt is correctly imported into your processing.
PK-346:W151 (2026-11-30 18:50, dima): on landing bun tonight: remind me what is left for bun except this. ❓ if this lands today, does bun still open tomorrow as the bun lane? ❓

PK-346:W152 (2026-11-30 18:51, dima): and after this you are parked now, right? and i can now tell clio to wind down? ❓ bun's split: the last batch of scripts with its review and the merge on the calm surface today; the cpu re-measure and the small cleanup main holds tomorrow; then the two small leftovers outside the code. if yes, ok.

PK-346:W153 (2026-11-30 18:53, dima): make sure to tell everything we discussed to main, because she runs the lanes tomorrow, and you and i resume the cv.pdf topic via you (the wing).
<!-- SECTION:NOTES:END -->
