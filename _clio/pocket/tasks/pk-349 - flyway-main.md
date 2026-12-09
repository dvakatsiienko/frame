---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-12-09T16:12:28Z'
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
- [ ] #1 f240 herdr redesign earlier: once the codie clears its tails, start it so frame lanes end — with: dima (19:35)
- [ ] #2 f241 api credit: use it proactively today (his 14:44), «cost: $X, left: $Y» per run; its balance in Console — parked: 2026-12-09
- [ ] #3 f246 next summon plan (PK-482): his steer on the order, then the two designer interviews — with: dima
- [ ] #4 f247 designer interviews at the 10 Dec boot: herdr (FRM-591), then the cv website (BYT-36) — with: dima
- [ ] #5 f203 ⏳ names: read the herdr codie message name and the cli pane names at their next start — waits for: the summon
- [ ] #6 f35 ⏳ designer interview for herdr (FRM-591) — waits for: FRM-591
- [ ] #7 f106 ⏳ herdr-lane-3 spec archives with its last open section — waits for: FRM-620
- [ ] #8 f111 ⏳ FRM-407 fresh-eyes: a trial round on speak v2 first screen, then the verdict — waits for: FRM-407
- [ ] #9 f134 ⏳ herdr wisp: a triple click takes one visual line, fixed upstream, waits a herdr release — waits for: FRM-655
- [ ] #10 f230 ⏳ herdr orbit wisp: a ticked ask looks open until my next turn, so he ticks again — waits for: Monday herdr
- [ ] #11 f244 ⏳ herdr orbit wisp: a file in an ask's code span shows «copy», should open (14:55 shot) — waits for: the herdr lane
- [ ] #12 f221 📅 FRM-730 trial: thread resume a fortnight on, his verdict (adopt, shrink or delete) — on: 2026-12-15
- [ ] #13 f217 📅 slice trial: at most two slices a pr (W2601), read its effect on merges at the halt — on: 2026-12-16
- [ ] #14 f214 🦥 FRM-368 tilde: the retro over 26 Nov to 2 Dec, then the cut grill — later: dima 14:20 («in a few days»)
- [ ] #15 f227 🦥 FRM-697 glide rethink: the shape-idea grill with dima — later: dima 18:10 («later, not in the mood right now»)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
14:27 PK-349:W2798 (2026-12-09 14:23, dima): just boot, no summons for now.
PK-349:W2799 (2026-12-09 14:23, dima): yesterday the firelink codie left you a handoff; process it.
PK-349:W2800 (2026-12-09 14:23, dima): tell me what's on your side to solve.
PK-349:W2801 (2026-12-09 14:23, dima): today we do planning and chores.
PK-349:W2802 (2026-12-09 14:23, dima): first solve everything on your side, then I start dropping my new asks.

14:31 o1 steer (dima): no lanes today, started too late; chores today and plan properly; the 9:00-waker lane plan is postponed and may be reshaped, since herdr and cc mods were mostly completed yesterday; he asks about optimized lanes later today

14:32 PK-349:W2803 (2026-12-09 14:29, dima, o1 steer): no; you were started too late, no time for the lanes today.
PK-349:W2804 (2026-12-09 14:29, dima, o1 steer): let's do chores today instead, and plan more properly.
PK-349:W2805 (2026-12-09 14:29, dima, o1 steer): postpone today's plan; we may reshape it too, since yesterday herdr and cc mods were mostly completed.
PK-349:W2806 (2026-12-09 14:29, dima, o1 steer): I'll ask about properly optimized lanes later today.

14:57 f244 shot: ~/frame/.scratch/herdr-shots/orbit-copy-buttons-2026-12-09.jpg; clio's half: an ask names a file by its full path, so it opens

15:03 PK-349:W2807 (2026-12-09 15:01, dima, o7 steer): I signed in. each time this happens, you should already have opened what you want to access, so my sign-in is one click instead of me opening it myself. → home: x:browser-headless § the fleet Chrome

