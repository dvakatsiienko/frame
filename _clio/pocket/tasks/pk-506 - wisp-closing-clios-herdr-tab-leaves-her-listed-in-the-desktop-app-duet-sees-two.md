---
id: PK-506
title: >-
  wisp: closing clio's herdr tab leaves her listed in the desktop app, duet sees
  two
status: open
assignee:
  - '@clio'
created_date: '2026-12-21T05:06:02Z'
updated_date: '2026-12-21T05:10:10Z'
field_updated_at:
  content: '2026-12-21T05:10:10.565Z'
labels:
  - xs
dependencies: []
priority: now
type: task
ordinal: 6100
workflow_history:
  - at: '2026-12-21T05:06:02Z'
    status: open
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-506:W1 (2026-12-19 inbox, dima): When I close your tab in herdr, you stay in the Claude desktop app, and then Duet sees two of you. How do we solve it? ❓ (shot: _hq/attachments/CleanShot 2026-12-19 at 22.55.11.jpg)
PK-506:W2 (2026-12-21 07:03, dima): The inbox holds a wisp about your not fully stopped thread in the Claude desktop app. I left it unarchived so you can clean it up yourself after investigating and fixing. Why is it like this, and how do we fix it? ❓
raw drop (19 Dec inbox, dima): when i close your tab in herdr, you stay in c desktop app, and then duet sees two of you. how to solve?

07:12 the cause: herdr's close hard-kills a thread after about 1 s, cc never gets to archive itself; his ⌘W and × bypass thread:stop. the 19 Dec thread c295c82e is marked archived; the fix is a rider in herdr's lane, ~/frame/.scratch/herdr-753/spec.md § the close leak
<!-- SECTION:NOTES:END -->
