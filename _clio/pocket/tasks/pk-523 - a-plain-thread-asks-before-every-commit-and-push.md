---
id: PK-523
title: a plain thread asks before every commit and push
status: done
assignee: []
created_date: '2026-12-28T09:19:03Z'
updated_date: '2026-12-28T09:20:25Z'
field_updated_at:
  status: '2026-12-28T09:20:10.088Z'
  content: '2026-12-28T09:20:25.538Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 20000
workflow_history:
  - at: '2026-12-28T09:19:05Z'
    status: open
  - at: '2026-12-28T09:20:10Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-523:W1 (2026-12-28 inbox, dima): a plain thread asks before every commit and push: you are allowed to commit and push always. To settle: the default everywhere or only in plain threads, and what still asks, a pr merge or a repo that deploys? ❓

raw drop (2026-12-28 inbox, dima): a plain thread asks before every commit and push. 27–28 dec, 🔥 firelink: finished, tested work waited on an orbit ask four times. cause: the `x:cmt` skill, § 1 (no `y` in his message → print the draft and wait) and § 1.1 (never push without the word `push`). a handoff then carried it on as a standing rule. dima: «You are allowed to commit and push always.» he grooms the skill with you. to settle: commit and push as the default everywhere or only in plain threads, what still asks (a pr merge, a repo that deploys). (from 🔥 firelink, on dima's ask, 28 dec)

done: the commit skill lost its permission step, commit and push is the default everywhere; a merge and a deploying repo keep their gates, 37cae0da

close: PK-523:W1 done — the default everywhere; still asked: a merge to main, a force push, and bytes main pushes go out together
<!-- SECTION:NOTES:END -->
