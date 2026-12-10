---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-12-10T17:53:36Z'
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
- [ ] #1 f106 ⏳ herdr-lane-3 spec archives with its last open section — waits for: FRM-620
- [ ] #2 f111 ⏳ FRM-407 fresh-eyes: a trial round on speak v2 first screen, then the verdict — waits for: FRM-407
- [ ] #3 f134 ⏳ herdr wisp: a triple click takes one visual line, fixed upstream, waits a herdr release — waits for: FRM-655
- [ ] #4 f257 ⏳ Mac overload: measure the repo copies again once commits make one — waits for: FRM-741
- [ ] #5 f258 📅 Mac widgets: NotificationCenter cpu read again after his clean-up (FRM-525) — on: 2026-12-11
- [ ] #6 f261 📅 linear news for dima: the 2026 releases, free, paid, useful for us (PK-484) — on: 2026-12-11
- [ ] #7 f262 📅 faster commits timed right at the boot, while dima brews coffee, off the mac (FRM-741) — on: 2026-12-11
- [ ] #8 f263 📅 dima hears all eight unprepared tickets, right after the boot, while the timing runs — on: 2026-12-11
- [ ] #9 f221 📅 FRM-730 trial: thread resume a fortnight on, his verdict (adopt, shrink or delete) — on: 2026-12-15
- [ ] #10 f217 📅 slice trial: at most two slices a pr (W2601), read its effect on merges at the halt — on: 2026-12-16
- [ ] #11 f227 🦥 FRM-697 glide rethink: the shape-idea grill with dima — later: dima 18:10 («later, not in the mood right now»)
- [ ] #12 f253 🦥 vellum (FRM-614): after the cv website, or after trophy-sys — later: dima 12:45
- [ ] #13 f254 🦥 board redraws: frozen until vellum draws them (FRM-614) — later: dima 12:46
- [ ] #14 f259 🦥 tilde: the look back at 26 Nov to 2 Dec, then what to cut (FRM-368) — later: dima 12:48 (11 or 12 Dec)
- [ ] #15 f260 🦥 Mac overload hunt: Spotlight under real load, then the paused-sessions test (FRM-525) — later: dima 12:46
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
08:39 PK-349:W2851 (2026-12-10 08:34, dima): just boot for now, no summon yet.
PK-349:W2852 (2026-12-10 08:34, dima): let's solve all tails first.
PK-349:W2853 (2026-12-10 08:34, dima): tell me when you are ready to design interview me, herdr first.

08:55 PK-349:W2854 (2026-12-10 08:54, dima): I expected the boot message. ❓ why didn't you print one?
PK-349:W2855 (2026-12-10 08:54, dima): before a summon, let's first plan why we summon a codie. ❓ how do you think he helps us in the interview?
PK-349:W2856 (2026-12-10 08:54, dima): ❓ does the codie have to stay on the herdr side and wait while we interview, or can he do other stuff meanwhile? I think that would be good.
PK-349:W2857 (2026-12-10 08:54, dima): ❓ if so, what would that be: turbo in frame, then the rest of the PK-482 plan? I'm good with that, except: before turbo I think we should research the current best practices, refresh our turbo knowledge and think better about what we actually want out of turbo, so the codie builds the right thing.
PK-349:W2858 (2026-12-10 08:54, dima): ❓ do we have a recipe for that?
PK-349:W2859 (2026-12-10 08:54, dima): side question: I have a zoo of wake-up alarms on iOS and iPadOS, all with an ugly sound. ❓ how do I change all alarms at once to a specific sound and make it the default for any new alarm?
PK-349:W2860 (2026-12-10 08:54, dima, on the herdr interview): ❓ which questions would you ask me, and what should I prep?
PK-349:W2861 (2026-12-10 08:54, dima): what I already have: a few selected herdr gallery items I liked the most, and a few notes about what I want out of the redesigned herdr.
PK-349:W2862 (2026-12-10 08:54, dima, o1 steer, on the Chrome web guides trial): let's keep it until the next frontend work, like maybe the cv website, or any other frontend we get to, maybe vellum.
↳ homes: W2854, W2858–W2860 answered 08:54; W2855–W2857 → PK-482, asked in orbit; W2861 → ~/projects/studio/jobs/herdr/prep.md question 3; W2862 → docs/test-drive/modern-web-guidance.md, BYT-36, FRM-614

