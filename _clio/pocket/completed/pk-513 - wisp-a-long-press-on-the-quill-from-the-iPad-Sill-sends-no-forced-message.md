---
id: PK-513
title: 'wisp: a long press on the quill from the iPad (Sill) sends no forced message'
status: done
assignee: []
created_date: '2026-12-25T00:05:46Z'
updated_date: '2026-12-25T00:50:59Z'
field_updated_at:
  content: '2026-12-25T00:50:59.697Z'
  status: '2026-12-25T00:50:59.902Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 11000
workflow_history:
  - at: '2026-12-25T00:05:48Z'
    status: open
  - at: '2026-12-25T00:50:59Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- PK-513:W1 (2026-12-25 02:03, dima): wisp, fold it: for some reason, when I am in the Sill app on the iPad, holding the quill button does not force the send.

- PK-513:W2 (2026-12-25 02:03, dima): ❓ I am on the iPad now, why do the screens not turn off? Turn them off please.

clio, 02:06: W2 done by hand, both screens at no light with a way back (.scratch/screens-dark-by-hand.sh). the cause: his typing ends 💨, and Sill counts as him using the Mac, so the dark never came due; a fix is weighed with FRM-795

- PK-513:W3 (2026-12-25 02:51, dima): the hold on the quill is solved on the iPad: I switched to the vertical view in Sill.

close: 2026-12-25 02:52, W1 solved by him, Sill in the vertical view (W3); W2 done at 02:12, its cause stands as an open case in .scratch/afk-touch/spec.md, FRM-795
<!-- SECTION:NOTES:END -->
