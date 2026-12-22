---
topics: testing, ai-agents, test-suites, git-hooks, ci
wish: PK-507
---

# Source lane: proof without a test, cheap tests, when tests run (read 2026-12-22)

Every source below was opened. Repo files are read at the sha in the link. `inference:` is mine, «?» is unverified. "Vendor" marks a claim by whoever sells or built the thing.

## the answer in short

- **Whole suites leave the Mac's push.** Frame is a public repo, and CI on every push to main already runs vitest, sline and `x/go`, free on Linux, median 253 s. The push gate repeats most of that on the Mac.
- **Tests at commit are not today's problem.** Related tests cost 33 minutes in total over 8 days. Keep them at 5 lanes, with a hard limit; drop them at 20.
- **The real test moment is the end of a finished piece**, once, one lane at a time. Teams with many agents do this, or let CI do it.
- **Proof and permanent test are two different things.** One agent-run repo wrote that down on 6 Dec 2026, default «Tests kept: none».
- **A deletion campaign works and mostly holds.** OpenClaw cut one test area by 42 %. Three months on it is still 43 % below its start, and slowly growing again.

## vector 4 · when tests should run

### what teams with many agents do

- **Stripe: lint locally, tests in CI, two rounds at most.**
  - Selected lints run on each git push, «less than five seconds». CI then picks tests from over three million.
  - «Often one, at most two, CI runs». ([Stripe, 9 Feb 2026](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents))
  - Part 2: «It's infeasible to run all tests locally»; linters loop locally before the push. ([Stripe part 2, 19 Feb 2026](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2))
  - Fit: the order fits. Their agents sit on separate cloud machines, ours do not.
