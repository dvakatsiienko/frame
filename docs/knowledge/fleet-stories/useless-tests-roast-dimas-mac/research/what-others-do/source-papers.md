# papers and evidence: which tests deserve to exist, and what keeps the suite small

Read 2026-12-22. Every linked source was opened. arXiv papers are preprints unless a venue is named. «inference» = mine; «?» = unverified. `1-` to `4-` are our four files beside the brief, all dated 2026-12-22.

## the answer in short

- **Prompt pressure changes how much agents test, and much less whether they solve the task.** In the one large trial, 84 % of the runs that switched between writing and not writing tests kept the same result, and telling two models not to write tests cut input tokens 33 to 49 %. A small loss in solved tasks was not ruled out (vector 5).
- **No study found measures a rule or a reviewer that cuts surplus tests in a kept codebase.** Our trial would fill a real gap.
- **A machine can nominate surplus tests; it cannot clear them for deletion.** Reduced suites missed up to 52.2 % of real failed builds, and mutation scores did not predict which (2018).
- **Agents add tests and rarely remove or edit them.** That is measured, and it matches our 132 test files added against 20 deleted (`2-environment.md`, part B).
- **AI tests are not mostly junk.** They are weak in known places: loose value checks, mocks, error paths. That fits our 73 / 24 / 3 split (`3-cc-mods.md`, one reader's judgement).

## vector 1 · which tests deserve to exist

### do agents over-test? the findings disagree

Yes, by volume:
- 6,582 human-agent PRs against 3,122 human PRs: about the same share carry tests (42.9 % and 40.0 %), but the test-to-source line ratio is nearly double. [MSR 2026, Jan 2026](https://arxiv.org/abs/2601.21194)
- 114,134 merged PRs in 391 Java repos, Jan 2025 to Apr 2026: agent-supported PRs add tests more often (odds ratio 1.50 to 1.58), modify them less (0.70 to 0.76) and delete them less (0.51 to 0.77). [Milanese et al., Oct 2026](https://arxiv.org/abs/2610.35297)
- 1.2 million commits of 2025 in 2,168 TypeScript, JavaScript and Python repos: 23 % of agent commits touch tests against 13 % for others; 36 % add mocks against 26 %. [MSR 2026, Jan 2026](https://arxiv.org/abs/2602.00409)

Often without new coverage:
- 4,882 agent PRs: among the measured PRs with code and tests, only 35.9 % (23 of 64, Java) and 22.5 % (136 of 605, Python) raised coverage of the changed lines. Error handling stayed the least tested: 86 % and 81 % missed. [Jul 2026](https://arxiv.org/abs/2607.18057)
- Careful: no gain is not proof of a useless test. 42.2 % of the Java PRs were already at 100 %, and a test can check a value on a line that was already covered.

No, when they write a suite from a spec:
- TestSuiteBench, 165 apps, about 74 mutants each: frontier agents score under 60 % on mutants, and their suites are *smaller* than the reference suites. More tests went with a better score. [Oct 2026](https://arxiv.org/abs/2610.13065)
- Inference: both hold. Agents write many tests near the code they just wrote and still miss input combinations. So «fewer tests» alone is the wrong target; «fewer repeats, more missing cases» is the right one.

### are the tests any good?

- Eight repos of a payments company, all built with agents, 20,532 test cases, 4,524 mutants: 68 to 100 % of tests hold a strong assertion, yet up to 30 % of assertions only check that a value is present. Some files with 100 % line coverage killed no mutant at all. [Dec 2026](https://arxiv.org/abs/2612.22284)
- Agent tests against human ones in open source: strong assertions 85.4 % and 88.1 %; variety of boundary checks 0.62 and 0.32; flakiness risk 0.41 and 0.30. [Jul 2026](https://arxiv.org/abs/2607.12068)
- Fit: matches our «few cannot fail» finding. Our waste is repeats at a high level, not hollow tests (`3-cc-mods.md` §1, `4-other-suites.md` §2).

### the strongest answers

**1. Judge a test by the faults only it catches, not by coverage**
- 18 projects, 261,235 tests, 3,590 commits: cutting by statement coverage removed 62.9 % of tests on average and lost up to 20.5 % of killed mutants. Cutting by killed mutants lost none at that version and kept 11.9 points more tests. The authors prefer mutants for permanent removal. [FSE 2014](https://mir.cs.illinois.edu/gyori/pubs/fse14reduction.pdf)
- Meta: 277 of 571 generated tests would have been thrown away on line coverage alone, though they caught a planted fault. Engineers accepted 73 % of the tests. [Jan 2025](https://arxiv.org/abs/2501.12862)
- Disagreement: across 5 models and 4 benchmarks, over 6,000 faulty programs, mutation testing beat coverage only marginally, and the authors question its cost. The weak part was the expected value in the assertion. [Sep 2026](https://arxiv.org/abs/2609.09315)
- Fit: use it once on hot spots, not as a standing gate.

**2. Never delete on the machine's word**
- 1,478 real failed builds, 32 projects: reduced suites missed up to 52.2 % of failed builds, under the strictest reading, where each failing test is its own fault. Size, coverage and mutants were all poor predictors; past failures predicted better, still not well. [ISSTA 2018](https://mir.cs.illinois.edu/gyori/pubs/issta18.pdf)
- Under a looser reading, one project in that paper went from 50.5 % missed to 1.4 %. So the 52.2 % is an upper edge, not a typical loss.
- Suite reduction also almost always made «run only related tests» less effective. C programs, [Jul 2022](https://arxiv.org/abs/2207.12733). This matters to us, because our commit gate runs only related tests.

**3. Delete the obsolete first: it is what people really delete**
- 24,431 confirmed deleted tests in 7 Java projects. In six of them 91.4 % were obsolete (their code had gone), 7 % redundant, 1.6 % failing. 38 % of the obsolete ones were removed later than their code. [MSR 2025](https://hifromajay.github.io/papers/msr25.pdf)
- Of 518 «redundant» deletions, 103 (20 %) did lower coverage or the mutation score. A reduction tool found at most 54 % of what people had judged redundant.
- 92 % of the redundant deletions came from one project, so pruning is not a common habit.

**4. Show mutants on the change, in review**
- Google, almost 17 million mutants over 760,000 changes: only changed lines are mutated, and filters built on developer feedback raised useful mutants from 15 % to 89 %. [Feb 2021](https://arxiv.org/abs/2102.11378)
- **Warning:** Google's long-term data shows mutation testing makes people write *more* tests. It is a tool for quality, not for a smaller suite. [Mar 2021](https://arxiv.org/abs/2103.07189)
- Atlassian saw the same with agents: a plain «kill mutants» prompt gave surplus tests until the prompt was narrowed. Company blog, [Mar 2026](https://www.atlassian.com/blog/development/automating-mutation-coverage-with-ai)

**5. «Never failed» is a reason to run less often, not to delete** (the second half is inference)
- Google: of 5.5 million affected tests in a period, 63,000 ever failed; 1.23 % of runs found a breakage or a fix. [ICSE-SEIP 2017](https://research.google.com/pubs/archive/45861.pdf)
- For us it is weaker still: a test that went red in a lane before the commit leaves no trace in the gate log (inference).

### who deleted tests, and what happened

- **Forge** (built with agents, 389 test files, 62,030 test lines, Aug 2026): removed 102 obsolete tests and 2,755 lines, each entered in a ledger with the stronger test that replaces it. Feedback on one API edit went from 12.38 s to 2.20 s, mostly by running fewer tests. The suite soon stood at 408 files and 61,641 lines, so deletion did not shrink it for long. No escaped bug is reported. [own post](https://forge.smol.ai/pub/swyx/forge-blog/forge-cut-api-feedback-82-percent)
- **A team with AI-written Playwright tests**: 48 grew to 412 in 18 days; 382 were deleted after a two-day hand audit. CI fell from 19 m 42 s to 4 m 18 s, spend from $4,180 to $890 a month, and no billing or checkout bug escaped in 90 days. A 90-line syntax check then blocked three PRs in its first week. One author, unchecked, and the dates do not add up (an October incident, 90 days, a 30 Nov post). Treat it as an anecdote. [Nov 2026](https://hackernoon.com/we-deleted-382-playwright-tests-and-made-our-software-more-reliable)
- **HEY (37signals)**: in May 2024 it had 300-odd system tests and planned to cut «way down». The post states intent, not a result. [DHH](https://world.hey.com/dhh/system-tests-have-failed-d90af718)

## the recipe: find surplus tests in a 2,000-test suite on one Mac

Target: herdr (2,405 test calls, vitest, 44,595 source lines, `4-other-suites.md` §1). Every cost marked «est.» is inference.

**Step 0 · rank, no test run (almost free)**
- List test files by CPU or wall time from the next normal push run, saved with vitest's JSON reporter.
- Mark: tests whose code or feature is gone; tests that match source text or fixed wording; three or more rows on one pure function; a whole process or session per row; no assertion, or one inside an `if`.
- Our files already name the first batch: `chat-look.test.ts:44,82`, `open-path.test.ts:23`, the twin `kept.test.ts` files.

**Step 1 · take the 10 most expensive source files, not the suite**
- The payments study's full runs took 35 minutes for 1,146 mutants and 88 minutes for 2,314, so about 1.8 to 2.3 s each (my division). Its scoped runs took 2 to 8 minutes. [Dec 2026](https://arxiv.org/abs/2612.22284)
- Est.: 10 files give 1,000 to 2,000 mutants, so 30 to 80 minutes on a similar setup, and longer with bail off and few workers. The whole of herdr would take many hours: do not start there.

**Step 2 · one mutation run that names every killer**
- StrykerJS with `disableBail: true`; its docs name this use, to «hunt for tests that don't kill a single mutant». Add `ignoreStatic: true`, `incremental: true` and `concurrency: 4` (the default would take 13 of 14 cores). [config docs](https://stryker-mutator.io/docs/stryker-js/configuration/), read 2026-12-22
- The report format holds `coveredBy` and `killedBy` per mutant. [schema](https://github.com/stryker-mutator/mutation-testing-elements/blob/master/packages/report-schema/src/mutation-testing-report-schema.json), read 2026-12-22
- The vitest runner always measures coverage per test and does not support browser mode. [docs](https://stryker-mutator.io/docs/stryker-js/vitest-runner/); version 10.2.0 accepts vitest 2 and later (npm, 2026-12-18). A run on our repo is untested «?».
- Run it at night, in a throwaway checkout, at low priority, while no lane is working.
- An interrupted run keeps its partial results. [docs](https://stryker-mutator.io/docs/stryker-js/incremental/)

**Step 3 · sort the tests by script**
- **A, kills nothing:** dead, or guards something mutants do not model (order, time, layout, a contract).
- **B, everything it kills is also killed by one cheaper test:** the best candidates.
- **C, everything it kills is covered only by several others together:** merge into a table; do not delete one by one.
- **D, the only killer of some mutant:** keep, or move to a cheaper level.
- After each removal compute again. Two twins each look surplus until one is gone.

**Step 4 · replay real bugs (the step the 2018 study says you need)**
- Take 20 to 30 past fix commits on those files. Undo each fix in a throwaway checkout and run the suite *without* the candidates.
- If nothing goes red, the candidate that did go red stays. We have the material: 181 bug-fix commits since 1 Dec, 174 with tests (`2-environment.md`, part B).

**Step 5 · what a human checks (A and B only)**
- Three questions: does a user or agent notice this break? Which named test still catches it? Did this row come from a real incident?
- Keep anything about data loss, races, permissions or a real incident, whatever the script says.
- Show it as pairs («delete X, Y still catches it»), at most 20 a sitting.

**Step 6 · delete so it can be undone**
- One commit per batch of 20 or fewer, tests only, with a ledger line per test: removed, replaced by, seconds saved. This is Forge's method.
- For 30 days, tag any bug a deleted test would have caught. One hit: restore that test and stop that class of deletion.

**For the other suites**
- **`x/go`:** Gremlins has per-test selection and `--diff`, but it runs with `-failfast`, so `killed_by` usually names only the first failing test of each package. [docs at main, 733a2174e4, 2026-12-22](https://github.com/go-gremlins/gremlins/blob/main/docs/docs/usage/commands/unleash/index.md) It finds weak tests, not surplus ones. Start with step 0: about 210 tests start a process per table row (regex estimate, `4-other-suites.md` §2).
- **`x-mod-stash`:** it runs in the host's own runner, for which Stryker has no plugin I know of «?». Use steps 0, 4 and 5 with a few hand-made faults through `x verify red`, first on quiet-gate's 54 rows.

## vector 2 · proof without a new kept test

- **Throwaway tests, made to fail on the change.** Meta generated 22,126 tests, showed engineers 41 suspected catches, and 8 were real, 4 of them serious. A catching test cannot land with the change it fails on, so it is fixed against or discarded. [Jan 2026](https://arxiv.org/abs/2601.22832) Fit: a reviewer writes a probe, reports what it caught, and commits nothing. False alarms are the main cost.
- **Agents already use tests as probes.** Their test files hold more printed values than assertions (the 5 models analysed). [Feb 2026](https://arxiv.org/abs/2602.07900) Inference: much of that code belongs in a scratch file.
- **Property tests are the unused option:** none in the eight repos above. [Dec 2026](https://arxiv.org/abs/2612.22284) I found no measured drop in test count from them.

## vectors 3 and 4 · cost and timing, only what the papers add

- **Choosing tests by the change works at scale.** Meta runs under a third of the dependency-selected tests, halves the infrastructure cost, and still reports over 95 % of test failures and over 99.9 % of faulty changes. [Oct 2018](https://arxiv.org/abs/1810.05286) It learned from huge history; one Mac has too little (inference).
- **Telling the agent which tests are at risk beats telling it to do TDD.** Regressions fell from 6.08 % to 1.82 % with a map from code to tests, and rose to 9.94 % with TDD steps alone. Small: 100 tasks, one 30B open model. [Mar 2026](https://arxiv.org/abs/2603.17973)
- **Related tests while working, everything before release.** Forge does this, and any doubtful dependency widens the run. That is close to our commit and push split; it is one team's practice, not a comparison.

## vector 5 · what keeps it that way

### did anyone measure an instruction? yes, four ways

**1. «Write tests» against «do not»: the closest study to our question**
- 500 SWE-bench tasks per model, each model against its own normal prompt. [Feb 2026, v3](https://arxiv.org/abs/2602.07900)
- *Told not to:* Kimi K2 stopped writing test files on 68.0 % of tasks and DeepSeek v3.2 on 74.6 %. Input tokens fell 49.0 % and 32.9 %. Solved tasks fell by 13 and 9 of 500, not significant.
- *Told to:* GPT-5.2 began writing tests on 93.2 % of tasks, used 19.8 % more output tokens and solved exactly as many (359). Gemini 3 Pro solved 5 fewer, not significant.
- **Limits:** the authors say equal quality is *not* shown; the loss could be up to 6.4 points. No Claude model was in this comparison. It fixes single issues and says nothing about regressions months later.

**2. How the rule is worded**
- One policy in four styles, 86 tasks, 4 agent and model pairs. Conditional wording was followed least: 64.2 % against 78.0 % for a direct order on Claude Code with opus-5. Prohibitions did worse than direct orders in two pairs, sonnet-5 among them. [Nov 2026](https://arxiv.org/abs/2611.04367)
- **For us (inference):** «few, each weighed» gives nothing to do, and «do not add a test unless…» is the weakest form. Better, a direct order: «For each new test, name the existing test you extended or replaced, or the break no existing test catches.»

**3. Test rules are followed less than code rules**
- 2,053 real instructions checked against real agent commits: 54.4 % always followed, 37.3 % never. Test instructions average 49.2 % (median 37.5 %), implementation ones 63.6 %. Thin data: a median of 3 commits per rule. [Nov 2026](https://arxiv.org/abs/2611.13709)

**4. More instructions, more testing and cost**
- Repo instruction files did not generally raise success but led to more testing and exploring, and over 20 % more cost. [Feb 2026](https://arxiv.org/abs/2602.11988)
- Disagreement: 124 PRs in 10 repos ran 28.6 % faster with the file. [Jan 2026](https://arxiv.org/abs/2601.20404) A third study, 288 runs with Claude Code and Codex, found no measurable effect on correctness. [Jul 2026](https://arxiv.org/abs/2607.27250)

### rules pile up, checks hold

- 247,694 instructions in 1,867 repos: files more than triple (+226 %) over their life, and the older a rule, the less likely its deletion. Writing the *reason* beside each rule removed 99.3 % of the excess in a synthetic test. [Aug 2026](https://arxiv.org/abs/2608.11095) Inference: tests grow the same way, so each row needs its reason.
- One repo, 118 logged agent failures: a check stopped a repeated failure in every run, while a written rule changed nothing on an older model. Three runs each, exploratory. [Oct 2026](https://arxiv.org/abs/2610.32578)

### reviewers and budgets

- 278,790 review conversations, 300 projects: over 95 % of AI reviewer comments are about defects or improvements. Their adopted suggestions raise code size and complexity more than human ones. [Mar 2026](https://arxiv.org/abs/2603.15911)
- Inference: a reviewer agent will not find surplus by itself. It needs a step that asks for it, as ours has for missing tests only.
- **Budgets:** no paper found measures a test-count or test-ratio budget. A falling cap is opinion. Ours failed because raising it was allowed.

## the three changes, best effect for effort (inference from the above)

- **1. Turn the exit line round.** From «a row each» to «name the proof: an existing test that goes red, one extended, a type, a live run, or a new test with the break only it catches». The pressure starts there (8 of 8 sampled commits, `2-environment.md`, part B).
- **2. Give the reviewer a surplus step.** For each new test: break the code it guards. If an older test also goes red, the new one is a finding, unless it is cheaper, and then the older one goes. Evidence backs the parts, not the whole.
- **3. One prune of the hot spots with the recipe**, before any standing mutation gate.

## the trial: the same ticket with and without the pressure

**Question:** does removing the pressure cut tests and CPU without letting more faults through?

- **Tickets:** 6 landed ones: 2 features, 2 bug fixes, 1 parser, 1 mod with a session. Each starts from the commit before it landed, in a clone with no remote and no later history, so the answer cannot be looked up.
- **Arm A, today:** exit lines ask for a row each, the reviewer hunts missing tests.
- **Arm B, no pressure:** same wants, same model, same code. Exit lines use the wording of change 1; the reviewer has the surplus step.
- **Runs:** 2 per ticket and arm, so 24, in shuffled order and at most 2 at a time so CPU numbers stay clean. Change nothing else.
- **Pilot first:** 2 tickets, one run per arm. Stop if arm B still adds as many tests, because then the wording failed and not the idea.
- **Hidden checks, written before any run and never shown:** 5 to 8 behaviour checks per ticket, plus 10 planted faults in the area it touches.

**Measure**
- Cost: tests added, changed and removed; test lines per code line; CPU seconds the new tests add to one run; tokens; review rounds.
- Quality: hidden checks passed; planted faults caught by the final suite; new failures in the old suite.
- Blind: someone who does not know the arm marks each new test useful, doubtful or dead.

**Decide before starting**
- Adopt B if it adds at least 40 % fewer tests or CPU seconds, passes no fewer hidden checks in total, and catches at most 1 planted fault in 20 fewer.
- If B is cheaper but misses faults, look at which: put the pressure back for that class only (say parsers).
- **Honest limit:** 24 runs show a big change in test count. They cannot prove equal quality; 500 tasks per model still left a gap of about 6 points open. So follow both arms' escaped bugs for 30 days after adopting.
- Optional third arm later: exit lines changed, reviewer unchanged. It shows which half did the work.

## not found

- Any trial of an instruction, reviewer step or budget that cuts surplus tests in a kept codebase; any test-count budget with a before and after.
- A long-term study of bugs that escaped after AI-written tests were deleted. Only the two posts above.
- A measured share of *redundant* agent-written tests judged by mutants. The coverage-gain figures are the nearest.
- Any CPU study of several agents testing on one personal machine. The other lanes may have it.
- Hasura's «95 % of e2e tests deleted» at its source: the author's page I opened did not give the figure, so it is left out.
- Microsoft's «The Art of Testing Less»: the PDF link returned a web page, so its numbers are left out.
- Whether Stryker runs cleanly on herdr, and its true time there. Nothing was run.

<!-- end -->
