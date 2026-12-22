---
topics: testing, ai-agents, test-suites, git-hooks, ci
wish: PK-507
---

# How do you keep a test suite small, useful and cheap when AI agents write the code, and when should tests run? (22 Dec 2026)

Answer in english. Prefer 2025 and 2026 sources, primary ones (engineering blogs, papers, tool docs, repos), with a link beside each claim and the measured number where one exists. Say plainly when a claim is opinion, and where sources disagree.

## our setup

One personal Mac (14 cores, no second machine), used by its owner and by several AI coding agents in parallel: 2 to 5 lanes today, 20 should be possible. TypeScript, Go and some Swift, about 8,000 tests; vitest, `go test`, and a host's own plugin test runner. Every feature is written from a spec whose lines ask for proof; a coder agent answers each line with a test; a reviewer agent sends back missing or hollow tests, never unneeded ones. Since 1 Dec the agents added about 1.2 lines of test per line of code. A sample judged about 73 % of tests useful, 24 % doubtful, 3 % dead. Cost comes from tests that start a whole session or program for simple logic, and from whole suites run many times a day. A commit now runs format, typecheck and only the related tests: median 6 s, slowest tenth 23 s (in November it was minutes, everyone waiting in a queue). A push runs whole suites through turborepo's cache.

## the wants, the owner's words

- PK-507:W9 (2026-12-22 13:44, dima): with all of that we then tailor the query for the research lane. It researches every possible approach, technique and best practice that would solve our problem, preferring what counters the exact problem we have now, for a setup where I would like to have tests, but only useful ones, while preventing the CPU roasting bottleneck and preventing useless tests.
- PK-507:W12 (2026-12-22 14:19, dima): the four research parts sound good for me. What I would add: also search for the best practice on when tests are best to run in modern multi-agent environments.
- PK-507:W14 (2026-12-22 14:19, dima): think of it scaled to 20 lanes, for example. In an earlier month I had about 5 lanes in parallel, and we had very bad bottlenecks: everyone was committing and the tests ran on commits.
- PK-507:W15 (2026-12-22 14:19, dima): ask the researchers for the current best practices: does it actually make sense to run tests on commits, and if not, when is it best to run them? I want a reliable testing tactic that works but doesn't overload the system. ❓
- PK-507:W16 (2026-12-22 14:19, dima): in my case there is no separate Mac Mini for tests: one personal Mac that I use for my own purposes and that runs my fleet as well. How do we run tests properly there, at which moment: on commit, on push, or in CI only? ❓

## the vectors

1. **Which tests deserve to exist, and who decides?** How teams with AI coders keep suites small. Evidence on AI-written tests: redundancy, over-testing, tests of the implementation. How a surplus test is found by machine (mutation testing, coverage overlap, test-suite minimisation, tests that never failed), what that costs, how tests are deleted safely, who did it and what broke.
2. **How is something proven without a new test?** Types, assertions and checks at the boundary, a live run, a screenshot, property tests, one table in place of twenty rows, a throwaway check that is not committed. What reviewers accept as proof.
3. **How cheap must a test be, and how is it made cheap?** Budgets per test and per suite, sharing expensive starts, keeping logic out of the host, test impact analysis, reusing a green result.
4. **When should tests run?** On each edit, on commit, on push, at the end of a finished piece, in CI, in a merge queue, nightly. What teams running many agents in parallel do, on one machine and with remote runners. Is a test in a pre-commit hook worth it at all? How to share one machine between agents: a queue, a cap, priorities, low-power cores. What free or cheap remote running would take off the Mac. A recommended table for our case: the moment, what runs, its time limit.
5. **What keeps it that way when nobody remembers the rule?** Budgets that follow the cost down, a test count against code, a reviewer's step for surplus, instructions for coding agents that measurably cut useless tests. Did anyone measure an instruction's effect?

## already tried here, do not propose it as new

- held: cheaper fixtures and fewer git calls, only related tests at commit, one shared session start per test file, turborepo's cache at push for the go suite
- worked, then eroded as tests grew: a linux vm for go tests, the shared session start
- failed or dropped: a fixed cost limit (raised three times, never lowered), the written rule «few, each weighed», moving pure logic off the session host (under 1 % saved), splitting the go package, turning vitest isolation off, a slower poll
- never tried: deleting a test because it is not needed; a reviewer's step for surplus tests; a trial with and without the pressure to test

## the output

For each vector: the 3 to 5 strongest answers, who really does it, the numbers, what broke, whether it fits AI agents on one Mac, what it would replace here. Then the three changes with the best effect for their effort, a small side by side trial that would test the first one, and what you could not find.
