---
status: open
dates: 2026-10-23 → 2026-12-22
tickets: [PK-507, FRM-780, FRM-781, FRM-779, FRM-760, FRM-740, FRM-678, FRM-525]
tags: [tests, cpu, ci, commit, push, reviewer, exit lines, memory]
fed-by: incidents
---

# useless tests roast dima's mac: two months of making tests cheaper before anyone asked which deserve to exist

## the short version

- from October dima kept saying the tests fill his Mac and that some are useless. each time the fleet changed how tests run: a queue, cheaper starts, a virtual machine, a cache. nobody asked which tests should exist, so the number kept growing and ate the savings
- on 22 December he stopped the next cost fix and set the order: evidence, a report, a research question made together, the research, and only then a decision
- the cause: our own specs asked for «a test row» per line, and the reviewer could report a missing test but never a surplus one. his line «tests are good!» helped, but was the weakest push of all
- the decision, three ticks at 14:48: proof for every change, a kept test only when it earns its place; heavy suites once per finished piece, none on push; one careful cleanup of herdr's tests
- **more trouble with tests? read this first, then `measured`, and ask «which tests, how costly, how often» before touching how they run**

## what happened

- **23 Oct** · «why do Go test gate runs take so long?». first fix, about speed
- **6 to 10 Nov** · a queue, cheaper fixtures, a virtual machine for the Go tests, only related tests at commit: [the go story](../cpu-overload-freezes-the-fleet-tests-cli-go/story.md)
- **13 Nov** · his first explicit «I don't want useless tests». the answer taught agents to prove a test can fail, which is not the same as being needed
- **20 to 23 Nov** · the main confrontation: «maybe we should write fewer tests or rethink them», «you were silently writing more tests». one whole run of the main cc mod went from 448 to 170 processor-seconds: [the mods story](../cpu-overload-freezes-the-fleet-tests-cc-mods/story.md)
- **24 Nov** · tests move to the end of a feature: «few, each weighed». nothing checked it
- **21 and 22 Dec** · he sees it come back, and a guide line on cheap tests lands. clio proposes FRM-779, one more cost fix; he holds it: «the prevention doesn't work», «only useful tests»
- **22 Dec, 13:44 to 14:48** · evidence, report, question, research, decision, in one afternoon

## measured, 22 Dec

- herdr's mods: 1,168 → 2,405 tests in a month. the main cc mod: 2,105
- a sample of 154 tests in the main cc mod, one reader: 73 % useful, 24 % doubtful, 3 % dead. the waste is repeats at an expensive level, not junk
- a whole run of that mod: 163 to 243 processor-seconds the same day, about 12 seconds of the whole Mac. its limit had been raised from 187 to 245, each time with his yes: the first for 14 tests the reviewer asked for, the last because the suite outgrew it. he holds the raises were fair, since new features need tests
- the Mac is overloaded far less than in November: 49 % of checks started on a full Mac on 20 Nov, 9 % on 22 Dec (load 20 or more)
- 8 of 8 sampled commits got their tests from a spec line; 28 instruction lines push for more tests, none asked «is it worth having» with a check behind it
- **commit**, 15 to 22 Dec: 398 runs of related tests, 4 s on average, 27 s at worst, 1 in 8 over 10 s; on a full Mac 7.5 s (21 runs)
- **push**: about 29 minutes of test work a day, a third of it one group that reran on any changed file
- **GitHub against the Mac**, the same tests: the TypeScript suites 125 s against about 80 s, Go 176 s against 67 s. GitHub runs both side by side, so an answer comes 4 to 5 minutes after a push. GitHub: the last 10 green runs; the Mac: medians of real runs since 14 Dec, the TypeScript groups added up, Go in its virtual machine
- main's CI: 43 of the last 100 runs were cancelled by the next push
- the December mystery: every mod's tests halved between 4 and 8 Dec because Claude Code (2.1.336 → 2.1.339) changed how it runs a mod's code. a strong guess from its release notes, no old version was rerun. the climb after it is our own: the main mod went from about 114 to about 165, and the drop had hidden it

## what the research said

four readers; the question and the full answers are in `research/what-others-do/`, the entry with links is `docs/research-log/2026-12-22-testing.md`.

- agents write nearly twice the test code people do and rarely delete any
- two models told to write no tests solved almost as many tasks; no Claude model was tried, and a small loss is possible
- proof and a kept test are two things (Orchestrator, 6 Dec): the closest rule to what we need
- a tool may name surplus tests, never clear them: cut suites missed up to half of real failures in one study
- a cleanup grows back slowly, so it needs a repeat
- **not found**: any study of the best moment to run tests, or of a rule that keeps a suite small. what we chose is practice, and our own trial is the measure

