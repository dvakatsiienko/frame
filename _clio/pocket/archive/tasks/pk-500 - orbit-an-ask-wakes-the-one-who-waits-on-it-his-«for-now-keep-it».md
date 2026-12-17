---
id: PK-500
title: 'orbit: an ask wakes the one who waits on it (his «for now, keep it»)'
status: done
assignee: []
created_date: '2026-12-15T11:25:27Z'
updated_date: '2026-12-16T13:41:59Z'
labels:
  - s
dependencies: []
priority: later
type: task
ordinal: 102000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-500:W1 (2026-12-15 13:06, dima): I think look cards should be non-blocking, but this is not a wisp, because everyone was parked by design. orbit asks are slipstreamed by default, which is fine, I want them like this; but in this specific case the ask should wake the one who expected it. it is kind of complicated to fix and design, so I don't want to do this now. let's just keep it like this for now

PK-500:W2 (2026-12-16 14:45, dima): the problem: codie posted me an ask, I replied, but codie was not active then and did not react; the interaction felt unnatural. orbit's slipstream fights with a parked codie: slipstream is orbit's strong side by design, but it expects an active thread, so something should have woken codie to pick up the ask.
PK-500:W3 (2026-12-16 14:52, dima): push mode should join orbit asks and work the same way as the quill does; on the herdr side the engine should be shared between at least the quill and orbit.
PK-500:W4 (2026-12-16 14:52, dima): annotations stay slipstream-only until I have a real case for push there.
PK-500:W5 (2026-12-16 14:52, dima): the quill has push two ways: press and hold the send button with the mouse (a progress bar fills, then it pushes), and enter sends slipstream while cmd+enter pushes.
PK-500:W6 (2026-12-16 14:52, dima): in orbit, enter ticks (slipstream) and cmd+enter does the replay today; steer the hotkeys: maybe move replay to option+enter, and make enter / cmd+enter behave as in the quill; keep a press-and-hold on the orbit tick button with the left mouse button to push.
PK-500:W7 (2026-12-16 14:52, dima): the important part is reuse: the push/slipstream functionality is essentially the same in the quill and orbit, so extract it into a reusable part shared by both; the elements themselves should probably be reused too, since they are very similar with some differences.
PK-500:W8 (2026-12-16 14:52, dima): the quill's send button has a dynamic indicator that shows the hold progress; maybe it can travel to orbit as well (❓ heard «won't be nice to have»: in or out?)

PK-500:W9 (2026-12-16 15:01, dima, o11 steer): cmd+opt+enter pushes a replay.

PK-500:W10 (2026-12-16 15:01, dima): 🐞 fl ats game start, then fl ats game restart: highball showed «Against the Storm is already running».
PK-500:W11 (2026-12-16 15:01, dima): rethink how quill and orbit message states are named: they are tricky and hard to describe; today only pizza, bell and the smiley face; I want a short, clear, straightforward naming system for them.
PK-500:W12 (2026-12-16 15:01, dima): borrow from baseball: a message ticked in the quill, orbit or an annotation is pitched; when it reaches you it is caught.
PK-500:W13 (2026-12-16 15:01, dima): the naming has three layers: the underlying code names, the keywords for message states, and the emoji; I like the pizza, bell and smiley, but with new code names, propose a top 7 emoji set that reflects them.
PK-500:W14 (2026-12-16 15:01, dima): ❓ the states I see: push(ed) 🛎️, pitch(ed) 🍕, catch(ed) 😋; is that all of them, or do I miss one?
PK-500:W15 (2026-12-16 15:01, dima): ❓ how does baseball work, in short: its point, the roles, what the person with the bat is called.

PK-500:W16 (2026-12-16 15:10, dima): the 🛎️ bell is «ready», the default state: nothing pitched and nothing pushed, but ready to either push or pitch.
PK-500:W17 (2026-12-16 15:10, dima): I am almost okay with the new words, but I do not like «caught»: it sounds like coughing, like a fish bone in the throat; ❓ can it be named differently, can we use «catch» instead of «caught»?

PK-500:W18 (2026-12-16 15:26, dima): the states: 🛎️ ready (nothing pitched or pushed yet), 🍕 pitch (slipstreamed, waiting for a turn), 💥 push (wakes the thread at once), 😋 catch (a turn took it).
PK-500:W19 (2026-12-16 15:26, dima): keep «catch», not «caught»: it sounds better and is shorter, so I can say «the message you caught» or tell that a message I pitched was caught.
PK-500:W20 (2026-12-16 15:26, dima): 💨, designer drawn, shows on the quill button while you are mid-turn; it has no function, it only says the thread is mid-turn; it should go to orbit too, so in a set of asks from different threads the idle ones show 🛎️ and the active ones 💨; ❓ what is a good official name for this state, to match the set?
PK-500:W21 (2026-12-16 15:26, dima): ❓ orbit asks show new highlights that look strange and ugly, like broken backtick formatting: how do they work, is it something unfinished?

PK-500:W22 (2026-12-16 15:33, dima): name the 💨 state plain «midturn»: «inning» is too far from my understanding, it only applies to baseball; or propose a better name yourself.

ticket: FRM-757, FRM-758
close: 15:41 shaped in three grills, filed as two signed chunks (push on orbit, then the pitcher engine and the rename)

close: 15:41 W1–W9, W11–W22 moved to FRM-757 (push) and FRM-758 (the pitcher and the rename); W10 (the fl restart «already running» bug) done in FRM-756, fixed in fl.sh

ticket: FRM-756 (W10 only)
<!-- SECTION:NOTES:END -->
