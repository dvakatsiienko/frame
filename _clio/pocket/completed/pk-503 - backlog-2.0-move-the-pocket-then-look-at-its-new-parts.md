---
id: PK-503
title: 'backlog 2.0: move the pocket, then look at its new parts'
status: done
assignee: []
created_date: '2026-12-19T16:00:23Z'
updated_date: '2026-12-19T16:13:39Z'
field_updated_at:
  status: '2026-12-19T16:13:22.846Z'
  content: '2026-12-19T16:13:39.125Z'
labels:
  - s
dependencies: []
priority: now
type: task
ordinal: 4100
workflow_history:
  - at: '2026-12-19T16:13:22Z'
    from: open
    status: done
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

PK-503:W3 (2026-12-19 18:04, dima): Let's take care of the backlog now then.
PK-503:W4 (2026-12-19 18:06, dima): Go with everything possible on backlog 2 today, and upgrade the read-aloud engine right away too; I listen after.
PK-503:W5 (2026-12-19 18:08, dima): Backlog doesn't work for me in the terminal: «backlog task list» hangs, and «backlog» alone shows an empty screen in Rex.

19 Dec 18:12 the new parts, weighed: the redrawn board and web page come as they are; Flow shows all 11 items ready, since our waits live in the flyway; questions and «waiting for you» copy orbit; workspaces need a second project on Backlog, we have one, the rest is linear; project decisions copy memory and the adrs; Groma is a map we have no use for yet. none adopted. the empty screen: not reproduced in a new Rex tab (bl-probe) or in a bare terminal at three sizes, his shell dates from 17 Dec, before the upgrade; he tries a new tab

19 Dec 18:13 his empty screen is gone («now works»): an old shell from before the zsh upgrade. the October folder ~/frame/.backlog is in the Trash on his tick. all of PK-503 is done

close: PK-503:W1 done · PK-503:W2 done · PK-503:W3 done · PK-503:W4 done, the read-aloud engine runs in this session · PK-503:W5 done
<!-- SECTION:NOTES:END -->