## the decision, 22 Dec 14:48

1. **proof first** · every change shows proof; a new test is kept only when it catches a break dima would notice, or one that silently loses or exposes something of his, and nothing else does; the reviewer hunts surplus tests too. tried on the next ten tickets
2. **when they run**, FRM-780 · commit: related tests, 10 s at most, the rest is owed to the piece's end · the end of a piece: the touched suites once, one lane at a time · push: none · GitHub: everything
3. **one cleanup**, FRM-781, after the mods tests get cheaper (FRM-779) · herdr's costliest tests, each delete naming the test that still catches the break, about 20 old bugs replayed first
- dima on GitHub: it stays for now, as free help for a Mac that is being roasted; the smaller minutes of a private repo are solved later (FRM-760)
- dima on the setup: one personal Mac, no Mac mini and no date for one, so the answer fits this machine

## what we got wrong

- **clio read «useless» as «slow»** from 13 Nov: he named useless tests or their number on at least seven dates, and most answers were about cost. it cost dima the same talk again and again
- **clio's own specs asked for the tests**, while the reports blamed how they ran
- on 22 Dec clio told him herdr's mods grew from 10 to 400 tests; the count was wrong (1,168 → 2,405) and was corrected the same day
- «useless» was never the whole cost: heavy tests and whole runs repeated too often cost more than the dead ones
- his line «tests are good!» stood in memory with no word on which tests. he asked that day whether it hurts; it did, a little, and was rewritten

## the lines that keep it away

- `home/.claude/rules/code.md` § tests · `x:guide-code` § tests stay cheap · `x:crew-codie` how you work · `x:crew-sixth-sense`, the surplus step · `clio:shape-lane-dispatch` exit-lines, «it asks for proof, never for a test»
- the trials: the rule in `docs/test-drive/tests-proof-first.md`; the new timing from the day FRM-780 lands, after one week and two, against `measures/before-the-new-timing.md`

## his words

