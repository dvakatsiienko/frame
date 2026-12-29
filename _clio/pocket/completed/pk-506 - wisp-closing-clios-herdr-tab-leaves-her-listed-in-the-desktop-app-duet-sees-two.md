---
id: PK-506
title: >-
  wisp: closing clio's herdr tab leaves her listed in the desktop app, duet sees
  two
status: done
assignee:
  - '@clio'
created_date: '2026-12-21T05:06:02Z'
updated_date: '2026-12-26T10:05:05Z'
field_updated_at:
  status: '2026-12-26T10:04:49.926Z'
  content: '2026-12-26T10:05:05.452Z'
labels:
  - xs
dependencies: []
priority: now
type: task
ordinal: 6100
workflow_history:
  - at: '2026-12-21T05:06:02Z'
    status: open
  - at: '2026-12-26T10:04:49Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-506:W1 (2026-12-19 inbox, dima): When I close your tab in herdr, you stay in the Claude desktop app, and then Duet sees two of you. How do we solve it? ❓ (shot: _hq/attachments/CleanShot 2026-12-19 at 22.55.11.jpg)
PK-506:W2 (2026-12-21 07:03, dima): The inbox holds a wisp about your not fully stopped thread in the Claude desktop app. I left it unarchived so you can clean it up yourself after investigating and fixing. Why is it like this, and how do we fix it? ❓
raw drop (19 Dec inbox, dima): when i close your tab in herdr, you stay in c desktop app, and then duet sees two of you. how to solve?

07:12 the cause: herdr's close hard-kills a thread after about 1 s, cc never gets to archive itself; his ⌘W and × bypass thread:stop. the 19 Dec thread c295c82e is marked archived; the fix is a rider in herdr's lane, ~/frame/.scratch/herdr-753/spec.md § the close leak

07:27 correction: codie's probe did not bear out the 1 s kill; small threads closed the old way left the app's list. the fix is built (fb114f1e), live after the sixth sense's clean; open until his next real close of a big thread shows it gone from the Claude app and Duet

08:12 the new close is live since 08:01; its spec sits in ~/frame/.scratch/_archive/herdr-753/. left: his next real close of a big clio thread, and one known gap: a tab bar reload right after he presses close loses that close, the tab stays open

08:18 the 19 Dec row left the Claude app's sidebar after its archive mark (seen 08:19); three codie probe rows are there now, tilde has them

08:20 evidence at last (tilde, ~/frame/.scratch/_archive/herdr-753/close-leak/evidence.md): the three probe rows still listed at 08:19 are the ones closed the old way, with no archive mark; the five closed the new way are gone. reading, not proven: an unmarked row drops, then returns at a later refresh. so the first cause (the bare close leaves no mark) holds, thread size aside

2026-12-21 08:45, from tilde (codie 08:32): the three old-way probe rows still stood 11 min after a late archive mark, and resume + thread:stop did not clear them; a mark set late clears no listed row, threads marked as they ended had not come back by 08:21. guess, untested: the app re-reads its list only at a restart. dima clears a row by right click › Archive

PK-506:W3 (2026-12-21 19:04, dima): A wisp: someone left a bunch of probes in the Claude desktop app again, while the herdr antenna is clean. (shot: ~/Desktop/screenshots/CleanShot 2026-12-21 at 19.04.39.jpg)

19:15 the cause: nine probe threads closed with no archive mark (6 surf-sense, 2 mods-live, 1 surface-probe), exactly the nine rows he shot; their marked twins are gone since the app restarted at 13:28. the marks are written now. unproven: a late mark clears a row only at the app restart. next, with codie: `mods:live` and any thread ended by `hc kill` write the mark by thread-stop.ts markArchived, so no door skips it; remote control off does not help, the app lists unbridged ones too

PK-506:W4 (2026-12-22 07:31, dima): Yesterday I closed your tab in herdr and you were properly gone from the Claude desktop app too: log one attempt that worked. Keep it open one more day; I close you this evening, and if you are removed properly again, it is fixed.
attempt 1 that worked: his close of the main clio on 21 Dec evening, confirmed by him

kept: 2026-12-24 — W4 waits for his word on a second clean close

closes when: dima says whether a second clean close of the tab is wanted

PK-506:W5 (2026-12-25 13:52, dima): I tested it once, and on the last tab close, when I stopped you, it worked fine. I want one more confirmation: next time I stop you fully, I check it. If you leave the Claude desktop app properly too, this item is solved. Remind me about it at your nearest halt.

14:17 stays open: W5, his second look at the next full stop; the commit only carried its reminder

PK-506:W6 (2026-12-25 15:22, dima): halt, and I test this item now. The exit criterion: when I close the herdr tab with you and crow, your thread and crow's disappear from the Claude desktop app too, right? ❓

PK-506:W7 (2026-12-25 15:22, dima): I keep an eye on it and tell you at the next boot. If I forget, ask me whether the test passed.

PK-506:W8 (2026-12-25 15:22, dima): I see another bunch of probes in the Code desktop app. Go and stop every single probe thread, and check the habits: I asked before not to leave probes. I assume they are codie's or the verifier's strays, so their habits should leave no stray probes. When a probe is done, codie clears it in place; you shouldn't clean up after them.

15:30 the four rows (c1 to c4) were a sixth sense's: `claude -p` runs of FRM-793's fifteenth round on 24 Dec, whose transcripts its script rewrote as terminal threads, so the app listed them; no program was alive and `thread:stop` takes only a live one, so its rule had nothing to call. all four carry the archive mark now; the rows stand until the app restarts (a late mark, 21 Dec). crew-dna's probe line now names the door for a probe with no program left

kept: 2026-12-25 — W6 and W7: his look after this halt, asked at the next boot

PK-506:W9 (2026-12-25 inbox, dima): your PK-506: the test passed. Both crow's thread and yours cleared from the Claude desktop app when you stopped crow and I then closed your own tab.

raw drop (25 Dec inbox, dima): - your pk-506: test passed. both crow and your thread cleared from c desktop app when you stopped crow and i then clsosed your own tab.

close: W1, W2, W3, W4 done, the new close marks every thread archived; W5, W6, W7, W9 done, his test passed on 25 Dec; W8 done, crew-dna names the door for a probe with no program
<!-- SECTION:NOTES:END -->
