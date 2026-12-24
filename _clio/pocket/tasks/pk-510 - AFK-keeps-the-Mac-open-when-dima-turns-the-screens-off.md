---
id: PK-510
title: AFK keeps the Mac open when dima turns the screens off
status: done
assignee: []
created_date: '2026-12-23T23:08:36Z'
updated_date: '2026-12-24T09:34:18Z'
field_updated_at:
  status: '2026-12-24T09:34:10.540Z'
  content: '2026-12-24T09:34:18.794Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 11000
workflow_history:
  - at: '2026-12-23T23:08:37Z'
    status: open
  - at: '2026-12-24T09:34:10Z'
    from: open
    status: done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
waits for his tick on the screens ask; follows FRM-784 (closed)
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- PK-510:W1 (2026-12-24 01:06, dima): keep the Mac open doesn't work: I left AFK mode on and went to rest, and the Mac locked, after 10, 15 or 20 minutes, I can't recall.
clio, 24 Dec 01:15: the hold itself had no gap, 15 starts a minute through the night. the screens were turned off by «pmset displaysleepnow» at 00:58:07, the second of a key press with Raycast busy (its «Sleep Displays», inference); macOS locks at once when a display goes off, and no hold stops that. opened again 01:03:45 through Sill

ticket: FRM-791
held: 2026-12-24 — FRM-791 his first real touch lights the screens

close: FRM-791 closed 24 Dec 11:34 on his «yes»

close: PK-510:W1 done → FRM-791:W1, closed 24 Dec
<!-- SECTION:NOTES:END -->
