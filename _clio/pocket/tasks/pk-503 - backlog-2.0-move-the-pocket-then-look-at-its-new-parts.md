---
id: PK-503
title: 'backlog 2.0: move the pocket, then look at its new parts'
status: open
assignee: []
created_date: '2026-12-19T16:00:23Z'
updated_date: '2026-12-19T16:03:10Z'
field_updated_at:
  content: '2026-12-19T16:03:10.121Z'
labels:
  - s
dependencies: []
priority: now
type: task
ordinal: 4100
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
our pocket's tool went from 1.57.4 to 2.0.0 on 19 Dec
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-503:W1 (2026-12-19 17:57, dima): After evergreen is fully done, refresh the backlog to version 2 if there is any spare usage left.
PK-503:W2 (2026-12-19 18:01, dima): I peeked into the major release notes of Backlog version 2 and it seems to have a bunch of new capabilities. I don't know if we can solve all of them today; let's at least start with it. The migration looks not very small, so create at least a pocket item for it and do as much as possible today: either fully today, or what we can, and proceed on Monday after the Bun research.

19 Dec 18:02 tried on a copy: the first command moves 490 done items from archive/tasks/ to completed/ (2 unfinished stay), adds a 10-line section to _clio/AGENTS.md and puts it back if removed; every command our scripts use works. five scripts learn completed/. new parts to weigh on Monday: Flow (what can start now), Waiting for you (open questions in one place), workspaces (several repos in one board), project decisions, Groma maps

19 Dec 18:03 the move is done: backlog 2.0.0 in brew, 490 done items in completed/, pocket check green, its AGENTS.md section trimmed to one line. left for Monday, after the Bun research: its new parts, listed above
<!-- SECTION:NOTES:END -->
