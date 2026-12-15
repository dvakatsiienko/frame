---
id: PK-500
title: 'orbit: an ask wakes the one who waits on it (his «for now, keep it»)'
status: open
assignee: []
created_date: '2026-12-15T11:25:27Z'
updated_date: '2026-12-15T11:25:42Z'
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
<!-- SECTION:NOTES:END -->
