# Bottom line

**Do not run the whole suite on every commit on this Mac.** At 2–5 lanes, your current related-test hook is tolerable; at 20 lanes it turns the commit operation into a shared CPU scheduler and recreates the queue you already saw. Keep a very small, deterministic **commit check**; run affected tests at a piece/push boundary; make CI the authoritative gate; run the full, expensive and adversarial layers at merge readiness and nightly.

That is a recommendation, not a universal law: I found no controlled study that identifies an optimal hook threshold for a 14-core Mac or 20 coding-agent lanes. Git documents that hooks can abort a commit/push and can be bypassed with `--no-verify`, so they cannot be the only authority ([Git hooks](https://git-scm.com/docs/githooks)).

Your own data already points in this direction: a 6-second median and 23-second p90 is good interactive feedback for one person, but it is not a good *multiplexed* feedback mechanism when 20 agents can invoke it together.

## 1. Which tests deserve to exist?

### 1. Mutation-guided admission is the strongest practical filter

**Who does it:** Meta's ACH system generates targeted mutants, asks an LLM to create tests that kill currently undetected faults, and gives engineers explicit assurances: builds, passes consistently, kills a fault no existing test kills, and follows local style. In 10,795 Kotlin classes across seven Meta platforms it generated 9,095 mutants and 571 privacy-hardening tests. Engineers accepted **73%** of the tests; **36%** were judged privacy-relevant. The equivalent-mutant classifier had precision **0.79**, recall **0.47**, improving to **0.95/0.96** with simple preprocessing ([Meta's mutation-guided test generation](https://arxiv.org/pdf/2501.12862)).

A particularly important result: **49%** of ACH tests that uniquely killed an additional mutant did **not** add line coverage. Therefore, “adds coverage” is too weak as an admission rule, and “adds no lines” is not a deletion reason.

**Fit:** Very good for your reviewer agent. For every proposed test, ask: “What behavior or mutant does this uniquely catch?” Retain tests that kill a unique relevant mutant, establish a boundary invariant, or cover a spec line that has no equivalent proof. Reject tests whose only distinction is another input to the same already-covered path.

**Replace here:** Replace “the coder answers every spec line with a new test” with “the coder answers every spec line with a proof candidate; the reviewer chooses the cheapest durable proof.”

**What breaks:** Mutation testing is expensive and imperfect. Equivalent mutants, weak mutation operators and faults outside the mutation set can make a test look useful or redundant when it is not. Run targeted mutation on changed code in CI or on a schedule, not in the commit hook.

### 2. Deletion is justified, but only as an evidence-producing operation

The 2025 MSR study **Understanding Test Deletion in Java Applications** built a dataset of **24,431 manually confirmed deleted tests** from **449,592 commits** in seven projects. Of deleted tests, **91.4%** were obsolete because the production code had gone, **7%** were redundant passing tests and **1.6%** were failing tests. Most deletion commits removed only one or two tests. A test-suite-reduction technique found up to **54%** of redundant tests, but deleting **20%** of the redundant tests reduced coverage or mutation score ([MSR 2025](https://dl.acm.org/doi/10.1109/MSR66628.2025.00071)).

**Fit:** Good, but not as blind automation. Have the reviewer propose deletion candidates, then require:

1. no unique killed mutant or unique boundary/spec behavior;
2. no unique historical failure, bug reference or regression corpus input;
3. replacement evidence exists if the test was the only proof of an invariant;
4. the reduced suite passes and a periodic full/mutation run remains green.

Delete one small batch, record the before/after test count, duration, mutation score and failures, and keep a short revert path. The study is Java, not your languages, but the deletion risks are directly relevant.

**Replace here:** Replace “never delete tests” with a reviewer-owned **test retirement queue**. This is one of the few changes in your “never tried” list that has a defensible safety procedure.

### 3. Test count, green status and line coverage are not usefulness metrics

`TESTGENEVAL` evaluated **68,647 tests**, 1,210 code/test pairs and 11 Python repositories. For GPT-4o, all-pass@1 was only **7.5%**, any-pass@1 **64.0%**, average coverage **35.2%** and mutation score **18.8%** ([TESTGENEVAL, ICLR 2025](https://proceedings.iclr.cc/paper_files/paper/2025/file/26ded5c8ee8ec1bc4caced4e1c9b1584-Paper-Conference.pdf)). The language differs, but the conclusion is portable: a large green-looking generated suite is not evidence of fault detection.

A practitioner report says agentic tools frequently create new test functions and duplicate assertions rather than extending an existing test, making later changes produce multiple failures ([Thoughtworks/Fowler on agentic coding](https://martinfowler.com/articles/exploring-gen-ai/13-role-of-developer-skills.html)). This is qualitative evidence, not a controlled measurement.

**Fit:** Directly matches your 73% useful / 24% doubtful / 3% dead sample. Do not optimize the 1.2 test-lines-per-code-line ratio. Track instead:

- unique behaviors or mutants caught per test;
- assertion strength: does it fail for the wrong behavior, not merely prove presence?
- test duration and setup cost;
- historical failure yield;
- duplicate/failure fan-out when production code changes.

### 4. Use a small behavioral harness for the agents themselves

Google's 2026 “harness engineering” guidance recommends small, deterministic behavioral assertions for agent actions—for example, whether the agent ran the validator before claiming completion—rather than evaluating only the final patch. Its example local behavioral suite runs in **under 5 seconds**. It recommends starting with one observed failure mode, using strict assertions for simple tasks and outcome-based evaluation for complex ones, and aggregating repeated evaluations rather than blocking on one noisy LLM run ([Google Developers Blog, 2026](https://developers.googleblog.com/en/the-anatomy-of-harness-engineering-how-to-evaluate-iterate-and-guard-ai-coding-agents/)).

**Fit:** Excellent. A handful of tests such as “agent included the command, exit status and changed-file scope in its proof report” may be more valuable than many tests of the agent's internal implementation. Keep this suite separate from product tests and under the commit-time budget.

## 2. How to prove something without adding a permanent test

### 1. Use static proof where the property is static

For TypeScript, `satisfies` checks that an expression conforms to a type while preserving its specific inferred type; the official example catches misspelled keys and malformed tuples without adding a runtime test ([TypeScript 4.9 documentation](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html)).

Use this for configuration objects, discriminated unions, adapters and compile-time API contracts. It does **not** prove JSON received from a network, runtime effects, database behavior or semantic invariants; ordinary `as` assertions are not runtime validation.

**Fit:** Very good for TypeScript agents. Let `tsc --noEmit` be the proof for static claims and reserve tests for runtime claims. For Go, compiler checks plus `go vet` serve the same role; for Swift, compiler/type-checker diagnostics and exhaustive enums do likewise. These are engineering recommendations, not measured defect-reduction results.

### 2. Prefer one parameterized/property proof to many examples

Apple's Swift Testing documentation supports parameterized tests and shows a meaningful reduction in test *functions*: five food cases can be one parameterized test, while `zip()` turns what would otherwise be a **5 × 100 = 500-case Cartesian product** into five paired invocations. It also supports selective reruns when arguments are deterministically encodable ([Apple Swift Testing parameterized tests](https://developer.apple.com/documentation/testing/parameterizedtesting)).

For TypeScript, use table-driven tests or a property test where the invariant is genuinely general. For Go, fuzz targets are expected to be fast and deterministic; when Go finds a failing input, it minimizes it and writes it to the fuzz corpus so that ordinary `go test` replays it as a regression ([Go fuzzing](https://go.dev/doc/security/fuzz/)).

**Fit:** Strong. One table/property is a way to answer many spec lines without adding 20 near-identical test functions. But do not turn a 20-row table into an unbounded Cartesian product: bound the cases and report which input failed.

### 3. Treat live runs as evidence, not automatically as a durable test

ByteDance's TestGPT-Server analyzes API interfaces and code, generates requests with guided stochastic fuzzing, mines response assertions and was deployed across **14,366 microservice APIs**. It reported a **40.52% improvement** over existing test requests and found **50 crash bugs plus two functional bugs** ([ByteDance TestGPT-Server, FSE 2025](https://dl.acm.org/doi/full/10.1145/3696630.3728545)).

That supports a useful distinction:

- a live run, browser session, API probe, log or screenshot can be excellent *discovery evidence*;
- a durable test is justified when the behavior is important, likely to regress, cheap enough and has a crisp failure signal;
- a discovered failure should normally become a minimized regression artifact, not remain only in a chat transcript.

For UI, a screenshot is proof of one observed rendering, not a general behavioral proof. I found no strong 2025–26 controlled study measuring screenshot acceptance for your languages; accept screenshots only with the input/state/environment and an explicit reason that pixel comparison is the right oracle.

### 4. Give the reviewer an evidence packet

For a proof that is not a committed test, require the agent to report:

- spec line and claim;
- proof kind: typecheck, compiler/vet, property/fuzz run, live API run, screenshot, log or manual observation;
- exact command, revision, inputs and environment;
- exit status and relevant output;
- why this proof is cheaper and sufficient;
- what it does **not** prove;
- whether a minimized failure artifact should be committed.

This is more reliable than accepting “tests pass” in an agent message. An exploratory property/fuzz run with no failure can remain uncommitted; a minimized failure that fixes a real bug should normally become a permanent regression corpus item or test.

## 3. How cheap should a test be, and how do you make it cheap?

### 1. Select affected tests before adding more parallelism

Vitest's current affected-test support distinguishes `--changed`, which compares with a Git reference, from `--since-last-run`, which uses recorded import/dependency information. It reruns failed tests until they pass and falls back to a full run when there is no record; Vitest explicitly positions `--changed origin/main` for branch/PR checks and `--since-last-run` for local edits ([Vitest affected tests](https://vitest.dev/guide/recipes/affected-tests.md)).

Nx makes the same principle explicit: task inputs and outputs—not merely task ordering—determine what is affected, and unchanged dependencies can be restored from cache ([Nx affected tasks](https://nx.dev/docs/features/ci-features/affected)).

**Fit:** Excellent for your TypeScript/Go monorepo-style workflow. Keep a full-suite escape hatch for dependency-graph changes, runner changes, generated files, host/plugin changes and a periodic audit. The principal failure mode is a false negative caused by an undeclared dynamic dependency; your full run must detect that drift.

**Replace here:** Not your existing “only related tests at commit” idea—the new part is to make the selection a shared, explainable graph used by local, PR and CI runs, with periodic full validation. Continue using the related selection, but move its authoritative execution out of every commit.

### 2. Preserve successful result reuse and make cache keys honest

Go's package-list mode caches successful test results and treats a cache hit as taking no execution time. The cache depends on the test binary, relevant files/environment and cacheable flags; `-count=1` deliberately disables it, and local-directory mode does not cache ([Go command documentation](https://pkg.go.dev/cmd/go)).

A 2026 production study of a custom test-result cache reported a **93.4% cache-hit ratio** and **91.1% CPU reduction** in a 557-commit baseline; production data covering more than **14 million** unit-test executions reported **71.7% CPU reduction** for computationally intensive workloads ([Aalto study, 2026](https://aaltodoc.aalto.fi/items/235959d8-6254-4371-8285-ab73e6d7016f/full)). This is not a drop-in Vitest/Turborepo result, but it is strong evidence that trustworthy result reuse is more valuable than launching more workers.

**Fit:** Keep your Turborepo cache at push, and extend the same discipline to local package/test results where correctness permits. Never cache across unkeyed environment variables, host-plugin versions, external services or time-dependent tests. Do not use `-count=1` or equivalent by default.

### 3. Cap resource consumption rather than letting every lane see all 14 cores

Vitest's `test.concurrent` `maxConcurrency` default is **5**; its worker pools otherwise default to available CPUs, and its documentation says `singleThread`/`singleFork` can be up to **3× faster** where isolation is safe ([Vitest configuration](https://v3.vitest.dev/config/)). The “3×” is a tool-documentation claim, not a result I would assume for your suite.

For your Mac, start with a central local budget of roughly **10–12 CPU tokens**, leaving 2–4 cores for the owner, agents, editor and the OS. Start with no more than **2–4 heavyweight test jobs**; give a host/plugin session, browser, VM or large compiler an explicit scarce-resource token. Twenty lanes may exist, but most should be waiting on a test broker or consuming cache hits—not each launching a full runner.

Those token numbers are a proposed starting experiment, not a published optimum. Measure p50/p95 queue time, wall time, CPU, memory, fan noise/temperature and owner-visible latency, then tune.

### 4. Do not expect remote fan-out to scale linearly

Nx documents an example in which distributed testing reduced a CI run from **23 minutes to 6 minutes**—over **70%**—with eight Linux-medium agents ([Nx Angular testing example](https://nx.dev/blog/modern-angular-testing-with-nx)). That is useful evidence for remote distribution, not evidence that 20 local processes are appropriate. The experiment used remote Linux agents and Nx Cloud, not your single Mac.

Use fine-grained, duration-aware tasks and dynamic packing rather than 20 fixed shards. Keep large host/plugin tests together when required; split ordinary package tests by measured duration.

## 4. When should tests run?

### Direct answer to the “commit, push or CI?” question

- **Every edit:** no blocking test. Use editor diagnostics and optional debounced, non-blocking affected checks.
- **Commit:** formatting, staged-file syntax and perhaps a very cheap static check only. **No session-starting, host-plugin, integration or whole-suite test.** A practical sub-two-second hook target is opinion, not a controlled threshold.
- **Finished piece / local pre-push:** affected tests, typecheck/build and the relevant host/plugin test, through one broker with a hard wall-time budget. This is the last useful place for local feedback, not the authority.
- **PR/push CI:** authoritative affected tests, with a required aggregator that always reports a result.
- **Merge readiness:** full suite against the exact combined candidate, including host/plugin and cross-platform checks that matter for release.
- **Nightly:** mutation sampling, property/fuzz campaigns, broad integration/E2E, flaky-test detection, dependency/security scans and full cross-platform/native coverage.

GitHub's concurrency control allows one running and one pending run per concurrency group by default; a new pending run replaces the old pending run, and `cancel-in-progress: true` also cancels the active run ([GitHub concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)). Use cancellation for obsolete revisions of the **same PR**, not for distinct agent lanes or merge-queue candidates.

GitHub warns that a workflow skipped by path filtering can leave a required check pending and block a merge; it also requires the separate `merge_group` event for required checks in a merge queue ([required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks), [merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)). Put path selection *inside* a required aggregator, or make the aggregator report “not affected” successfully. Do not rely on a skipped workflow being interpreted as success.

### Starting policy for this Mac

| Moment | What runs | Where / concurrency | Starting limit |
|---|---|---|---|
| Edit/save | Editor diagnostics; optional debounced affected unit test | Local, never blocking the agent | 2–5 s debounce; kill stale runs |
| Commit | Staged formatting, parse/syntax and tiny static checks | Local hook | Target ≤2 s; no test process or host session |
| Finished piece / pre-push | Affected TS/Go/Swift tests, typecheck/build, relevant plugin test | Local broker; 2–4 heavy jobs, 10–12 CPU tokens total | 60 s per affected job; if it misses, report/queue rather than start a second copy |
| PR update | Affected tests plus required aggregator; cache hits restored | Remote Linux where possible; Mac only for native tests | 10 min per job; cancel obsolete same-PR revisions |
| Ready to merge / merge queue | Full suite, host/plugin runner, native checks and important integration tests | Remote matrix plus one bounded Mac lane | 20 min per shard, 30 min workflow to start; do not cancel candidate validation |
| Push to main | Smoke/integration confirmation and publication checks | Remote, non-cancelable | 10–20 min; alert immediately on failure |
| Nightly | Full regression, mutation/property/fuzz, security/dependency and flaky scans | Remote; Mac native lane if needed | 60 min per shard or a deliberately bounded batch; alert, do not delay the next edit |

The exact minutes are proposed starting budgets. The rule should be: **move a job out of the interactive path when its p95 exceeds the row's budget; do not simply raise the budget.** Record queue time separately from test time.

### One Mac versus cheap remote runners

A self-hosted macOS runner can run native Swift and host-plugin checks, but GitHub leaves a job queued until a matching runner is available and fails it after **24 hours**; GitHub recommends ephemeral runners for clean one-job environments ([self-hosted runners](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)). On your personal Mac, treat it as a scarce native lane, not a 20-job CI cluster. A Lima VM with a fixed CPU cap is sensible for Linux-compatible work, but your existing estimate should be measured before making it the default.

For Linux CI, current options include:

- Blacksmith advertises **3,000 free minutes/month** and lower ARM/x64 rates, but its free/org model does not solve a personal-repository setup without moving the repository to an organization ([Blacksmith pricing](https://www.blacksmith.sh/pricing)).
- RunsOn says its software is free for personal/non-commercial use, but AWS infrastructure still costs money ([RunsOn pricing](https://runs-on.com/pricing/)).
- GitHub's current standard macOS concurrency is only **5** on Free/Pro/Team, while Linux concurrency is higher; macOS is therefore a poor place to fan out 20 jobs ([GitHub Actions limits](https://docs.github.com/en/actions/reference/limits)).

Your 17 December CI log's first move—cut duplicate triggers and cancelled work before buying capacity—is still the right economic move. A remote runner should remove CPU contention, not justify running every obsolete agent revision.

## 5. What keeps the rule alive?

### 1. Replace a prose rule with a proof/admission record

For each spec line, require the agent to choose one of:

- existing test, with its failure signal;
- new test, with the behavior or unique mutant it adds;
- parameterized/property/fuzz proof;
- type/compiler/boundary assertion;
- live run or screenshot, with reproducible evidence;
- explicit “not proven yet”.

The reviewer agent should reject “test added” as an answer. It should inspect whether the assertion can fail for the wrong implementation, whether it is coupled to implementation details, whether it duplicates an existing behavior, and whether its duration is appropriate for its tier.

### 2. Add a surplus-test review step

Run it on every PR that adds tests, but only deeply on changed tests:

- identify duplicate assertions and duplicate imported dependency paths;
- compare coverage and mutation-kill sets where available;
- find tests with no unique failure, no meaningful assertion or excessive setup;
- propose deletion or consolidation, never silently delete;
- rerun the affected suite and periodically the full suite.

This directly addresses your 24% doubtful sample. The reviewer is not instructed to reduce the count at any cost; it is instructed to remove tests that cannot pay their maintenance cost.

### 3. Make budgets follow the cost down, not the other way around

Your fixed cost limit was raised three times because it was a ceiling without an owner. Use rolling service-level objectives instead:

- p50/p95 affected-test time;
- p50/p95 queue wait;
- CPU-minutes per feature/PR;
- suite size and test-code growth;
- unique mutant/property/failure yield;
- flake and rerun rate;
- escaped defects attributable to missing proof.

A budget regression greater than, say, **10%** for two consecutive weeks triggers a review or deletion/selection work. The 10% is a proposed control limit, not a published fact. Do not solve a regression by raising the limit; first remove duplicate triggers, stale tests, unnecessary setup, unbounded parallelism and obsolete branches.

### Did anyone measure that instructions reduce useless AI tests?

I found no strong controlled 2025–26 study showing that one prompt such as “write few, weighed tests” reliably reduces redundant tests across TypeScript, Go or Swift. Fowler reports that custom instructions mitigated but did not control verbose/redundant tests and that the behavior still occurred frequently ([agentic coding observations](https://martinfowler.com/articles/exploring-gen-ai/13-role-of-developer-skills.html)). Google's 2026 guidance supports measuring behavioral outcomes and aggregate pass rates, but does not claim a universal prompt improvement ([Google harness engineering](https://developers.googleblog.com/en/the-anatomy-of-harness-engineering-how-to-evaluate-iterate-and-guard-ai-coding-agents/)).

So measure your own instruction. Randomly assign comparable feature tasks to:

- **A:** current instruction: every spec line gets a test;
- **B:** proof-choice instruction: every spec line gets the cheapest adequate proof, and every new test must name its unique behavior/failure.

Blind-review the resulting tests for useful/doubtful/dead, count tests per LOC, duration, unique mutants and escaped defects. Your current 73/24/3 split is the baseline. Do not call B better merely because it creates fewer tests.

# The three highest-effect changes for your effort

1. **Remove test execution from the commit hook.** Keep staged formatting and tiny static checks only. Run affected tests through a single local broker at pre-push/finished-piece time and make CI authoritative. This attacks the exact multi-agent bottleneck without repeating the approaches you already tried.
2. **Install the surplus-test reviewer plus mutation/behavior evidence.** Require a unique failure/behavior justification for additions; create a deletion queue; use targeted mutation in CI/nightly and periodically verify the full suite. This is the best defense against the current 24% doubtful tail and against AI-generated hollow tests.
3. **Make selection, caching and resource tokens one shared policy.** Use Vitest changed/last-run selection, Go's cache, honest cache keys, a central 10–12-token local budget and 2–4 heavy jobs. Keep full runs for merge readiness/nightly. This replaces repeated work and unbounded contention rather than trying to make each individual test cheaper again.

# Small side-by-side trial for change 1

Run this for 10 working days, or until each arm has at least 25 comparable feature/agent tasks.

| Arm A | Arm B |
|---|---|
| Current commit hook: format, typecheck and related tests | Commit hook: staged format/parse only; no test process |
| Related tests run synchronously during commit | Same affected tests run once by the broker at finished-piece/pre-push time and by unchanged PR CI |
| Existing full push/CI policy unchanged | Existing full push/CI policy unchanged |

Randomize comparable tasks or alternate days. Keep the reviewer policy and codebase mix constant. Measure:

- commit p50/p95 and time spent waiting for a test;
- agent throughput and owner-visible latency;
- CPU utilization, temperature/fan impact and memory pressure;
- test queue length and duplicate/cancelled runs;
- affected-test and full-suite failures, flakes and escaped defects;
- tests executed and cache-hit rate per feature;
- PR time to first trustworthy failure and time to merge.

**Success criterion:** Arm B materially lowers queue/CPU/commit latency with no statistically obvious increase in escaped failures or PR rework. If B increases escapes, put back only the specific fast check that caught them—not the whole related suite.

# What I could not find

- A controlled study giving the right pre-commit/pre-push threshold for a 14-core Mac or for 20 parallel coding-agent lanes.
- A strong 2025–26 deletion study specifically covering AI-generated TypeScript, Go or Swift tests in production.
- A reliable universal cost-per-test budget; test startup, host/plugin behavior and cache correctness are repository-specific.
- A measured causal study showing that a particular agent instruction alone reduces redundant tests. The best evidence supports a measured reviewer/harness loop, not a magic prompt.
- A free remote service that simultaneously provides generous private-repository minutes, required status gates, Linux capacity and native macOS/plugin coverage for a personal account. Linux remote execution and one bounded native-Mac lane remain the practical split.

**Plain answer:** use commits for cheap static hygiene, not tests that compete with your agents; use an affected test at the completed-piece/pre-push boundary; use remote PR CI for the reliable gate; use merge-queue full validation and nightly adversarial testing for confidence. On one Mac, 20 lanes are feasible only if most test work is selected, cached or queued—not if every lane starts a suite at commit time.
