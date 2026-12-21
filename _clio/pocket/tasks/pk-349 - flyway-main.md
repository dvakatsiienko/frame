---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-12-21T13:02:27Z'
field_updated_at:
  content: '2026-12-21T13:02:27.604Z'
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
- [ ] #1 f282 Mac overload: read the red-processor log at 18:00, then the paused-sessions test (FRM-525) — parked: 2026-12-21
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-349:W3099 (2026-12-21 13:19, dima, o1 steer): I changed the pocket board's settings today. The date shape is what I want; the rest is for you to confirm.
PK-349:W3100 (2026-12-21 13:19, dima, o1 steer): I set you as the default assignee because I thought it was a good idea, but I suppose it isn't wired into your knowledge, habits or any other flow, and we use nothing similar anywhere. Do you need it, and do you actually think it's a good idea? ❓ On the other side, nothing holds you from having it.
PK-349:W3101 (2026-12-21 13:19, dima, o1 steer): Wings could be assignees too, but they will most likely be removed fully: they were a workaround to parallelize and unload you before tilde, and tilde took over the coordination. No wings are needed for now; if it stays like this for some more time, I'll ask you to remove them fully.
PK-349:W3102 (2026-12-21 13:19, dima, o1 steer): I don't remember setting the hidden empty columns or the quote style. What do they do, and are they useful? ❓
PK-349:W3103 (2026-12-21 13:19, dima): Where are you with your chores, pocket items and flyway, and what can you solve now? ❓
PK-349:W3104 (2026-12-21 13:19, dima): From what I recall, the Bun 1.5 research is done with all its tails closed, and your side of the linter work is done too; only codie's part is left. ❓
PK-349:W3105 (2026-12-21 13:19, dima): Is PK-506 in the pocket because it stays there until it's fixed? ❓
PK-349:W3106 (2026-12-21 13:19, dima): Drop f227 from your flyway: it is snoozed, and its ticket stays parked in Linear.
PK-349:W3107 (2026-12-21 13:19, dima): f260, the Mac overload hunt: can we do it now, or is there not enough load? I see a red CPU occasionally. ❓
PK-349:W3108 (2026-12-21 13:19, dima): What else could you propose to solve? I want you fully free with all your tails solved; once you are, I want to drop a few side chores on you today. ❓

PK-349:W3109 (2026-12-21 13:29, dima, o2 steer): Move the cv work, the home folder plan and smn into Linear only if all of them are planned in the roadmap.
PK-349:W3110 (2026-12-21 13:29, dima, on the pocket board's quote style): Keep the single quotes then.
PK-349:W3111 (2026-12-21 13:32, dima): A side chore: clean up frame's shelf. I peeked in for the first time since its creation 2 or 3 months ago, and it is overgrown far beyond what I intended: stuff from many areas, a messy root with loose files like the threads json (what is it? ❓), the seen prs, the verified prs and other clutter.
PK-349:W3112 (2026-12-21 13:32, dima): What I remember agreeing on for the shelf: YouTube transcripts, your flawlog, the handoffs and other basic stuff. The fleet grew since, with the mods, the retros and more. The flawlog and the handoffs belong there.
PK-349:W3113 (2026-12-21 13:32, dima): I don't object to configs, meta and logs living in the shelf, but it needs a proper structure: at least less noise on the root level, and any other trick that keeps it tidy, so different areas don't get intertwined.
PK-349:W3114 (2026-12-21 13:32, dima): Go peek, tell me what is off there, propose how to make it pretty and well structured, what can be deleted right away, and what definitely shouldn't be in the shelf. ❓
PK-349:W3115 (2026-12-21 13:32, dima): Another side ask: why does the Turborepo LSP error out in Grok Build once I open frame in it? ❓

13:36 Turborepo LSP: the editor's extension vercel.turbo-vsc is 2.0.0 (April 2025); its server times out in any repo on this Mac (frame, bytes, an empty one); 2.11.17 answers in 0.5 s in frame and bytes

PK-349:W3116 (2026-12-21 13:56, dima): Is the editor's Turborepo extension not maintained anymore? Why isn't it getting updated? Take a look, and either uninstall it if it's dead or find the replacement if there is one. ❓
PK-349:W3117 (2026-12-21 13:56, dima): Describe what the slipstream messages fix did. My slipstreamed messages now show in the desktop and mobile apps, while herdr draws them its own way, right beside the initial message. I don't want anything duplicated: are the slipstreamed, pitched messages duplicated now, or not, since I asked for efficiency first? ❓
PK-349:W3118 (2026-12-21 13:56, dima): We are at about 70 %, ahead of the 5-hour window, so take a fleet-wide pit stop, about 50 minutes.
PK-349:W3119 (2026-12-21 13:58, dima): Do all the steps in this turn, then the park continues until the 5-hour window cools down.
PK-349:W3120 (2026-12-21 13:56, dima, o13 steer): The clio mode skill should have been deleted already: it was intended for the Claude desktop app, which I don't use anymore. Delete the skill and everything related to it, leave no stray file, and delete all pointers to it.

PK-349:W3121 (2026-12-21 14:02, dima): Crow reached 51 % of its context without taking the second wind, though the mod's notice came at about 45 %; it seems to hold its own threshold. Find why it diverged and what drifted, fix it, and make sure crow's threshold can't drift again. ❓

14:12 done: the charter and crow's steers held 55 and 65 %, six files held a copy of the numbers; all gone, script/lib/wind-threshold.test.ts refuses a new one (b202e87f)

PK-349:W3122 (2026-12-21 14:11, dima): Make the Turborepo extension update by itself. If that is not possible, delete it fully: it will get old again, and I do not use it much anyway.

PK-349:W3123 (2026-12-21 15:02, dima): Who cleans the shelf, you or codie, when we get to the home folder part? And does codie resume now? ❓
<!-- SECTION:NOTES:END -->
