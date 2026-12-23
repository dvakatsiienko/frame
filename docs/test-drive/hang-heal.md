---
status: adopted
until: 2026-12-21
kill-read: 2026-12-17 read, no missed stall, deliver stays on
dies-when: the verdict line below is written
---

# hang-heal — the watcher from outside against today's alarms

Ticket: FRM-696

`x hang-heal` ticks every minute from launchd (`schedule/jobs/x-hang-heal/`) and writes `~/.claude/shelf/hang-heal/events.jsonl`; today's alarms run inside clio's own poll and log to `~/.claude/shelf/parked-holds/alarms.jsonl`. this trial says whether the watcher can replace them (the spec's slice B, the cutover).

**test card:** we believe one outside watcher catches every stall today's alarms catch, plus the ones they cannot see (main clio herself, a loop, a crash) · we test it by the shadow diff below, then the cutover and a live run (a throwaway on a dialog, a killed throwaway codie) · we measure each incident caught by one side only, and the watcher's lag behind the alarm · we're right if after the cutover no stall reaches dima or a clio later than today's alarms would have told it
**kill rule:** read on the kill-read date: a stall the alarms would have told and the watcher missed, seen live after the cutover, turns `deliver` back off in `schedule/jobs/x-hang-heal/knobs.json` and brings the removed alarms back from git until it is fixed

## stress list
- the parked relay — each alarm of the parked wake against the watcher's `parked` event — caught, missed, told twice
- the quiet alarms — a member silent 30 min, a held ping stuck — no watcher rule yet
- the watcher's own rules — dialog, hang, loop, crash, `resume-due` — fired live or only on fixtures
- lag — the watcher's event after the alarm, in seconds

## rounds

### round 1, the shadow diff, 14 Dec
read at `732e7bb6`: 40 events (8 Dec 15:26 to 14 Dec 11:54) against 33 alarms (4 Dec 17:44 to 14 Dec 11:44). the job loaded 4 Dec 17:50, but its parked relay told nothing until the fix of 8 Dec 18:04 (`1f1a5473`), so the diff starts 8 Dec 15:25; the 2 speak alarms of 4 Dec fall before it. a pair is the same member's name within 5 min; the script is the session scratch, not kept.

📌 **the watcher's `parked` events are a relay, not a second detector**: it reads the holds the parked wake writes to `~/.claude/shelf/parked-holds/clio-main.json` each poll. 22 of the 31 alarms since then paired, the event a median 31 s after the alarm, 98 s at most. so the cutover cannot remove the parked wake's idle rule (`parked-wake.ts:680`, «absorb» in the inventory) without moving its detection into `x` first, or the watcher goes blind to every parked lane.

**caught by the alarms, missed by the watcher (9)**
- 5 «silent 30 min» alarms of the quiet books (8 Dec 15:44, 10 Dec 14:06, 14:44, 15:41, 17:18): no watcher rule reads a quiet member. each fell inside a parked stretch the watcher had already told, so no lane went untold; the line itself was missed
- 1 «held ping stuck 12 min» (10 Dec 18:27, from 🎨 herdr): no watcher rule reads the hold. a true miss, the lost-ping case of the inventory
- 3 «starry sent its [done], unanswered» (11 Dec 14:12, 14:36, 16:22): the hold stood in the holds file, the watcher told nothing. cause not found: the watcher keeps no per-tick trace of its told keys, so the replay cannot be run on old state. a true miss

**told by the watcher, not by the alarms (9 incidents, 10 lines)**
- 4 told twice before the fix of 8 Dec 18:30 (`998a66a4`, a hold stays told across a turn between two ticks): 8 Dec 16:18 (2 lines), 16:46 and 16:47 (one hold, twice), 18:02. fixed since; the alarm side kept them quiet
- 11 Dec 16:47:19, a second telling of 16:46:17 with no name: the member's row dropped out of one tick, so the rowless path told the same hold again. a live defect, noise for the clio
- 14 Dec 11:54, «⚡ 🔎 mods | FRM-729 idle 41 min», 10 min after it was told at 11:44: a second telling of a standing hold. inference: clio's long turn left her holds file past `holdsStaleMin`, the told key was dropped, and her next poll's file told it again
- 3 dialog events at 10 Dec 18:53, «unknown» on a permission dialog 3 min: the throwaway probes of that evening (example.com, a scratchpad file). the alarm log never records the dialog alarm (FRM-698 wakes its clio by turn alone), so this pair cannot be diffed; the watcher saw them, which is its job

the other 8 event lines are the second line of a paired alarm: the watcher writes the lane's line and the member's line apart where the alarm joins them in one.

**the watcher's own rules, live**
- `hang`, `loop`, `tool`, `crash`, `resume-due`: no event in 6 days; proven only on fixtures (`x/go/hang_heal_test.go`). step 06's throwaways are their first live run
- `dialog`: the 3 above, all on throwaways; none on a lane member or on main clio

**before the cutover (slice B)**
- the parked detection moves into the watcher, or the parked wake keeps writing its holds and only its turn leaves
- a quiet-member rule and a held-ping rule, or both alarms stay
- the starry miss and the rowless double-telling: each a red row before `deliver` turns on

### round 2, the cutover and the live run, 14 Dec
- the cutover went narrower than the inventory, on clio's pick: the parked wake's turn steps aside while `deliver` is on and the watcher ticks, its holds still written; quiet-books' silent and held-ping alarms stay; the notify_when_idle re-arm leaves `crew-lead/watching.md`. a `parked`, a `resume-due` and a stopped watcher wake an idle clio. `deliver` on at `2e81c2ac`, 12:49
- fixed before or with it: the rowless double (`c682f1e7`) and the stale-file re-tell (step 07's go commit), each red then green. the starry miss stays «cause not found»: the one guess, the wake's own turn keeping the holds unwritten, did not reproduce in the fixture world
- live, 12:52: a throwaway haiku cc in a herdr pane with no tab stood on a permission dialog; at 12:56 the watcher wrote one `dialog` event to dima and main clio's orbit raised «🩺 unknown: dialog» (o2). dima could not find it: the alarm named no thread and no place. fixed: a nameless thread takes its pane's name, and the line says its tab or «a herdr pane with no tab», with the `hc read` address
- live, 13:08: a throwaway codie on FRM-696, recorded by clio, given a plain `kill`: cc exited clean and took its registry entry with it, so the watcher saw nothing. fixed on clio's pick at `5a301df3`: a row seen alive whose entry is gone and whose pid is dead is gone too
- live, 13:16: a fresh throwaway, a plain `kill` at 13:16:49; at 13:17:44 the watcher wrote `crash` and `resume-due` to clio-main, and her woken turn at 13:17 carried both 🩺 lines; she resumed nothing. the want line holds: a dialog stands on dima's board, a killed codie gets its coordinator's resume
- live, 13:38–13:48 (done test 3): a throwaway codie on a glide card with one open step went idle; at 13:48:36 the watcher relayed the parked wake's two holds and clio's woken turn carried both 🩺 lines
- live, 13:48–13:52 (done test 5): the job unloaded at 13:48:44; clio got the watcher-down line, and at 13:52 this session's band read «🩺 watcher down 3 min» in red; reloaded at 13:52:09, it ticked at 13:52:12 and the chip was gone; its first tick told the probe killed with -9 while it was down, a crash and a resume-due to clio. the line's restart command was `kickstart -k`, which an unloaded job refuses: it now bootstraps first
- left open, each rare and named: a hold parked in the 3 min after the watcher dies is marked said and told by no one (main clio is woken by the watcher-down line at 3 min); a watcher restart may re-tell a hold the parked wake said while it was down (inference); a pid reused inside a minute hides a crash; `bootTime` 0 (sysctl silent) reads a reboot as crashes, older than this lane
- sixth sense round 1: a member stopped after its lane landed asked a resume (the record keeps its lane, loses its ticket), a delivery switched off then on flooded what it held back, a gone wing's events had no reader: fixed at `1c1d64b1`
- local reviews found the dialog wake muted with delivery on (it rode the parked line), a stopped watcher leaving lanes untold, and a refused alarm lost: fixed in `555124f5`
- kill read, 17 Dec 16:40: no stall the removed alarms would have told and the watcher missed. since the cutover the alarm log holds only the kept quiet-books «silent» lines (the last at 15:48, the herdr codie and sixth sense on the mods hang), and the watcher wrote `parked` events for the same two threads through 16:29; `deliver` stays on
- the shadow read for FRM-750, 19 Dec: the 8 alarms since the watcher got its own quiet and held-ping rules (5 silent members, 3 stuck pings, 15–17 Dec) each have a twin in `shadow.jsonl`, at most 1 min apart; no miss. the old alarms can leave once the verdict is adopted

### round 3, the old alarms leave, 23 Dec (FRM-750)
- the watcher tells every stuck member itself since 16:53; a week's logs replayed: 24 lines where its first draft said 122, each checked against the logs
- live, on throwaway haiku members under a throwaway wing whose own alarms were switched off:
  - one idle with its card open: one `parked` line at 10 min, one turn
  - one frozen mid-turn: one `hang` line at 10 min, one turn; red «stuck since 16:56» in the antenna, the tab and the chat of dima's window, his tick at 17:10; gone within a minute of its thaw
  - one silent in a 33 min call: one `quiet` line at 30 min with the long call's hint, one turn; main's old alarm rang the Mac for the same silence, the last time it could
  - one ended by `thread:stop`: no line. one killed with -9: a crash and a resume line, one turn
- the kill rule from here: `git revert` of the cut, then of the watcher's own rules

## verdict

- 2026-12-19 · **adopted** (dima's o9 tick: «Is it proven to be better than the previous one? If yes then let's swap and remove the old one») · all 8 old alarms since 15 Dec had a watcher twin, none missed; it also sees what they cannot, a crash and a dialog, each shown live on 14 Dec; hang and loop are proven on fixtures only. the old alarms leave in the next mods lane (FRM-750, steps 4 and 5)
