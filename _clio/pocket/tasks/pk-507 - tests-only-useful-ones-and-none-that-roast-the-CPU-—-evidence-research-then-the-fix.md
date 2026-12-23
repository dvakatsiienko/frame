---
id: PK-507
title: >-
  tests: only useful ones, and none that roast the CPU — evidence, research,
  then the fix
status: done
assignee: []
created_date: '2026-12-22T11:45:11Z'
updated_date: '2026-12-23T18:03:26Z'
field_updated_at:
  status: '2026-12-23T18:03:04.774Z'
  content: '2026-12-23T18:03:26.277Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 11000
workflow_history:
  - at: '2026-12-22T11:45:12Z'
    status: open
  - at: '2026-12-23T18:03:04Z'
    from: open
    status: done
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

PK-507:W12 (2026-12-22 14:19, dima): the four research parts sound good for me. What I would add: also search for the best practice on when tests are best to run in modern multi-agent environments.
PK-507:W13 (2026-12-22 14:19, dima): my concern is our tests running on commit. I'm not sure if it's still like this; maybe it's already fixed. I asked to rethink this approach, because our commits were incredibly slow, about 6 minutes, which is unacceptably long. Commits should be fast. ❓
PK-507:W14 (2026-12-22 14:19, dima): think of it scaled to 20 lanes, for example. In an earlier month I had about 5 lanes in parallel, and we had very bad bottlenecks: everyone was committing and the tests ran on commits.
PK-507:W15 (2026-12-22 14:19, dima): ask the researchers for the current best practices: does it actually make sense to run tests on commits, and if not, when is it best to run them? I want a reliable testing tactic that works but doesn't overload the system. ❓
PK-507:W16 (2026-12-22 14:19, dima): in my case there is no separate Mac Mini for tests: one personal Mac that I use for my own purposes and that runs my fleet as well. How do we run tests properly there, at which moment: on commit, on push, or in CI only? ❓

PK-507:W17 (2026-12-22 14:23, dima): what number is good then for my Mac? Is 170 a good number, or not very good? ❓
PK-507:W18 (2026-12-22 14:23, dima): raising the cost limit is not necessarily bad: I remember the raise requests, and I approved them. In my mind we recently built many more meaningful features than before. New features need new tests, and without a budget raise no new tests appear, so it's kind of natural.
PK-507:W19 (2026-12-22 14:23, dima): but all my previous asks still hold: I still want only good tests. Eventually the number of tests will still rise, so I still worry about scalability.

PK-507:W20 (2026-12-22 14:33, dima): I'm actually glad about the optimizations we did to tests on commit, because a test on commit brings its own value: it's immediate feedback, so it makes sense.
PK-507:W21 (2026-12-22 14:33, dima): what I'm not OK with is the heaviness this trick brings. After the optimization it became much better, but it is still a very fragile place. That's why I keep raising this concern.

PK-507:W22 (2026-12-22 14:48, dima): I would be glad to move heavy tests off my personal machine too, but I have only one machine currently, this Mac. I would move the fleet onto something like a Mac mini if I had one, but I don't have the funds to buy one now; maybe in the future, no estimate. Currently we are on my Mac, and we should tailor the solution to my current setup.
PK-507:W23 (2026-12-22 14:48, dima): what about my memory notes about tests, the encouragement? Is it still worth having them, or does it just hurt? ❓ I feel that it hurts, because I just asked you to write tests without proper guidance, and you wrote tests blindly and created the issues we currently try to solve. It's like an ask to create additional work for myself.
PK-507:W24 (2026-12-22 14:48, dima): maybe remove that line about tests entirely, or groom it in a stricter way that asks you to write tests mindfully and shortly references our whole testing story, so coders know why they should be mindful about tests. How do you think? ❓
PK-507:W25 (2026-12-22 14:48, dima): go into fleet stories and fold the story about the tests we just processed: my wishes about it and why I asked, what I wanted from the evidence gathering and the research query, all my concerns, the actions you did, the research results and our decision, so it is easily traceable in the future.
PK-507:W26 (2026-12-22 14:48, dima): for example, if we have more trouble with tests in the future, you could easily peek into fleet stories and understand today's case: it's important history for further test optimization.
PK-507:W27 (2026-12-22 14:48, dima, o7 steer): well, let's try. But can you measure how much time the tests take on GitHub compared to a test on my machine? My assumption is that GitHub is actually slow to run tests, but I'm just curious.
PK-507:W28 (2026-12-22 14:48, dima, o7 steer): at least for now we keep tests on GitHub, because GitHub is a kind of free parallelization for tests, and my Mac is being roasted, so we definitely have to move it.
PK-507:W29 (2026-12-22 14:48, dima, o7 steer): the catch: private mode will cut the CI minutes a lot, to about 2,000 in my memory. That's a big drop, but it's not to be solved now. Let's set this as decided and solve the private repo mode later, because we have too much stuff to solve at once.

PK-507:W30 (2026-12-22 15:02, dima): let's also test drive this attempt to fix tests, once the solution is fully delivered and we have the new test running mode. Start the test drive when the ticket about tests is implemented and done, not now.
PK-507:W31 (2026-12-22 15:02, dima): a test drive with a 1-week and a 2-week measure: we first measure for 1 week and log the results, then measure the second week.
PK-507:W32 (2026-12-22 15:02, dima): what to measure: the difference of all the numbers before and after the fix. You can do the measures now and log them for easier comparison afterwards, or fold the numbers you already have, like the time to commit, the push and the CPU roasting numbers.
PK-507:W33 (2026-12-22 15:02, dima): after 1 week we can already see from the numbers whether it worked with positive gains or not really. GitHub is nearly twice as slow as my Mac, a tricky trade-off that does not necessarily speed stuff up. It will likely reduce the CPU roasting, which is preferable, but the actual time will most likely be the same, maybe even slower somehow. Let's see.

PK-507:W34 (2026-12-22 15:11, dima): can we somehow do it in a smart way then? I assume the default approach for a lane will be to slay to GitHub and wait for its CI. Can we tweak that behavior: instead of waiting, what else could the lane do? ❓
PK-507:W35 (2026-12-22 15:11, dima): it's tricky: if codie slays ahead of time, he still has to slay one last time and wait for a green CI on the final implementation step, so the final wait is unavoidable.
PK-507:W36 (2026-12-22 15:11, dima): asking a lane to go ahead after the final slay, without waiting for the CI, is still not really good: if it takes the next ticket and the CI fails, that causes context switching. Are there any smart ways to solve this, or do we accept the waiting for the CI? ❓

close: 23 Dec, his tick 20:02. built and landed: rules/code.md § tests, the timing, the story useless-tests-roast-dimas-mac; W13 to W36 open lines moved to FRM-780, his pick FRM-779, the trials docs/test-drive/tests-timing.md and tests-proof-first.md

close: PK-507:W1–W12 done, PK-507:W13–W16 moved to FRM-780, PK-507:W17–W19 answered in the story, PK-507:W20–W22 moved to FRM-780, PK-507:W23–W26 done, PK-507:W27–W36 moved to FRM-780
<!-- SECTION:NOTES:END -->
