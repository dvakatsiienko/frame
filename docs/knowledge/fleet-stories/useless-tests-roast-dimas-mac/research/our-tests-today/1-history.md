# The CPU-and-tests problem: history, read 2026-12-22

Short names for sources:
- `P/` = `/Users/dima/.local/state/clio/prompts/`, Dima's typed words, file:line
- `S-mods` = `docs/knowledge/fleet-stories/cpu-overload-freezes-the-fleet-tests-cc-mods/story.md`; `S-go` = the `-cli-go/story.md` twin; `core` = `docs/knowledge/cpu-overload.md`
- `tr <id>` = clio's reply in a transcript under `~/.claude/projects/`, time in UTC (local is +2)
- cpu-s = processor seconds, user + system. «My count» = done for this file, method in the last section

## The short answer

- Dima raised it on at least 13 dates, 23 Oct to 22 Dec. They named useless or redundant tests, or their number, on at least 7: 13, 18, 20, 24, 25 Nov, 21 and 22 Dec.
- Nearly every fix changed how tests RUN. None removed tests because they were useless, beyond a handful.
- The one big deletion (3,120 → 627 guard tests, 12 Nov) followed deleted features, not a judgement on the tests.
- The main cost fix was real (448 → 170 cpu-s) but partly eaten: 195 median on 22 Dec, while the limit was raised 187 → 245.
- Overload itself is much rarer: gate steps started at load 20 or more were 49 % on 20 Nov, 4 % on 21 Dec, 9 % on 22 Dec (my count, `~/.local/state/x/gate-steps.log`).

## 1. Every time Dima asked

**23 Oct, 19:08**, P/2026-10-23.md:638
- «Why do Go test gate runs take so long? … Doesn't look so good at all.» (4.5–6 min, 1 of 328 tests parallel, the suite run twice)
- Done: 7f49b74f, 23 Oct, «the go gate under 2 minutes». About speed, not usefulness.

**6 Nov**, FRM-521:W2, W9, W10
- «i thought our tests via Go and vitest are fast tools. why do they overload my CPU?» (ticket wording)
- Done: FRM-521 (queue, cheaper Go fixtures, pocket-only commits skip tests).

