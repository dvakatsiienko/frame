---
id: PK-497
title: >-
  Duet's memory lives in frame, read through Desktop Commander; the claude.ai
  instructions copy script retires
status: done
assignee: []
created_date: '2026-12-13T14:44:12Z'
updated_date: '2026-12-14T12:25:33Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 25000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-497:W1 (2026-12-13 16:39, dima): now that Duet can read my FS, bring back your idea of evolving Duet's memory in frame, instead of Duet growing its own memory branch on its side; I already told it to keep its memory minimal.
PK-497:W2 (2026-12-13 16:39, dima): the manual copy-paste script into the claude.ai instructions can also go, at some point; maybe not today, I have lots more chores.
kept: 2026-12-13 — not FRM-663 (that one splits cc memory by surface); waits for the bridge research (docs/research/duet-mac-bridge.md)

14:25 close: dima 14:24 «are you sure we didn't complete it already?» — yes. W1 done: Duet's memory lives in frame, _duet/AGENTS.md (b3cef7ed), read through duet-mac-door (Tailscale Funnel), its claude.ai memory one pointer line. W2 moved to PK-480: the memory-sync copy into claude.ai instructions is part of its desktop-app-off weigh, which dima holds with Duet. the 'kept' line was stale.

close: W1 done (b3cef7ed, _duet/AGENTS.md); W2 moved to PK-480
<!-- SECTION:NOTES:END -->
