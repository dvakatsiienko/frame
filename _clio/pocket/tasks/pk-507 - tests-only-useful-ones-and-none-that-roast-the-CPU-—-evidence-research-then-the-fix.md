---
id: PK-507
title: >-
  tests: only useful ones, and none that roast the CPU — evidence, research,
  then the fix
status: open
assignee: []
created_date: '2026-12-22T11:45:11Z'
updated_date: '2026-12-22T12:09:58Z'
field_updated_at:
  content: '2026-12-22T12:09:58.721Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 11000
workflow_history:
  - at: '2026-12-22T11:45:12Z'
    status: open
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-507:W1 (2026-12-22 13:44, dima): before any action on optimization, register my request about tests; a pocket item is enough. Fold my wishes about it and your initial proposals, so it's not lost.
PK-507:W2 (2026-12-22 13:44, dima): explore how our tests look right now and what is off in tests, in terms of overall knowledge.
PK-507:W3 (2026-12-22 13:44, dima): I want the tests reviewed by my previous concerns: no useless tests. Search for tests that are clearly dead weight and only invest in roasting my CPU. Search everything about tests and what is off.
PK-507:W4 (2026-12-22 13:44, dima): then report to me, and let's figure out the research query together, based on what we have right now, the problem.
PK-507:W5 (2026-12-22 13:44, dima): we already had a CPU roasting story, and now we have a regression, because tests started to grow again.
PK-507:W6 (2026-12-22 13:44, dima): some parts of memory encourage tests, because tests are actually useful, but only when they are useful, not when they are written blindly.
PK-507:W7 (2026-12-22 13:44, dima): gather all parts of this story, including all the evidence and the whole environment setup.
PK-507:W8 (2026-12-22 13:44, dima): by environment setup I mean the memory encouragement about tests: I assume that without it you probably wouldn't write the tests, right? Or maybe you would, but the encouragement definitely invests in it, because it asks you to write tests and doesn't clarify how exactly. ❓
PK-507:W9 (2026-12-22 13:44, dima): with all of that we then tailor the query for the research lane. It researches every possible approach, technique and best practice that would solve our problem, preferring what counters the exact problem we have now, for a setup where I would like to have tests, but only useful ones, while preventing the CPU roasting bottleneck and preventing useless tests.
PK-507:W10 (2026-12-22 13:44, dima): only after we have that research result do we think of any actions. I already asked you to fix it a few times, maybe three or even four, and I feel how little the current way and the back-and-forth help.
PK-507:W11 (2026-12-22 13:44, dima): let's do a proper fix: proper data gathering, evidence gathering, research, and a thoughtful, weighted decision on how to fix it properly.
the related wishes: PK-349:W3262 to W3264 (13:33), PK-502:W71, W72, W74, W75 (21 Dec), PK-463:W4 (20 Nov, «are you sure we write tests the right way?»), FRM-740:W2879 (18 Nov), his 13 Nov 23:36 «I don't want useless tests», FRM-779:W1 and W2
clio's first proposals, 13:42, held as input to the research, none acted on: a) the rule «tests are good!» becomes «a test stays only if it catches a break he would notice, and no other test catches it», the reviewer has the rest deleted; b) a clear-out of the mods tests, then the herdr ones, by breaking the code on purpose and seeing which test alone notices; c) a cost limit that follows the cost down by itself, raised only by his tick, the herdr mods get one too
held with it: FRM-779 (his «ok» for before Oxc, 13:28, now after the research by W1 and W10)
steps: 1 evidence, four reads into ~/frame/.scratch/tests-only-useful/ · 2 the report to him · 3 the research query, made with him · 4 the research lane · 5 the weighed decision

22 Dec 14:15: the four evidence files are in ~/frame/.scratch/tests-only-useful/ (1-history, 2-environment, 3-cc-mods, 4-other-suites), the report went to dima, the research question's draft is research-query-draft.md beside them
<!-- SECTION:NOTES:END -->