- PK-507:W1 (2026-12-22 13:44, dima): before any action on optimization, register my request about tests; a pocket item is enough. Fold my wishes about it and your initial proposals, so it's not lost.
- PK-507:W2 (2026-12-22 13:44, dima): explore how our tests look right now and what is off in tests, in terms of overall knowledge.
- PK-507:W3 (2026-12-22 13:44, dima): I want the tests reviewed by my previous concerns: no useless tests. Search for tests that are clearly dead weight and only invest in roasting my CPU. Search everything about tests and what is off.
- PK-507:W4 (2026-12-22 13:44, dima): then report to me, and let's figure out the research query together, based on what we have right now, the problem.
- PK-507:W5 (2026-12-22 13:44, dima): we already had a CPU roasting story, and now we have a regression, because tests started to grow again.
- PK-507:W6 (2026-12-22 13:44, dima): some parts of memory encourage tests, because tests are actually useful, but only when they are useful, not when they are written blindly.
- PK-507:W7 (2026-12-22 13:44, dima): gather all parts of this story, including all the evidence and the whole environment setup.
- PK-507:W8 (2026-12-22 13:44, dima): by environment setup I mean the memory encouragement about tests: I assume that without it you probably wouldn't write the tests, right? Or maybe you would, but the encouragement definitely invests in it, because it asks you to write tests and doesn't clarify how exactly. ❓
- PK-507:W9 (2026-12-22 13:44, dima): with all of that we then tailor the query for the research lane. It researches every possible approach, technique and best practice that would solve our problem, preferring what counters the exact problem we have now, for a setup where I would like to have tests, but only useful ones, while preventing the CPU roasting bottleneck and preventing useless tests.
- PK-507:W10 (2026-12-22 13:44, dima): only after we have that research result do we think of any actions. I already asked you to fix it a few times, maybe three or even four, and I feel how little the current way and the back-and-forth help.
- PK-507:W11 (2026-12-22 13:44, dima): let's do a proper fix: proper data gathering, evidence gathering, research, and a thoughtful, weighted decision on how to fix it properly.
- PK-507:W12 (2026-12-22 14:19, dima): the four research parts sound good for me. What I would add: also search for the best practice on when tests are best to run in modern multi-agent environments.
- PK-507:W13 (2026-12-22 14:19, dima): my concern is our tests running on commit. I'm not sure if it's still like this; maybe it's already fixed. I asked to rethink this approach, because our commits were incredibly slow, about 6 minutes, which is unacceptably long. Commits should be fast. ❓
- PK-507:W14 (2026-12-22 14:19, dima): think of it scaled to 20 lanes, for example. In an earlier month I had about 5 lanes in parallel, and we had very bad bottlenecks: everyone was committing and the tests ran on commits.
- PK-507:W15 (2026-12-22 14:19, dima): ask the researchers for the current best practices: does it actually make sense to run tests on commits, and if not, when is it best to run them? I want a reliable testing tactic that works but doesn't overload the system. ❓
- PK-507:W16 (2026-12-22 14:19, dima): in my case there is no separate Mac Mini for tests: one personal Mac that I use for my own purposes and that runs my fleet as well. How do we run tests properly there, at which moment: on commit, on push, or in CI only? ❓
- PK-507:W17 (2026-12-22 14:23, dima): what number is good then for my Mac? Is 170 a good number, or not very good? ❓
- PK-507:W18 (2026-12-22 14:23, dima): raising the cost limit is not necessarily bad: I remember the raise requests, and I approved them. In my mind we recently built many more meaningful features than before. New features need new tests, and without a budget raise no new tests appear, so it's kind of natural.
- PK-507:W19 (2026-12-22 14:23, dima): but all my previous asks still hold: I still want only good tests. Eventually the number of tests will still rise, so I still worry about scalability.
- PK-507:W20 (2026-12-22 14:33, dima): I'm actually glad about the optimizations we did to tests on commit, because a test on commit brings its own value: it's immediate feedback, so it makes sense.
- PK-507:W21 (2026-12-22 14:33, dima): what I'm not OK with is the heaviness this trick brings. After the optimization it became much better, but it is still a very fragile place. That's why I keep raising this concern.
- PK-507:W22 (2026-12-22 14:48, dima): I would be glad to move heavy tests off my personal machine too, but I have only one machine currently, this Mac. I would move the fleet onto something like a Mac mini if I had one, but I don't have the funds to buy one now; maybe in the future, no estimate. Currently we are on my Mac, and we should tailor the solution to my current setup.
- PK-507:W23 (2026-12-22 14:48, dima): what about my memory notes about tests, the encouragement? Is it still worth having them, or does it just hurt? ❓ I feel that it hurts, because I just asked you to write tests without proper guidance, and you wrote tests blindly and created the issues we currently try to solve. It's like an ask to create additional work for myself.
- PK-507:W24 (2026-12-22 14:48, dima): maybe remove that line about tests entirely, or groom it in a stricter way that asks you to write tests mindfully and shortly references our whole testing story, so coders know why they should be mindful about tests. How do you think? ❓
- PK-507:W25 (2026-12-22 14:48, dima): go into fleet stories and fold the story about the tests we just processed: my wishes about it and why I asked, what I wanted from the evidence gathering and the research query, all my concerns, the actions you did, the research results and our decision, so it is easily traceable in the future.
- PK-507:W26 (2026-12-22 14:48, dima): for example, if we have more trouble with tests in the future, you could easily peek into fleet stories and understand today's case: it's important history for further test optimization.
- PK-507:W27 (2026-12-22 14:48, dima, o7 steer): well, let's try. But can you measure how much time the tests take on GitHub compared to a test on my machine? My assumption is that GitHub is actually slow to run tests, but I'm just curious.
- PK-507:W28 (2026-12-22 14:48, dima, o7 steer): at least for now we keep tests on GitHub, because GitHub is a kind of free parallelization for tests, and my Mac is being roasted, so we definitely have to move it.
- PK-507:W29 (2026-12-22 14:48, dima, o7 steer): the catch: private mode will cut the CI minutes a lot, to about 2,000 in my memory. That's a big drop, but it's not to be solved now. Let's set this as decided and solve the private repo mode later, because we have too much stuff to solve at once.
- PK-507:W30 (2026-12-22 15:02, dima): let's also test drive this attempt to fix tests, once the solution is fully delivered and we have the new test running mode. Start the test drive when the ticket about tests is implemented and done, not now.
- PK-507:W31 (2026-12-22 15:02, dima): a test drive with a 1-week and a 2-week measure: we first measure for 1 week and log the results, then measure the second week.
- PK-507:W32 (2026-12-22 15:02, dima): what to measure: the difference of all the numbers before and after the fix. You can do the measures now and log them for easier comparison afterwards, or fold the numbers you already have, like the time to commit, the push and the CPU roasting numbers.
- PK-507:W33 (2026-12-22 15:02, dima): after 1 week we can already see from the numbers whether it worked with positive gains or not really. GitHub is nearly twice as slow as my Mac, a tricky trade-off that does not necessarily speed stuff up. It will likely reduce the CPU roasting, which is preferable, but the actual time will most likely be the same, maybe even slower somehow. Let's see.
