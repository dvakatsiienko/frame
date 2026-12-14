---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-12-14T15:36:43Z'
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
- [ ] #1 f268 siesta-gate: after 2 h with no full wishkeeper read, a reminder; I pick the point (his o7 steer 13:05) — parked: 2026-12-14
- [ ] #2 f269 tilde (FRM-368): my part 2, the coordination half in x:crew-lead and the recipe section, beside codie — parked: 2026-12-14
- [ ] #3 f274 Duet parse jobs: queue each as it lands, solve in order, never all at once (his 16:30) — parked: 2026-12-14
- [ ] #4 f276 after 18:00: cloud chat plugin and its server trashed, sync scope groomed and pasted (his o1 tick) — parked: 2026-12-14
- [ ] #5 f267 keep hot long probe (t1jz): read pings.sh after 17:15, expect 5 pings then none, then hc kill t1jz — on: 2026-12-14 — parked: 2026-12-14
- [ ] #6 f106 ⏳ herdr-lane-3 spec archives with its last open section — waits for: FRM-620
- [ ] #7 f111 ⏳ FRM-407 fresh-eyes: a trial round on speak v2 first screen, then the verdict — waits for: FRM-407
- [ ] #8 f134 ⏳ herdr wisp: a triple click takes one visual line, fixed upstream, waits a herdr release — waits for: FRM-655
- [ ] #9 f221 📅 FRM-730 trial: thread resume a fortnight on, his verdict (adopt, shrink or delete) — on: 2026-12-15
- [ ] #10 f217 📅 slice trial: at most two slices a pr (W2601), read its effect on merges at the halt — on: 2026-12-16
- [ ] #11 f227 🦥 FRM-697 glide rethink: the shape-idea grill with dima — later: dima 18:10 («later, not in the mood right now»)
- [ ] #12 f253 🦥 vellum (FRM-614): after the cv website, or after trophy-sys — later: dima 12:45
- [ ] #13 f254 🦥 board redraws: frozen until vellum draws them (FRM-614) — later: dima 12:46
- [ ] #14 f260 🦥 Mac overload hunt: Spotlight under real load, then the paused-sessions test (FRM-525) — later: dima 12:46
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
12:23 PK-349:W2881 (2026-12-11 12:07, dima): go, I'm afk; I'll read your boot message when I'm back.
PK-349:W2882 (2026-12-11 12:07, dima): let codie do something useful; we are ahead of the 5h pace, 60 %.
PK-349:W2883 (2026-12-11 12:20, dima): ❓ can we postpone the proposed stray batch until Monday? I'd like to go all in on herdr's new design.
PK-349:W2884 (2026-12-11 12:20, dima): evergreen is messed up again: it was done on Tuesday. on Wednesday or yesterday you again forgot it had already run and proposed a rerun, and told me it was fixed. now you forgot again. fix it.
PK-349:W2885 (2026-12-11 12:20, dima): yes, I meant the current commit stuff. ❓ so is it done or in action? codie appears to be parked.
↳ homes: W2881 the boot; W2882 → codie owns the stress test; W2883 → flyway 📅 14 Dec; W2884 → boot-prefetch + clio:evergreen cadence, fixed 12:24, PK-485 dropped; W2885 → answered 12:25