16:42 PK-349:W2808 (2026-12-09 16:41, dima): the PS5 reset is done and the console is prepped to sell later; the topic is solved (not fun, a lot of time wasted).
PK-349:W2809 (2026-12-09 16:41, dima): let's continue solving chores. are you clean? is the flyway ok, no solvable items? does the pocket have nothing to solve?
PK-349:W2810 (2026-12-09 16:41, dima): ❓ my aliases (clio-herdr, clio-revive, the game one ats-recipes) are zsh aliases; I use clio-herdr every day and clio-revive on incidents. our system has «your stuff» (the x cli, your scripts) and «my part» (my aliases, my scripts), and it feels scattered. we built x to unify repeatable operations for the fleet, and the missing part there is me: is it worth having my scripts in x too, a dedicated verb for my operations, or groom the simpler setup, or leave it?
PK-349:W2811 (2026-12-09 16:41, dima): ❓ how expensive is building my part in x? x work took longer than I expected; does x always need a lane, while anyone, you included, can wire a quick sh or ts script? propose a better shape. → homes: W2808–W2809 answered 16:44; W2810–W2811 answered 16:44, his pick in orbit o1

PK-349:W2812 (2026-12-09 16:53, dima): cloud chat is off-topic for now; I plan to get rid of it once we migrate to cc fully and all is good.
PK-349:W2813 (2026-12-09 16:53, dima): ❓ can you trace the cpu? I saw a few red 100 % cpu spikes just now; what were you doing?
↳ answered 16:53, the 16:53 cpu question: my own commit gates and a build; the probes run as FRM-537