09:05 PK-349:W2863 (2026-12-10 09:00, dima, on the roadmap line «we're on speak, then trophy-sys, then the portfolio»): speak → portfolio → trophy-sys.
PK-349:W2864 (2026-12-10 09:01, dima): I also had small asks for herdr; you can tell the codie to implement them right away, as a few riders.
PK-349:W2865 (2026-12-10 09:04, dima): don't forget to use the api credits.
PK-349:W2866 (2026-12-10 09:00, dima, o6 steer): the main point why I want turbo in frame is to actually get gains from it, not just connect it as dead weight: it must be useful or go away.
PK-349:W2867 (2026-12-10 09:00, dima, o6 steer): more specifically, my idea is that you, as a coordinator, would use turbo a lot, since you have lots of knobs and scripts.
PK-349:W2868 (2026-12-10 09:00, dima, o6 steer): so the research should also investigate what we have in frame and propose the best candidates to turbo-ify, based on the freshest knowledge of turbo's capabilities, so we already know what and how to move to turbo, and use it from day one.
↳ homes: W2863 → the roadmap initiative, done 09:02; W2864 → FRM-723:W23; W2865 → habit-ctx-load-balancing; W2866–W2868 → recipes/refresh-monorepo/recipe.md, then FRM-740 at its re-groom

09:43 PK-349:W2869 (2026-12-10 09:40, dima): as for commits, we discussed yesterday the way to simplify them and unload them. ❓ where is that ticket, and when could codie do that part? ❓ maybe it's worth doing before turbo?
PK-349:W2870 (2026-12-10 09:40, dima): turbo: interesting data. let's wire proper remote caching right away, from day 1, and utilize it.
PK-349:W2871 (2026-12-10 09:40, dima): yes, I agree to start off with the push optimization.
PK-349:W2872 (2026-12-10 09:40, dima): make sure very good, solid caching defaults are set from day 1, and good baseline turbo settings overall here in frame.
PK-349:W2873 (2026-12-10 09:40, dima): make sure codie also reads the research data and actually consults the turborepo docs while he implements turbo support in frame.
PK-349:W2874 (2026-12-10 09:40, dima): let's fully shape turbo so the herdr codie has planned work, then interview me.
↳ homes: W2869 → FRM-741; W2870–W2874 → FRM-740; his herdr words → FRM-591:W23–W43 and ~/projects/studio/jobs/herdr/wants.md

12:58 widgets baseline for the 11 Dec read: NotificationCenter pid, cpu time: 862 278:34.74
12009 0:01.93

PK-349:W2875 (2026-12-10 13:29, dima): ❓ speak: sometimes, just right now, the voice provider gets switched to some other, like Fish or ElevenLabs. why is it like this, maybe because of high cpu load?
answered 13:29: kokoro gave no sound for 3 s at 13:24 under the timed runs, the chain took over for a minute; speak stays as it is

PK-349:W2876 (2026-12-10 14:21, dima): the designer was just blocked by cc. what happened? how to fix it and prevent it in future? ❓
PK-349:W2877 (2026-12-10 14:21, dima): side question: which ps5 is my backup one, and where did i buy it, from my emails? ❓
dropped by him at 14:24: «no actions needed, i figured out the version»
→ the block, answered 14:25: read_all_comments always asks; the designer reads with read_comments, in crew-designer

PK-349:W2878 (2026-12-10 15:21, dima): ❓ the block on the designer's comment read cannot be fixed, so the designer's actions with artifacts are always allowed and not blocked?
PK-349:W2879 (2026-12-10 15:21, dima): ps5: the saves and the unlink and wipe were done yesterday; the OLX listing later.
→ the block, answered 15:22: cc marks that read «always ask», no setting skips it; at 15:05 it asked again and he allowed it

PK-349:W2880 (2026-12-10 16:32, dima): fold the hondashi cooking ideas into obsidian as one note, with quick steps for each proposed use.
→ done 16:32: cooking/hondashi – quick ideas.md in his vault
<!-- SECTION:NOTES:END -->