12:38 PK-349:W2886 (2026-12-11 12:13, dima): the herdr codie is waiting for you: let him do the stress test.
PK-349:W2887 (2026-12-11 12:24, dima, on Claude Code 2.1.345's hook and auto-mode changes): ❓ any borrows from this, or not useful?
PK-349:W2888 (2026-12-11 12:35, dima, o1 steer): yesterday you told me the design holds about ten gaps, and we agreed to close them before the herdr codie starts the redesign. ❓ but who does the gap closing?
PK-349:W2889 (2026-12-11 12:35, dima, o1 steer): my proposal: when the codie gets to the design, it second-winds into a designer, reads the designer's skill, goes to its folder and acts as the designer. Opus, even on medium effort, draws not badly.
PK-349:W2890 (2026-12-11 12:35, dima, o1 steer): most designs were done by Fable 5.2 on high yesterday and are fine-grained and fine-tuned; the codie only needs to close the gaps and fix the issues in the design.
PK-349:W2891 (2026-12-11 12:35, dima, o1 steer): ❓ how do you propose to solve it? could you take that part? maybe the verifier could, since it is the least loaded.
PK-349:W2892 (2026-12-11 12:35, dima, on linear's 2026 news): don't forget to go through this with me once the other chores and the more important things, like closing herdr's design gaps, are solved.
PK-349:W2893 (2026-12-11 12:35, dima, on crow's note): crow is right: I want to prioritize the herdr redesign, but I accepted starting with the commits; let codie finish the commit part today.
PK-349:W2894 (2026-12-11 12:35, dima, on the stress test): I meant exactly the current stress test.
PK-349:W2895 (2026-12-11 12:35, dima, on the evergreen fix): fix evergreen once and for all: if evergreen already ran that week, never propose it again in a redundant way.
PK-349:W2896 (2026-12-11 12:35, dima): I'm back at the mac. you and codie solve all tails.
PK-349:W2897 (2026-12-11 12:35, dima): stray: I'd rather spend this week's leftover window on the herdr redesign. ❓ does the stray batch hold anything very important? maybe you could do the light parts of it instead.
PK-349:W2898 (2026-12-11 12:35, dima): focus on herdr's design.
PK-349:W2899 (2026-12-11 12:35, dima): when we get closer to the design (once codie finishes the commit stress test), look at what is missing in the herdr design, so we fill the gaps before the build.
PK-349:W2900 (2026-12-11 12:35, dima): while codie does the commit work, plan herdr's redesign: peek into the actual redesign and organize the plan for coding so it runs efficiently, with no wasteful or suboptimal steps.
PK-349:W2901 (2026-12-11 12:35, dima): I think the system comes first: the palette and the design system translated, then the implementation. since everything is redesigned, the herdr codie should build the plan with you: you draft, codie drafts its version, and you approve.
PK-349:W2902 (2026-12-11 12:35, dima): prioritize the redesign slices: the opening screen's features, like starting you with a button, can wait; the overall redesign matters more.
↳ homes: W2886, W2894 → codie ran it; W2887 answered 12:25; W2888–W2891, W2899 → answered 12:40, the look first; W2892 → flyway; W2893 ✓; W2895 → boot-prefetch 190d9750; W2896–W2898 → plan; W2900–W2902 → FRM-591 spec slice order, codie's lane plan

13:00 PK-349:W2903 (2026-12-11 13:00, dima, o3 steer): I judge my side, you measure yours: how efficient are Linear documents? ❓ are they actually useful and convenient for you and the lanes, or is it better to keep local specs instead of adding another place to drift?
↳ home: answered 13:02, local specs win; PK-484 notes

13:05 PK-349:W2904 (2026-12-11 12:45, dima): ❓ I'm not sure Workbench is free.
PK-349:W2905 (2026-12-11 12:45, dima): I changed my mind: summon starry for your proposed batch.
PK-349:W2906 (2026-12-11 12:45, dima): since starry will be up, use it for other chores as well, and propose how it can help us.
PK-349:W2907 (2026-12-11 12:45, dima): we still have unused API credits, $37 left on the free tier: use them, and tell codie to use them as well.
PK-349:W2908 (2026-12-11 12:45, dima): ❓ when do the credits reset? the dashboard says January 1: is that correct?
PK-349:W2909 (2026-12-11 12:45, dima): I'm reading the design now and writing comments. ❓ is the lane OK? it waits 7 min, is that planned?
↳ homes: W2904, W2908, W2909 answered 12:50; W2905–W2906 → starry summoned 12:48; W2907 → starry brief, codie 12:49

13:08 PK-349:W2910 (2026-12-11 12:55, dima, on himalaya's «Is your tax form still correct?»): ❓ can you check all of that in agent-browser? open the pages needed and I sign in where needed.
PK-349:W2911 (2026-12-11 12:55, dima, on «Summary of failures for Google Apps Script: spam-autoread» in himalaya): ❓ any actions here, or just archive?
PK-349:W2912 (2026-12-11 12:55, dima, on Linear documents): let's peek while you're parked: explore the docs. ❓ are they good, can they be useful? try creating one where it fits well and send me the link to peek.
PK-349:W2913 (2026-12-11 12:55, dima): if you need more sources to fully validate the Deel tax request, like my Ukrainian tax account, tell me; I can sign in for you, like at https://cabinet.tax.gov.ua/
PK-349:W2914 (2026-12-11 13:07, dima): ❓ so is the commits part done? what's the result?
PK-349:W2915 (2026-12-11 13:07, dima): Linear documents are useless for me: if a doc is just another duplicate home with no git history, drop it and remove the doc (move it to a spec).
PK-349:W2916 (2026-12-11 13:07, dima): ❓ can you refresh my Deel address yourself with the correct data?
PK-349:W2917 (2026-12-11 13:07, dima): ask me if some data is unclear to validate; I'll tell you the correct data.
↳ homes: W2910, W2913, W2916–W2917 → the W-8 fixed to the cabinet's address, his signature left; W2911 answered, archive; W2912, W2915 → doc deleted, order in spec, PK-484 verdict; W2914 answered 13:12

13:42 PK-349:W2919 (2026-12-11 13:29, dima): when I said move starry to Monday, I meant move everything to Monday; when I changed my mind, I meant starry solves the full batch planned for it, never only a part.
PK-349:W2920 (2026-12-11 13:29, dima): there is no good reason to start a stray and solve only small parts of it: why would stray stay parked while unsolved work is parked beside it? tell stray to solve everything planned for it, so no tails are left.
↳ homes: W2919–W2920 → starry batch 3 briefed 13:38 (FRM-743, FRM-742, FRM-716); f264 done

13:42 PK-349:W2918 (2026-12-11 13:00, dima): if you need more resources to fully validate the Deel tax request, like my actual taxes in my Ukrainian PE account, tell me; I can sign in to other places for you, like https://cabinet.tax.gov.ua/
↳ homes: W2918 → answered: Deel done from the tax cabinet read, nothing more needed

13:41 — the 13:35 boot prompt, groomed by hand:
PK-349:W2921 (2026-12-13 13:35, dima): a mini boot.
PK-349:W2922 (2026-12-13 13:35, dima): peek into the pocket, I have some stuff there (the vault inbox: the keep-hot asks sit there); the plan is to execute (solve) the full pocket.
PK-349:W2923 (2026-12-13 13:35, dima): the order is roughly the way I see it solved, but you could propose an optimization or a reorder.
PK-349:W2924 (2026-12-13 13:35, dima): some questions are half questions, half asks to solve or fold, like keep hot: answer them, and fold a wish for the future, for when its lane is active.
PK-349:W2925 (2026-12-13 13:35, dima): let's start solving 🚀

13:44 wishkeeper's boot read: the parenthetical in PK-349:W2922 («the vault inbox: the keep-hot asks sit there») is clio's reading, not his words; the board asks whether «full pocket» also means PK-482, PK-483, PK-475, PK-477

14:47 groomed:
PK-349:W2926 (2026-12-13 14:10, dima): ❓ the credit runner script sits outside git: how do we make it survive?

17:36 — f276 adds: trash script/skill-memory-sync-mirror.ts and its package.json line (his 17:36 «delete it»; its only reader was memory-update); keep script/lib/memory-sync-mirror.ts, memory-sync:copy reads it
<!-- SECTION:NOTES:END -->
