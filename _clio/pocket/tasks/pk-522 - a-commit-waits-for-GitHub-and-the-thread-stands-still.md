---
id: PK-522
title: a commit waits for GitHub and the thread stands still
status: done
assignee: []
created_date: '2026-12-28T09:18:58Z'
updated_date: '2026-12-28T09:20:25Z'
field_updated_at:
  status: '2026-12-28T09:20:09.262Z'
  content: '2026-12-28T09:20:25.333Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 19000
workflow_history:
  - at: '2026-12-28T09:19:00Z'
    status: open
  - at: '2026-12-28T09:20:09Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-522:W1 (2026-12-28 inbox, dima): frame commits are slow again, the wait only moved to GitHub: the thread waited 3 min 12 s for its tests over one python script. 2 to 6 minutes a commit is unacceptable, maybe worse than the local tests were. Does a push need to wait at all, who hears of a red run if nobody waits, does a small script need the full test set, should `--push` always go to the background? ❓

raw drop (2026-12-28 inbox, dima): frame commits are slow again, the wait only moved to github. 27 dec 23:50, one python script, `x lane commit --push`: the commit took 2 s, then the thread waited until 23:54 for github's tests (3 min 12 s, run 52176753766). `--push` waits for github's verdict by design, and firelink ran it in the foreground, so the whole thread stood still. dima: 2 to 6 minutes a commit is unacceptable, maybe worse than the local tests were; he wants to grill you on the fix. to settle: does a push need to wait at all, who hears of a red run if nobody waits, does a small script need the full test set, should `--push` always go to the background. (from 🔥 firelink, on dima's ask, 28 dec)

done: `x lane commit --push` ends once the push stands, 2a6ff14d; a red on main reaches clio by her watch; the skill runs commits in the background, 37cae0da

close: PK-522:W1 done — a push waits for nobody; clio's ci watch and each piece's own background read hear a red; a small script's shorter check is FRM-760, running today
<!-- SECTION:NOTES:END -->
