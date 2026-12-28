---
id: PK-534
title: 'spare weekly usage: useful procedures ready to unfold, from Theo''s video'
status: open
assignee: []
created_date: '2026-12-28T12:40:28Z'
updated_date: '2026-12-28T12:40:31Z'
field_updated_at:
  content: '2026-12-28T12:40:31.185Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 31000
workflow_history:
  - at: '2026-12-28T12:40:30Z'
    status: open
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-534:W1 (2026-12-28 14:39, dima): this drop is about a video by Theo, https://youtu.be/vndWIXZtD1A (/x:yt-transcript transit): tips and tricks on using a lot of weekly usage efficiently. Read it after your second wind, so you're on a fresh head.

PK-534:W2 (2026-12-28 14:39, dima): I currently have 2x usage, which is pretty large, and we use it our own efficient way. A lot of Theo's advice is about his T3 Code, which I don't use, but some of it is actually pretty useful: you could definitely borrow some parts and apply them to our fleet.

PK-534:W3 (2026-12-28 14:39, dima): go through the video and find all possible tips, tricks, prompts, ideas and flows we could borrow, in a smart and reusable way. Suggest me the prompts, the processes and the activities that would burn the spare usage in a smart way.

PK-534:W4 (2026-12-28 14:39, dima): what I don't want: spending the weekly unnecessarily, wasting it. What I want is smart usage: burn the weekly and have useful stuff done along with it, ideally optimizing the fleet.

PK-534:W5 (2026-12-28 14:39, dima): why: Anthropic occasionally activates a promo with 2x usage, or an unexpected weekly reset that gives 2x a week too. Now I have just the 2x, my reset is already used. I'm sometimes not prepared: not enough planned scope to burn it, and then I have to find something useful in rush mode. I don't like it.

PK-534:W6 (2026-12-28 14:39, dima): propose a few escape hatches: backup plans, really useful procedures that are parked, useful on their own too, and that we just unfold when such a promo gives a lot of free usage. I'd always have a backup plan with something useful.

PK-534:W7 (2026-12-28 14:39, dima): exit criteria: 1. easy to run and easy to find; 2. visible, an essential part of our fleet's flows: maybe a skill, maybe a recipe. I think a skill is better.

PK-534:W8 (2026-12-28 14:39, dima): also propose where to park it: in your own skills, in the general skills of the entire fleet, or in a recipe. ❓

PK-534:W9 (2026-12-28 14:39, dima): it must be useful, not wasteful, and ideally not very expensive: maximum gains at the cheapest cost. The goal is not to burn the weekly, it is to have useful stuff to do when I have a lot of it. Ideally these activities are useful even without 2x: we could just run optimizations in maintenance mode occasionally.

his five shots of the video, read 28 Dec (files: ~/Desktop/screenshots/CleanShot 2026-12-28 at 14.34.57, 14.35.17, 14.35.40, 14.35.47, 14.36.03 .jpg), Theo's «prompts to burn with»:
- make (thing) x% faster; make (thing) x% smaller
- audit my history and find places where we were bottlenecked by compute. how can we use less compute? how can I give you more compute to do more work?
- audit my history and find places where tool calls were slow. how much time is spent waiting on things? what can we speed up by 10x?
- go through all the agent configs on all my machines; make sure they all preserve history for at least 6 months
- a review loop, cut off in the shot: «… they should verify it is … the code is as good and simple as it possibly can be (cap at 5 loops)»
- «garbage prompts» by his own word: «go through everything and close as much as you reasonably can»; «port everything in this project to rust so I can see how it benefits. start by porting the unit tests …»
- go through my entire history of agents on this machine over the last 30 days: where things were inefficient or blocked for silly reasons, where agents took longer than expected; highlight the cases, we go through them step by step
- go through my entire history across the fleet, take the failure cases that pop up regularly and turn them into an eval: recreate the failure points with everything (skills, tools, system prompt, CLAUDE.md) in a simple test environment, confirm they still fail as in real use, then iterate on prompts, skills and tools to raise the score; use Claude Code directly, parallelize heavily

ours already, to weigh beside it: FRM-184 «from the pocket» holds the spare-quota items, the skill eval first (`habit-ctx-load-balancing`); recipes/, clio:system-checkup, x:review-messhunt, clio:lowtide-cuts. `claude plugin eval` runs only on his word
<!-- SECTION:NOTES:END -->