- **OpenClaw: moved whole suites off the developer's machine.**
  - The change of 13 Oct 2026 says PR preparation «still defaults to full local build/check/test gates», and moves broad proof to PR CI. ([PR 170628](https://github.com/openclaw/openclaw/pull/170628))
  - Rule now: «PR CI owns broad proof». After a red, replay only the failed tests locally, then «push once. Do not run the full local suite». ([suites.md, 22 Dec 2026](https://github.com/openclaw/openclaw/blob/770ca8f0e/contributing/help/testing/suites.md))
  - Fit: strong. Many agents, TypeScript, vitest.
- **pi (pi-mono): the pre-commit hook runs no tests.**
  - It runs format, lint and types; «Does not run tests», a few seconds warm. Agents may not run `npm test` unless asked. ([AGENTS.md, 22 Dec 2026](https://github.com/badlogic/pi-mono/blob/d9f5a45b3/AGENTS.md), [hook](https://github.com/badlogic/pi-mono/blob/d9f5a45b3/.husky/pre-commit))
- **Orchestrator (formerly ComposioHQ/agent-orchestrator): narrowest check first, the full one per touched area before the PR.**
  - CI starts only the lanes the changed paths need. Draft PRs run none. ([AGENTS.md, 22 Dec 2026](https://github.com/OrchestratorInc/agent-orchestrator/blob/d0ef85efa/AGENTS.md))
- **Gas Town: one merge role tests a batch, then splits it on red.**
  - A..D are stacked, only the tip is tested; green merges all four, red bisects. ([architecture.md, repo at 18 Dec 2026](https://github.com/gastownhall/gastown/blob/c781c1204/docs/design/architecture.md))
  - The same page lists batching as «Blocked by Phase 1», so it is a design, not proven practice.
- **Anthropic: test selection in CI, never everything on every change.**
  - CI jobs grew 25x in six months, the number of tests 10x. Running every test on every change «doesn't scale». ([Anthropic, 14 Sep 2026](https://claude.com/blog/agentic-coding-is-straining-ci-heres-how-we-scaled-test-impact-analysis-at-anthropic))
  - What broke: the selector read stale results, so it ran tests that were already flaky or failing everywhere.
- **Vitest's own advice to agents.** After a change `vitest run --since-last-run`; before finishing, `vitest run` once. ([affected tests, vitest 5.1 docs](https://vitest.dev/guide/recipes/affected-tests))

### is a test in the pre-commit hook worth it?

- **Against: a slow or unrelated red teaches agents to go around it.** A GitLab repo's `go test -short ./...` hook failed on a clean checkout, four packages hitting the 10 minute timeout. The only ways past were `--no-verify`, which its rules forbid, or a skip. ([GitLab issue 709, 19 Aug 2026](https://gitlab.com/gitlab-org/ops/artifact-registry/-/issues/709))
- **For: ours is already small.** From `~/.local/state/x/test-commit.log`, 14 to 22 Dec, 1,199 commits:
  - related tests ran in 455 commits, median 2 s, slowest tenth 11 s, 33 minutes in all
  - 630 commits ran no tests at all
- I found no measured study of tests at commit against tests at push. The verdict below is `inference:`.
- **Verdict:** a commit is a save point, so its check should cost seconds and never wait for a turn. Related tests may stay while they do.

### how one machine is shared

- **A queue helps, measured.** 16 agents on a 16 GB MacBook Air, ten sets each way:
  - without the queue 30 of 160 checks failed, with it none
  - a whole set took a median 0.46 of the time
  - Vendor's own test. It states its limits: no comparison with a plain job limit, and it watches memory, not CPU. ([Robosled, runs of 14 Dec 2026](https://github.com/robosled/robosled/blob/main/docs/measured.md)). The repo has 3 stars.
- **Block built the same for builds.** Several at once stretched a build from under 3 minutes to 15; one at a time fixed it. ([Block, 14 Jan 2026](https://engineering.block.xyz/blog/the-missing-piece-for-local-ai-development))
  - What broke first: agents timed out while waiting, then ran the command without the queue. A waiting line must outlast the agent's tool timeout.
- **15 agents on a 10-core Mac mini: load 56.** Every failure was a timeout, none an assertion. The author now runs 6 to 8 heavy workers at a time. ([Holloran, 14 Dec 2026](https://dev.to/grimicorn/fifteen-agents-one-machine-4icn))
- **Our queue already does this** (`/Users/dima/frame/script/gate-queue.sh`). 14 to 22 Dec: the gate turn ran 621 minutes over 664 runs, median 30 s, slowest tenth 105 s; the wait's slowest tenth was 8 s. The turn is not the bottleneck at today's lane count.
- **Low-power cores are a real lever.**
  - `taskpolicy -b` keeps a process on the efficiency cores. ([Eclectic Light, 17 Dec 2024](https://eclecticlight.co/2024/12/17/tune-for-performance-core-types/))
  - Background threads normally stay off the performance cores even when those are idle. ([Eclectic Light, 8 Feb 2026](https://eclecticlight.co/2026/02/08/last-week-on-my-mac-why-e-cores-make-apple-silicon-fast/))
  - This Mac has 10 performance and 4 efficiency cores (`sysctl`, 22 Dec 2026).
  - `inference:` right for nightly work, wrong for a check someone waits on, and tests that measure time may go red there.

### what remote running takes off the Mac

- **GitHub Actions is free for us.** Standard runners are free for public repos ([GitHub billing, read 22 Dec 2026](https://docs.github.com/en/billing/concepts/product-billing/github-actions)); frame is public (`gh repo view`, 22 Dec 2026).
  - The free plan runs 20 jobs at once, 5 of them macOS. ([limits, read 22 Dec 2026](https://docs.github.com/en/actions/reference/limits))
  - For a private repo: Linux 2-core $0.006 a minute, macOS $0.062. ([prices, read 22 Dec 2026](https://docs.github.com/en/billing/reference/actions-runner-pricing))
- **Vercel keeps agents local and sends heavy tests out.**
  - Its CTO: «No single computer is fast enough to keep up with dozens of agents». ([The New Stack, 26 Nov 2026](https://thenewstack.io/ai-agents-remote-sandboxes)). A vendor of sandboxes says so.
  - Next.js agents send heavy runs to 32-CPU machines with uncommitted edits, and keep fast unit tests local. ([AGENTS.md, 22 Dec 2026](https://github.com/vercel/next.js/blob/dd6d3c6b0/AGENTS.md))
- **GitHub's merge queue is not open to us as it stands.** For public repos it needs an organisation as owner. ([docs, read 22 Dec 2026](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)). `inference:` frame belongs to a user account.

### what our push costs now

`bun script/turbo-report.ts`, 298 pushes, 14 to 22 Dec 2026, seconds summed per task (tasks may overlap):

- everything: about 15,440 s, some 29 minutes a day
- `test-rest`: 5,062 s, a third of it, replayed in only 8 of 298 pushes
- `x/go`: 4,300 s, replayed in 235 · clio: 2,403 s · herdr: 1,473 s · gate tools: 1,378 s · mods vitest: 793 s
- **Why `test-rest` never replays:** it has no `inputs` list, so any changed file, a pocket note included, reruns it (`/Users/dima/frame/turbo.json:92`, its own description says so).
- CI on main, last 40 runs: 21 green at median 253 s, **18 cancelled**, because `cancel-in-progress` is on (`/Users/dima/frame/.github/workflows/ci.yml:13`). `inference:` at 20 lanes main would seldom get a finished run.
- CI does not run the mods' own plugin test runner; no step in `ci.yml` calls it.

### the recommendation, one Mac

The rule: **the closer to the keystroke, the smaller the check; a whole suite runs once per piece, not once per git command.** Limits are `inference:` from the numbers above. Past its limit a check stops and is handed to the next moment, never retried.

**On each edit** (the agent's own loop)
- Runs: the one test file in hand. vitest `--since-last-run` or `related`; Go `-run <name>`; mods `--only <file>`.
- 5 lanes: 10 s, no turn. 20 lanes: 10 s, at most 2 workers per run.

**On commit**
- 5 lanes: format, typecheck, related tests. 10 s for the tests, then they stop and count as owed to the piece. No machine-wide turn.
- 20 lanes: format and typecheck only, 5 s.
- Switch by measurement, not by counting lanes: when the slowest tenth of commit tests passes 10 s for a day, tests leave the commit.

**At the end of a piece** (before review or landing) — the one real local gate
- Runs once: vitest `--changed <where the branch began>`, the whole suite of each touched mod, `x/go` only if its inputs changed.
- Takes the machine's one gate turn, at normal priority.
- 5 lanes: 3 minutes of running. 20 lanes: the same 3, plus up to 10 minutes of waiting; the wait must outlast the agent's tool timeout.
- `inference:` 20 lanes finishing one piece an hour at about 60 s each fill the turn a third of the time. If the wait passes 10 minutes, test several finished pieces together and split only on red, as Gas Town designs it.

**On push**
- Runs: no suite. Only checks that must precede publishing (encrypted files, commit rules), and a look that the piece's green exists.
- 5 and 20 lanes: 5 s.
- Replaces: the turborepo suites and the clean-clone twin. The twin imitates the Linux runner, and CI is that runner.

**In CI**
- Runs: everything Linux can run, on main and on each lane's branch when its piece ends. Limit 10 minutes (as now), 4 to 5 expected.
- On main, set `cancel-in-progress: false`. GitHub then lets the running job finish and keeps only the newest waiting one, which batches pushes for free. ([docs, read 22 Dec 2026](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency))
- 20 lanes: same. At two test jobs per run, about ten branches fit at once.
- A red goes back to the lane that landed it, which replays only the failed tests. Two rounds, then a person looks.

**Nightly**
- Runs: the Mac-only suites whole, then one folder of mutation testing (below).
- `taskpolicy -b`, 60 minutes, skipped while the owner is at the machine. Same at 5 and 20.

**What it costs us:** a break reaches main and shows up about 5 minutes later, then stays until its lane fixes it. With direct pushes to main, that is the price of a light push. A lane that needs certainty waits for its branch's CI.

## vector 2 · proof without a new test

- **Split «proof» from «test kept».** Orchestrator's policy, in force since 6 Dec 2026 ([PR 9915](https://github.com/OrchestratorInc/agent-orchestrator/pull/9915), [text](https://github.com/OrchestratorInc/agent-orchestrator/blob/d0ef85efa/AGENTS.md)):
  - Every fix needs proof in the PR: a repro command, a temporary test, output, or a before/after shot. It «does **not** automatically belong in CI forever».
  - A test is kept only if **both** hold: nothing else would catch the break, **and** the break would warrant a hotfix or hits a high-consequence area (security, data loss, races, core state machines, a main user journey).
  - Never kept: styling and wording, what types already guarantee, tests that count mock calls, «redundant table rows that exercise the same branch».
  - Why they did it: tests took 86 to 91 % of CI minutes, and 269 new test files came in 200 commits.
  - Fit: closest match to our case. It would replace «few, each weighed» and our spec lines that name a test as the proof.
- **Throwaway tests are allowed.** Next.js: agents may write unit tests to check their work, «but don't commit them» unless necessary. ([AGENTS.md, 22 Dec 2026](https://github.com/vercel/next.js/blob/dd6d3c6b0/AGENTS.md))
- **A new function alone needs no test.** OpenClaw: «Name a credible failure existing coverage misses. Extend an existing test first. Skip runtime assertions that only repeat a type guarantee.» ([test-audit skill, 22 Dec 2026](https://github.com/openclaw/openclaw/blob/770ca8f0e/.agents/skills/test-audit/SKILL.md))
- **A live run counts for more than unit tests.** Beads asks for evidence that a change works end to end, not only that unit tests pass. ([AGENTS.md, 22 Dec 2026](https://github.com/steveyegge/beads/blob/d021f43ba/AGENTS.md))
- **Don't test text against itself.** OpenHands bans tests that mirror source, fixtures, translations or class names. ([AGENTS.md, 22 Dec 2026](https://github.com/OpenHands/OpenHands/blob/7fd3fca57/AGENTS.md)). We have such rows in `script/` and herdr (`4-other-suites.md`).

## vector 3 · cheap tests

- **Budgets others set**
  - Bun: about 1 s a test, 10 s a file; add to the existing file, not a new one. ([AGENTS.md, 22 Dec 2026](https://github.com/oven-sh/bun/blob/a4f705de7/AGENTS.md))
  - OpenClaw: under 5 s a file; above 30 s explain why no cheaper layer proves it; the PR states the time. Never start one gateway per test. ([writing-tests.md, 22 Dec 2026](https://github.com/openclaw/openclaw/blob/770ca8f0e/contributing/help/testing/writing-tests.md))
  - Both are written rules. I saw no check behind either. `inference:` a per-file limit bites sooner than our per-suite one, which stayed green while x-mod-stash climbed from 114 to 195 CPU-seconds in December (`1-history.md`).
- **Run only what changed since this test last ran** (new to us, already installed: 5.1.2)
  - `--since-last-run` compares files with the test's own last run, so it still works right after a commit, where `--changed` is empty. ([docs](https://vitest.dev/guide/recipes/affected-tests), in [vitest 5.1.0, 2 Nov 2026](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0))
  - `experimental.recordDependencies` remembers what each test loaded, so `--changed` and `related` skip building the import graph. ([docs](https://vitest.dev/config/experimental))
  - Limits, from the docs: files read with `fs` are not recorded, and old file dates fool it.
  - `inference:` use it only in a lane's own worktree. Our commit gate tests a fresh copy, where every file looks new; in a shared checkout one lane's run moves another's baseline.
- **Let safe files share a process, by opt-in**
  - Linear's largest single gain: slowest shard from 300–379 s to about 195 s, total runner time 32.8 to 22 minutes. ([Linear, 21 Sep 2026](https://linear.app/now/ci-bottleneck-reworked))
  - They call it the change with the highest correctness risk. Each file opts in; files with fake timers stay isolated.
  - pi does the reverse: shared by default, isolated where a file mocks modules. ([AGENTS.md](https://github.com/badlogic/pi-mono/blob/d9f5a45b3/AGENTS.md))
  - Here: turning isolation off for everything was dropped (5 to 15 % ceiling). Low priority.
- **Replay a green result**
  - Turborepo shares its local cache between git worktrees by itself, so one lane's green serves another with the same inputs. ([docs, read 22 Dec 2026](https://turborepo.com/docs/crafting-your-repository/caching))
  - `inference:` the cheap win is an `inputs` list for `test-rest`, leaving out the pocket and prose no test reads. `turbo:proof` already checks that no test loses its input.
  - Go replays per package only, and only when the binary, flags, and the files and variables read are unchanged. ([go test, read 22 Dec 2026](https://pkg.go.dev/cmd/go#hdr-Test_packages)). `x/go` is one large package, so one edit reruns it all; its replay comes from turborepo.
- **Find tests that prove nothing, by machine**
  - Stryker's `disableBail` lists every test that catches each planted fault, made «to hunt for tests that don't kill a single mutant». On its own package: 2 m 45 s against 2 m 33 s. ([config, read 22 Dec 2026](https://stryker-mutator.io/docs/stryker-js/configuration/))
  - Incremental mode reuses old results; the docs' example reruns 234 of 3,965. It supports vitest fully. ([docs, 22 Dec 2026](https://github.com/stryker-mutator/stryker-js/blob/master/docs/incremental.md))
  - Fit: nightly, one folder of pure logic. It cannot judge tests that start a whole program, or our plugin runner. Whether 10.2.0 works with vitest 5.1.2: «?».

## vector 5 · what keeps it that way

- **Report the test growth of each change.** Orchestrator prints test files, lines and cases added, with a notice at any new test file, 8 cases or 150 lines. It never blocks, and takes under 1 s. ([PR 9915, 6 Dec 2026](https://github.com/OrchestratorInc/agent-orchestrator/pull/9915))
- **Did that rule work? My measurement, from file sizes in their git trees** (not a trial: no control group, and other changes landed too)
  - Two weeks before (22 Nov to 6 Dec): 58 new test files a day, 1.09 KB of test per KB of other code
  - Sixteen days after (6 to 22 Dec): 29 a day, 0.94 KB per KB
  - Code growth also slowed by a third. So per amount of code: about 14 % less test text and 25 % fewer test files. A modest effect.
- **A deletion campaign, step by step.** OpenClaw: list every test, mark it keep, fix, merge or delete; a delete names the proof that remains; a separate reviewer looks for lost cover; each restored check must catch one planted fault. ([CAMPAIGN.md, 22 Dec 2026](https://github.com/openclaw/openclaw/blob/770ca8f0e/.agents/skills/test-audit/CAMPAIGN.md))
  - Telegram tests: 111,122 to 64,651 lines, −41.8 %. ([PR 155040, 23 Sep 2026](https://github.com/openclaw/openclaw/pull/155040))
  - What broke: the independent review found 9 gaps in cover. Good side effect: failing old tests turned out to be real delivery bugs. ([PR 156316, 23 Sep 2026](https://github.com/openclaw/openclaw/pull/156316))
- **Did it hold? My measurement, same method, that folder's test text**
  - 20 Sep 3,765 KB · 24 Sep 2,297 · 24 Oct 1,843 · 24 Nov 1,967 · 22 Dec 2,133
  - Since the low point tests grew 16 % and the code 6 %. `inference:` rules slow the return, they do not stop it; plan a small sweep every quarter.
- **Tell the test-writing instructions, not only the config.** Linear changed its agent skills together with the sharing rule, because agents write most of its tests. ([Linear, 21 Sep 2026](https://linear.app/now/ci-bottleneck-reworked)). No effect was reported.

## the three changes I would make first

1. **Suites off the push, CI finishes on main.** Small config change; removes about 29 task-minutes a day now. `inference:` some 2 hours a day at 20 lanes. Until then, give `test-rest` its `inputs`.
2. **«Tests kept: none» as the default**, with the two-question bar, in the spec lines and in the reviewer's list, so a surplus test is a finding like a missing one.
3. **One deletion campaign on one folder**, OpenClaw's steps. `x/go`'s process-per-row tables or `script/`'s gate-tool tests are the best start.

**A small trial for number 2:** ten finished tickets, each redone twice by the same model, once with today's rules and once with the new bar. Compare test lines, CPU-seconds, and how many of the same ten planted faults per ticket each set catches. Keep the bar if faults caught do not fall.

## not found

- A measured comparison of tests at commit, at push and at the end of a piece, with agents or with people. The advice is practice, not data.
- A team running 20 agents on one personal machine that published its test timings. Robosled is a staged test; Holloran is one person's account.
- A controlled trial of an instruction that cuts useless tests, among the repos and blogs read here. The papers lane may have one.
- A tool like knip for useless tests. Stryker's `disableBail` came closest. For Go I did not look for an equivalent.
- Whether the mods' plugin runner can run on a free GitHub macOS machine «?». If it can, the Mac-only part shrinks again.
- Merge and test rules of OpenAI's Codex: its repo root holds no `AGENTS.md` today; deeper folders were not searched.
- The other repo, bytes: its visibility and CI cost were not checked, so the free-CI point covers frame only.
- Two pages refused the normal fetch and were read through the unblocker: Block and The New Stack.

<!-- end -->