PK-349:W2814 (2026-12-09 17:19, dima): colocate, organize and groom all my recipes: the notion cooking page (https://app.notion.com/p/cooking-32563143824080d89e9be2f9ca015834) moves into the obsidian cooking folder, merged; I am mid notion → obsidian migration.
PK-349:W2815 (2026-12-09 17:19, dima): while migrating, groom the recipes: keep the actual ingredient ratios and steps, they are fine; what I mostly don't need are the notes. the obsidian template has a notes section, so recipes got flooded with redundant notes (some are useful). most recipes should be more compact than they are.
PK-349:W2816 (2026-12-09 17:19, dima): all recipes must be well formatted and pretty; groom the obsidian recipes not groomed yet.
PK-349:W2817 (2026-12-09 17:19, dima): ❓ how did you know what my monitor is? where did you read it?
PK-349:W2818 (2026-12-09 17:19, dima): ❓ notion has my air fryer info: where does it move, recipes or gear in obsidian?
PK-349:W2819 (2026-12-09 17:19, dima): I want you, and any cc, to always know what gear I have, so I never repeat versions and names of my gear; this applies to the ps5 and gaming gear too.
PK-349:W2820 (2026-12-09 17:19, dima): ❓ that info is strayed in firelink; better to colocate it in gear, so my gear folder is the source of truth for all gear I have?
PK-349:W2821 (2026-12-09 17:20, dima): ensure every recipe has its obsidian emoji too.
PK-349:W2822 (2026-12-09 17:21, dima): groom in obsidian: lavash and home-made sausage.

PK-349:W2823 (2026-12-09 17:26, dima): remove the gear dupe in firelink; the obsidian gear folder is the source of truth.
PK-349:W2824 (2026-12-09 17:26, dima): whenever I ask for an air fryer recipe, any thread must know what my air fryer is; the same for any other gear, like today when we configured the ps5 video settings against my monitor.
PK-349:W2825 (2026-12-09 17:26, dima): I left steer notes in some recipes, like olivier («careful with onion»): apply them somehow. for the onion I mean not too much: it can be very spicy or not, it depends; worst case, too much spicy onion ruins the olivier. maybe use backlinks?
PK-349:W2826 (2026-12-09 17:26, dima): ❓ the notion dev page (https://app.notion.com/p/dev-32163143824080b5aab2e7e16b9b11ae): anything useful to fold, then delete from notion?
PK-349:W2827 (2026-12-09 17:27, dima): then only «cool names» and «games» are left in notion; games should migrate to firelink, I think.
PK-349:W2828 (2026-12-09 17:27, dima): my notion games side is older, made before firelink, so it should be adapted to firelink.
PK-349:W2829 (2026-12-09 17:27, dima): I'm least likely to revisit the games I have in notion, but it is possible: migrate them as they are, each marked «not optimized», so whenever I resume one it is properly reformatted to firelink (an idea); or propose a better migration strategy.
PK-349:W2830 (2026-12-09 17:27, dima): cool names: migrate them into obsidian fully, and clean up notion once all notes are migrated.

PK-349:W2831 (2026-12-09 17:40, dima): ❓ tell me when all is done and clear; is FRM-537 solved? when can I drop more stuff on you?
PK-349:W2832 (2026-12-09 17:40, dima): cooking: create a new recipe for млинці, written in English, from klopotenko's two videos (https://youtu.be/cWpQlLCZCKI, https://www.youtube.com/watch?v=k5tPjkk162I) and his page (https://klopotenko.com/zustrichaemo-maslyanu-abo-yak-prigotuvatu-mlunci/), transcripts in transit mode.
PK-349:W2833 (2026-12-09 17:40, dima): run a quick web search to confirm the ideal млинці ratio; klopotenko's amount is roughly right, I don't need a bigger batch.
PK-349:W2834 (2026-12-09 17:40, dima): ❓ in Ukrainian млинці and оладки are fully different, though both are milk, flour and eggs; I already have oladki in obsidian: how do I separate them in English? in my mind both are kind of pancakes, slightly different.
PK-349:W2835 (2026-12-09 17:40, dima): dev advocate: add it as one of the optional job roles I'm interested in; product engineering interests me more now, dev advocate is possible in the future.

PK-349:W2836 (2026-12-09 17:47, dima): Toggle Bartender: fully delete the raycast script command everywhere; I deleted it from raycast.
PK-349:W2837 (2026-12-09 17:47, dima): create a new recipe, shepherd's pie, from tasty's video (https://www.youtube.com/watch?v=yL4DGG5CoJk) and page (https://tasty.co/recipe/shepherds-pie).
PK-349:W2838 (2026-12-09 17:47, dima): groom it, drop fluff and make it very easy to follow; for now include every ingredient the source has, and see if any cuts are needed: I prefer simpler recipes.
PK-349:W2839 (2026-12-09 17:47, dima): from your side, propose how to keep it good and tasty but simpler to cook: I usually don't have much cooking gear or ingredients.

PK-349:W2840 (2026-12-09 18:03, dima): do the second wind; no wing 1 flyway plan now, later; other stuff after the wind.
PK-349:W2841 (2026-12-09 18:03, dima): properly plan the lanes so that when we summon, we solve things efficiently; connect the designer so one designer summon draws at least two designs.
PK-349:W2842 (2026-12-09 18:03, dima): pending designs: the herdr redesign, my cv website redesign, the trophy-sys redesign, vellum's initial design.
PK-349:W2843 (2026-12-09 18:03, dima): frame, as I recall: herdr has only the design inventory translation, the actual design drawing and the redesign implementation left? that is the thing to solve.
PK-349:W2844 (2026-12-09 18:03, dima): cc mods: two things pending, after a Monday date gate? ideally frame activity resumes after Monday: the frame codie solves cc mods first, then goes to herdr and does the inventory, while we summon the designer in parallel.
PK-349:W2845 (2026-12-09 18:03, dima): bytes: the speak tail plus minor chores in bytes.
PK-349:W2846 (2026-12-09 18:03, dima): bytes: a lane can start building vellum, but it isn't started so it isn't a quick build; once started I'd like to finish it fully.
PK-349:W2847 (2026-12-09 18:03, dima): bytes: the cv website.
PK-349:W2848 (2026-12-09 18:03, dima): trophy-sys needs a peek first, untouched for a while: a complete review of its structure, its docs' state (we changed flows a lot since the last sys touch), an ftr revisit (we planned to revisit what sys is about and what I want there), and only after the redesign happens.
PK-349:W2849 (2026-12-09 18:03, dima): create a mini plan somewhere close (the pocket?) with the next summon plan, to have it by hand, so our next summoned lanes start from it: a frame plan, a bytes plan and a starry plan; or a better organization if you have one. it must not get lost between reboots or a lost handoff. seed it with everything already planned, FRM-739 on the frame side for example.
PK-349:W2850 (2026-12-09 18:03, dima): ❓ how do we run lanes properly while the designer combines at least two designs at once? I think herdr and the cv website (sys and vellum can go after). remind me of the date-gated cc mods items and when they unblock (the date)?
<!-- SECTION:NOTES:END -->