**7 Nov**, FRM-525:W1, W7; FRM-528:W3, W4
- «how do we ensure that, in future, no lane builds tests in a way that roasts my cpu?»; the same asked for «any project»
- Answered: a line in `code.md` plus a budget per suite (W5, Dima's tick). Done: Go got a red limit; vitest and mods only logged their cost (FRM-528 closing word).

**9 Nov**, FRM-557:W3
- «i think running tests on each commit is overkill»
- Done: related tests only at commit. Dima accepted 80 min a day of hook tests (W15, 11 Nov).

**11 Nov, 15:13**, P/wing-1/2026-11-11.md:114-115
- «it is not an infinite scope»; also asked that habits stop anyone creating these issues again
- Done: performance work sealed (core § sealed), until a real slowdown.

**12 Nov, 02:19**, P/wing-1/2026-11-12.md:122
- «my cpu is still roasted from times to times (because of tests)». One day after the seal.
- Clio's answer: not found.

**13 Nov, 23:36**, P/2026-11-13.md:893. First explicit «useless»
- «I don't allow useless tests. I don't want useless tests.»
- Answered (tr e293e197, 21:37Z): break the code and watch the test fail; «A test that passes either way gets deleted».
- That tests whether a test CAN fail, not whether it is needed. No general rule or check came of it (none found).

**18 Nov, 16:03**, P/wing-1/2026-11-18.md:52 (FRM-551:W13, now FRM-740:W2879)
- «I don't really like an idea that growing the quantity of tests will bring us to the same CPU-roasted state… What to do then with tests now?»
- Answered (tr 6bc3e29b, 14:04Z): a slow-test hunt, then a split of the Go package. The hunt cut waiting time, not cpu (FRM-551 comment); the split was cancelled 1 Dec (FRM-652).

**18 Nov, 21:45 and 22:19**, P/2026-11-18.md:778, 807
- «so tests don't roast my CPU»; on the slower poll: «stretching the performance issue to the other side of the problem»
- Done: measured, then dropped: −10 % cpu, but 99 test rows would lose the live path (FRM-555 comment).

**20 Nov, 20:03 to 20:50**, the main confrontation, P/2026-11-20.md:632-776
- 20:16, :655: «the problem isn't solved because you just postponed the problem. Maybe we should write fewer tests or rethink them.»
- 20:16, :658: «Are you sure we write tests in the right way? Maybe some of our tests are redundant?»
- 20:32, :698: «you write a test system in the most expensive way»
- 20:43, :748: «you were silently writing more tests, worsening the problem»
- Clio's 20:12 answer was «how we run the tests, not what we're building» (tr 02e545e1, 18:12Z).
- Done: research, a plan, a story, the `rules/fleet-hazards.md` line (d229c3b4), then FRM-678 on 23 Nov.

**22 Nov, 18:05**, P/2026-11-22.md:544
- «fully solved once and for all… wrong shaped tests are not created at a first place»
- Done: the `boots.tsv` table counts Claude Code starts per test file (FRM-678:W19, his o17 tick). It checks cost shape, not usefulness.

**23 Nov, 15:01 and 15:10**, P/2026-11-23.md:613-626
- «bottleneck solved?… what about preventing bottlenecks in future?»
- Answered: «solved at its root» (tr 7bd75574, 13:05Z).

**24 Nov, 12:45**, P/2026-11-24.md:65
- «i do not like so inefficient tests» (28 planted faults, a 45 s test each)

**24 Nov, 15:53**, P/wing-1/2026-11-24.md:327
- «I asked for the test-first approach and now code is creating too many tests, which bottlenecks my CPU?»
- Answered (tr e076e03b, 13:59Z): not the main cause, but the number of tests «does multiply that cost»; the rule that every branch is proven by a failing test «likely pushes harder» (its own inference).
- Done: 412d34dd, 16:02: tests come last, «few, each weighed»; only bug fixes start test-first.

**25 Nov, 17:33**, P/wing-1/2026-11-25.md:303 (PK-472:W5)
- The delete hunt should include «useless scripts or tests»
- Done for tests: none found in PK-472's notes.

**30 Nov, 12:53**, FRM-525:W25
- «not via postponing but actually fixed at root»
- Answered: that day's sampled burners were outside the tests (Biome in Cursor, Steam, Spotlight); load ≈25 → ≈17 after closing two (FRM-525).

**21 Dec, 07:45 and 07:57**, P/2026-12-21.md:44; PK-502:W71-W75
- «poorly written tests overall, not because of a large amount of threads»; in W74, «lots of redundant tests as well» (pocket wording)
- Done: `guide-code` § «Tests stay cheap» (57f0ee5f, 21 Dec 08:10).

**22 Dec, 13:12 to 13:44**, P/2026-12-22.md:1301, 1343, 1434-1438, 1486-1494
- «my ask to find a way to prevent this issue… doesn't really work»
- «I want only useful tests, meaningful tests, to be present.»
- «I already asked you to fix it about a few times at least, maybe three or even four»
- Answered (tr 76157156, 11:34Z): «the prevention didn't hold… nobody checks that». FRM-779 is on hold until the research (PK-507).
- The records support the count: prevention was asked for on 7, 11, 20, 22, 23 Nov and 22 Dec.

## 2. Every fix, and whether it held

**Go suite**
- 7 Nov, `LANG` set for agent shells. Kind: cheaper run. −13 % cpu (core § core).
- 7 Nov, FRM-521, 6243007a (#139). Cheaper fixtures. 385 → 278 reported, never reproduced; later runs that day read 351–357 (FRM-521; S-go:173).
- 7 Nov, FRM-528 (#147). Fewer git calls, plus a limit. 385.9 → 307.8. The 200 target was missed. «No test dropped» was a condition.
- 7 Nov, FRM-532, slim git. Cheaper run. 326.7 → 273.0, −16.4 %.
- 7 Nov, 60133d76, five workers. 270 → 226 alone, but wall time 48 → 74 s (core § core).
- 9–10 Nov, FRM-551, a Linux VM. Cheaper runner. 235–242 on the mac → 105–120.
  - Held against the mac: 25 Nov, about 185 in the VM, 457–475 on the mac (FRM-551 comment).
  - Eroded in itself: daily median 123 on 9 Nov, 176 on 18 Nov, 205 on 22 Dec (my count, `~/.local/state/x/test-cpu-budget.log`).
  - Go tests grew 834 → 1,306 between 9 Nov and 22 Dec (my count).
- The Go limit is still 283, set 7 Nov for mac runs (`script/test-cpu-budget.tsv:2`). VM runs near 205 sit far under it, so it is slow to notice growth (inference).
- 10 Nov, FRM-535, small trims. About 17 cpu-s a day (its inference).
- 1 Dec, FRM-572: fewer cold Go runs, from 227 a week, target under 190. Result: not found.

**Commits and pushes (fewer runs, queueing)**
- 7 Nov, FRM-521, the gate queue. p90 wait 636 → 39 s, at fewer lanes, so «not fair yet» by its own words.
- 9 Nov, FRM-534: related vitest tests at commit. 19 s → 3.5 s median. FRM-557 then ended the whole-suite fallback. Hook tests 93 → 80 min a day (FRM-557 closing word).
- 11 Nov, FRM-539: the siesta check names a slow gate step. A check on time, not on test value.
- 11 Dec, FRM-741: warm commits beside a push 4.1–4.9 s.
- 14 Dec, FRM-740, turbo: a repeat push's test step 0–1 s. Holding in part: clio says the Go suite is skipped about 4 pushes in 5, but the «rest» task replays in only 7 of 292 (tr 76157156, 11:44Z; FRM-740:W2880). Verdict due 28 Dec.

**Claude Code mods suite (x-mod-stash)**
- 18 Nov, FRM-555: no reruns on timeout, slower idle poll. 447.7 → 390.6, at different loads; the target of 250 was missed.
  - Reruns did not stay gone: «ran again» appears 19 times on 30 Nov, 26 on 14 Dec, 28 on 21 Dec (my count, `~/.local/state/x/mods-test.log`).
- 20 Nov, 49700466: a range review runs the whole suite only at its head. Fewer runs.
- 23 Nov, FRM-678: one Claude Code start shared by a file's rows. 447.67 → 169.85, −62 %, all 1,901 rows kept. Cheaper runner, plus limits.
- 23 Nov, FRM-688, file split: +6.7 cpu-s on stash.
- 26 Nov, 5798f03b: the load-14 wait removed. 1,005 rows showed load does not change a suite's cost.
- 2–3 Dec, FRM-703 slice C: fewer reads per load and poll. 220.2 → 181.6–196.

**Did the mods gain hold? Partly.** Daily medians, whole stash run (my count, `~/.local/state/x/mods-test-cpu.tsv`)
- 3 Dec 198 · 4 Dec 205 · 8 Dec 114 (includes one 0.0 red) · 11 Dec 114 · 14 Dec 158 · 21 Dec 170 · 22 Dec 195, highest 243.4
- Still under half of 448.
- 4 → 8 Dec: stash and guard both about halved. No record explains it. Two suites falling together points to a cause outside the tests, such as a Claude Code version (inference).
- 14 Dec: 153 at 16:31, 219 at 20:45, with five stash commits between. Cause not found.
- The limit moved 187 → 200 (26 Nov) → 215 (30 Nov, 29b23460) → 245 (2 Dec), each raise on Dima's tick (S-mods:62; `script/test-cpu-budget.tsv:3`). It was never lowered when the cost fell to 114.

**Frame's vitest suite**
- 9 Dec, FRM-537, f12ba4dc: leftover lane files excluded. 218.7 → 176.8, −18 %.
- Growing: about 76 on 7 Nov (FRM-710), 183 on 1 Dec (FRM-710), 208 on 19 Dec (FRM-763). Conditions differ.
- It has no cpu limit (S-mods:68; `script/test-cpu-budget.tsv`).
- FRM-763, moving to `bun test`: −14 % measured, not built.

**Speak (bytes)**
- 22 Dec, FRM-775: commit tests held the turn 7–9 min; three commits then read 54–56 s. In progress.

## 3. Run, exist, or written

**How tests are RUN:** FRM-521, 532, 533, 534, 535, 551, 557, 572, 740, 741, 775, the range fix, the queue, the VM, turbo.

**How tests are WRITTEN (cost shape only):** FRM-528 (cheaper fixtures), FRM-678 (shared start), FRM-555 (timeouts), the `boots.tsv` check. FRM-703 slice C made the mod's own code cheaper.

**Which tests EXIST:** almost nothing. Deletions found:
- 12 Nov, fc3197ae (FRM-581): 3,120 → 627 guard tests, 14,164 → 3,659 lines. Criterion: «every other refusal deleted with its tests». The guard had locked Dima out; cpu was not the reason.
- 18 Nov, FRM-555 and FRM-489: `home-door.test.ts` deleted (da93d2cc) because it tested node, not our code. **This is the clearest deletion for uselessness found.** FRM-489 had listed five weak tests; two were fixed, two had already gone with fc3197ae.
- 23 Nov, b472bf9b: `slow.test.ts`, 32 lines, guarding a deleted feature.
- 23 Nov, 89f884e9: two small files merged, every row kept.
- Other deleted test files left with retired features, e.g. 35a13429 (herdr zoo, 25 files) and 9337cb17.

**Growth since** (my count of `test(` lines, 20 Nov → 22 Dec)
- x-mod-stash 1,307 → 1,845 · herdr mods 11 → 401 · all TypeScript 1,722 → 2,795 · Go 1,153 → 1,306
- Reported passes for a whole stash run: 1,901 on 23 Nov (FRM-678), about 2,913 on 22 Dec (`mods-test.log`).
- Clio says the code grew faster than the tests (tr 76157156, 11:34Z); not checked here.

## 4. Planned and not done, or a rule with no check

**Never done**
- Pure logic moved off Claude Code to vitest (plan move 2, `.scratch/mods-tests-cpu/plan.md:17`). `mods/AGENTS.md:13` still says «never vitest». A probe showed under 1 % saving, so the shared start replaced it (FRM-678 re-sign, 23 Nov).
- The lint for it, `agents-md-proposal.md:23`. Not built; the boots table took its place.
- Guard files 24 → about 4 (`consult.md:30`). Still 22 (my count).
- «Fewer tests», his 20 Nov wish. Answered with a cheaper start instead (FRM-678:W2).
- Splitting the Go package: cancelled, 69 % of test time would rerun anyway (FRM-652).
- Reusing Go results: cancelled, repeats were 13 % (FRM-533). Vitest isolation: cancelled, 5–15 % ceiling (FRM-710).
- «A busy hour the mac stood red» has no check (FRM-678 closing word).
- The test-first trial never ran its comparison (tr e076e03b; 412d34dd).

**A rule with no check**
- `rules/code.md` § tests: «tests are good! endless smoke tests… much less good»; also «tautological tests are disallowed»
- `crew-codie/how-you-work.md`: «few, each weighed»
- `guide-code` § Tests stay cheap: «A new test proves what no other test does»
- Clio, 22 Dec: codie decides alone; the reviewer checks only that a test can fail, never «whether we need it» (tr 76157156, 11:34Z)

**Has a check:** cpu limits for five suites, host starts per file. Both measure cost. A useless but cheap test passes both.

**Proposed 22 Dec, held:** a usefulness rule with the reviewer deleting the rest; a clear-out by breaking code on purpose; a limit that follows the cost down (PK-507).

## 5. Contradictions between records

- **«Near-copies cut».** FRM-678:W4 says so. Its own proof keeps all 1,901 stash rows, and guard files went 24 → 23.
- **«Pure logic off the host».** `fixes-applied-and-open.md:26` lists it as applied; `mods/AGENTS.md:13` forbids it.
- **«Solved at its root», «can no longer grow unseen»** (23 Nov; S-mods:74) against FRM-779, 22 Dec: «it crept back». The limit stayed green throughout.
- **FRM-779's trend** (171 → 168 → 201) leaves out the fall to 114 and the jump on 14 Dec.
- **Whole runs on 21 Dec.** FRM-779 says 88; `mods-test-cpu.tsv` has 17 stash rows. They probably count different things (inference).
- **Rerun signal.** S-mods:26 names six days; I count 12 between 5 and 20 Nov. My count may include single-file runs.
- **Does vitest roast?** «No», about 76 cpu-s (23 Nov, tr 7bd75574). FRM-763, 19 Dec, calls it «the mac's heaviest steady load». On 22 Dec clio named the mods tests the biggest spender.
- **Root cause.** «One Claude Code per test file» (clio, 20 Nov and 22 Dec) against a mod reload per test, about 0.2 s each (S-mods:31).
- **Turbo.** Clio called it parked at 13:30 on 22 Dec, then done since 14 Dec at 13:44 (tr 76157156).
- **Agent cap.** «Fewer threads» was rejected on 7 Nov (`fixes-applied-and-open.md:42`); clio proposed a cap of 20 again on 21 Dec, and Dima refused.

## Not checked

- How many tests are useless today: not judged here; see `3-cc-mods.md` and `4-other-suites.md` beside this file.
- Why cost halved by 8 Dec and jumped on 14 Dec.
- No suite was run; every cost is from logs or tickets.
- My test counts match lines starting `test(` or `it(` (and `func Test` in Go) at each day's last commit on main. Loops and tables hide rows, so they undercount; `3-cc-mods.md` finds 2,105 stash sites with another method.
- Prompts were searched by keyword, not read whole; asks in other words may be missing. Clio's replies were read for selected moments only.
- FRM-590, 662, 688, 703 and 709 were read by keyword, not whole. The Go story was read in part.
- Quotes marked as ticket or pocket wording may be tidied versions of Dima's typed words.

<!-- end -->
