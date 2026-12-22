# what in our environment makes agents write tests, and what stops useless ones

Read on 2026-12-22, frame at 1d086e01. Read-only, no suite run. Dates sit beside each fact; a line quoted from a file with no date is as it stands on 2026-12-22. `inference:` marks a guess of mine, «?» marks unverified.

Short paths: **H** = `/Users/dima/frame/home/.claude`, **S** = H`/plugin-x/skills`, **M** = H`/plugin-x/mods`, **F** = `/Users/dima/frame`, **MP** = `~/.claude/plugins/cache/mattpocock/mattpocock-skills/1.3.2/skills/engineering`, **T** = `/Users/dima/.claude/projects`.

## the answer in short

- Dima's suspicion is half right. One line says «tests are good!», but three later stages demand tests far harder: the spec's exit lines, the bug-fix rule and the reviewer.
- 28 instruction lines push toward more tests, 21 shape quality, 13 limit or delete. No limit asks «is this test worth having?» with a check behind it: the mechanical ones count cpu, host starts and file length.
- The reviewer has a rule that turns a missing or hollow test into a finding. No reviewer or gate has a rule that turns a surplus test into one.
- Useless tests do get dropped, by judgement: 4 cases below since 1 Dec, against 595 code commits that added test lines (24 Nov to 22 Dec).

## part A · the instructions

### pushes toward more tests (28)

general rules
- P1 · H/rules/code.md:48 «tests are good! endless smoke tests, "regression tests" for feature deletions, etc, much less good. tests should be focused, not slop.» (first half pushes, second half limits)
- P2 · S/guide-code/SKILL.md:64-65 «A red proof covers each allow, exemption and parse branch, not only the refusal branch — a parser or lint gets ten hostile inputs … before its first green.»
- P3 · S/guide-code/references/review-lessons.md:9 «copies across modules carry a «twin of» line and a test that reds when they part»
- P4 · review-lessons.md:16 «each threshold (a tap vs a hold, a repeat burst) gets a test row per hostile order, written red first; a window with no row is the next live patch»
- P5 · review-lessons.md:30 «a rule lives where a test can load it … move it into a pure helper the test reaches»
- P6 · review-lessons.md:35 «a shared rule is a twin copy: that makes the «twin of» line and its test above mandatory»
- P7 · S/guide-code/references/state.md:8 «transitions are pure … so a test drives every edge with no timer»

codie
- P8 · S/crew-codie/how-you-work.md:21-22 «only a bug fix starts test-first» (the same line limits features, see L1)
- P9 · how-you-work.md:25-26 «a bug ticket starts with `mattpocock-skills:diagnosing-bugs` (reproduce, a tight signal, hypotheses, red then green, `mattpocock-skills:tdd`) before any edit»
- P10 · how-you-work.md:46 «a failure branch (a rejected read, a `.catch`) gets its own red row; a fix the sixth sense refuted lists its whole input class as rows, each red without the fix, before the push»
- P11 · how-you-work.md:52 «a gesture or interaction spec is one rule-set test file before round 1»
- P12 · how-you-work.md:54 «a parser, a text match or a queue starts from a table test of near-misses»

the reviewers
- P13 · S/crew-sixth-sense/SKILL.md:56-57 «then **test adequacy** … each new test must go red, one that stays green is a finding.» (shapes quality on paper; in practice also yields «a fix with no row», part B)
- P14 · S/review-messhunt/SKILL.md:20 «**tester** (every state, hostile order and hollow test)»: one of three standing cards per hunt
- P15 · H/agents/messhunter.md:21 «angle tester: every state and hostile order the code can reach; a test that never runs the path it names, a silent catch»
- P16 · H/agents/wisphunter.md:23 «a test that never runs the changed path is a finding, not proof»

mods
- P17 · M/AGENTS.md:50 «a new part ships with its row in the switch-gate test»
- P18 · M/AGENTS.md:38 «a refusal ships with his tick through it, and `operator-override all` turns the floor to warnings … test-proven from its first commit»
- P19 · M/.claude/skills/mods-verify/SKILL.md:40 «every tick or marker door gets a mutation proving its refusal test bites, and every rewrite door a probe inside a compound line»
- P20 · mods-verify/SKILL.md:34 «a pane that renders several board nodes needs a test seam that plants a throw in one node»

clio's side
- P21 · F/_clio/plugin-clio/skills/shape-lane-dispatch/exit-lines.md:19 «a line that says «any», «new», «a path» or «a lint» **lists its hostile twins**»
- P22 · exit-lines.md:25 «a line that **proves a fix** says it goes red with the fix reverted»
- P23 · exit-lines.md:26 «a «still refuses» line has its refusal rows meet every other precondition of a pass»
- P24 · F/_clio/memory/craft-fleet-flow.md:18 «build — gate: the exit lines pass, each test proven by making it fail»

matt pocock's skills
- P25 · MP/tdd/SKILL.md:36 «**Red before green.** Write the failing test first»
- P26 · MP/implement/SKILL.md:11 «Call the Skill tool with "tdd" where possible»; MP/implement-spec/SKILL.md:31 «calls the Skill tool with `tdd` to build the ticket» (cancelled for codie by how-you-work.md:23 «their tdd step skipped»)
- P27 · MP/to-tickets/SKILL.md:31 «a narrow but COMPLETE path through every layer (schema, API, UI, tests)»; MP/to-spec/SKILL.md:59 makes «## Testing Decisions» a standing section of every spec
- P28 · MP/diagnosing-bugs/SKILL.md:116 «Write the regression test **before the fix**, but only if there is a **correct seam** for it.»

**does an exit line force a test?** Not by its rule: exit-lines.md never says «write a test». In effect yes: P22 and P23 need something that goes red, a mods line has no other cheap door, and codies answer each line with a row (part B: 8 of 8 commits).

### shapes quality (21)

- Q1 · H/rules/code.md:49 «test the contract, never the internals … one behaviour per test, no «and» in a name. mock only what is slow, flaky or side-effecty»
- Q2 · code.md:49 «**a test is proven by making it fail**»
- Q3 · code.md:50 «**vitest is the runner** in every ts repo … a component test runs in browser mode, not jsdom»
- Q4 · S/guide-code/SKILL.md:60-62 «**A red proof edits the existing line.**», with `x verify red`
- Q5 · guide-code/SKILL.md:78 «**A test reads fixtures, never live state**»
- Q6 · guide-code/SKILL.md:80 «a paid or networked script runs a copy with the spender stubbed»; F/.claude/rules/scripts.md:22 says the same, «guard: none»
- Q7 · review-lessons.md:29 «a test that stays green with the fix reverted is hollow»
- Q8 · S/guide-go/SKILL.md:55-56 «**table tests** … one behaviour per test function, the table holds its variants»
- Q9 · guide-go/SKILL.md:59 «`t.TempDir()` for every fixture»
- Q10 · guide-go/SKILL.md:61 «a terminal view is tested on a pty»
- Q11 · guide-go/SKILL.md:63 «a test is proven by making it fail»
- Q12 · how-you-work.md:46 «a fixture copies a real row first»; M/AGENTS.md:39 «a parser's test row copies a real transcript line: a habit, nothing reds it»
- Q13 · how-you-work.md:54 «a red proof shows its own failure: a usage error is not red»
- Q14 · M/AGENTS.md:21 «a mod test is proven red with `x verify red`»
- Q15 · mods-verify/SKILL.md:12 a pr's new mod tests «are proven red on base's source»; :38 «list the new tests still green: those tests do not bite»
- Q16 · mods-verify/SKILL.md:15 «a model-backed part gets one live run beside its mocked tests»
- Q17 · F/x/go/AGENTS.md:19 «every test opens with `t.Parallel()`»
- Q18 · /Users/dima/projects/bytes/AGENTS.md:80-81 «Test data is copied real data … never point a seed, fixture, or test at live state»
- Q19 · MP/tdd/SKILL.md:14 «Tests verify behavior through public interfaces, not implementation details»; :22 «**Test only at pre-agreed seams.** … You can't test everything»
- Q20 · MP/to-spec/SKILL.md:47 «The fewer seams across the codebase, the better - the ideal number is one»
- Q21 · MP/diagnosing-bugs/SKILL.md:118 a too-shallow seam «gives false confidence»; :120 «If no correct seam exists, that itself is the finding»

### limits or deletes (13)

- L1 · how-you-work.md:21 «**a feature is built first, its tests last: few, each weighed**» (dima's tick, 2026-11-24, commit 412d34dd). reader only
- L2 · code.md:48 «endless smoke tests, "regression tests" for feature deletions, etc, much less good». reader only
- L3 · code.md:52 «❌ **tautological tests are disallowed**». reader only
- L4 · guide-code/SKILL.md:74 «**Nothing twice.** A new test proves what no other test does; a feature that goes takes its tests with it.» (since 2026-12-21, 57f0ee5f). reader only
- L5 · guide-code/SKILL.md:18 «Code that isn't there needs no tests». reader only
- L6 · guide-code/SKILL.md:58-59 «A commit runs the typecheck and the tests its change reaches. A whole suite runs once». limits running, not writing. **checked** by lefthook `test` → `script/test-commit.sh`
- L7 · guide-code/SKILL.md:72-73 «Few processes … No real waiting». for mods the first half is **checked** by `boots.ts`; the second is reader only
- L8 · guide-code/SKILL.md:76 «A suite that can fill the Mac has a cpu limit … reshape it, never raise the limit». **checked** by `F/script/test-cpu-budget.tsv`
- L9 · guide-code/SKILL.md:46 the file size cap holds «tests included». **checked** by `script/lib/code-size.test.ts`, at commit
- L10 · M/AGENTS.md:18-19 the rows of one file share one host start; `boots.tsv` reds «a file or mod past its row». **checked**, lefthook `mods-boots`
- L11 · F/x/go/AGENTS.md:23-26 «count spawns before adding a fixture», with a budget row. the row is **checked** on a by-hand run; «ci and `x lane commit` only log»
- L12 · S/crew-dna/SKILL.md:34 «a whole suite once, at the chunk's end; a new test spawns little». reader only
- L13 · H/rules/fleet-hazards.md:49 «a mac that is full from our tests means the tests are built wrong, so say it the same day». reader only

**Score of the limits:** 6 of 13 have a mechanical check (L6 to L11, L7 by half), all on cost, shape or running. All of the lines about a test's worth (L1 to L5) rest on the reader. The one check on worth, `x verify red`, proves a test *can* fail; it says nothing on whether the failure would matter or another test already covers it.

### gates: does any demand or refuse a test?

- **No gate demands a new test.** `script/test-commit.sh:3-7` (its header) runs only tests related to staged code, or «none when the import graph cannot judge»; no coverage or mutation gate found in `package.json`, `vitest.config.ts` or `.github/workflows`.
- `lefthook.yaml:50-55` `mods-test` refuses a mod whose bytes no green run read. It wants a run, not a new row.
- `lefthook.yaml:80-86` `mods-boots` refuses a test file past its host starts or with no row in `boots.tsv`: the only gate that refuses an added test file as such.
- `lefthook.yaml:75-79` `code-size` refuses a file past its lines, test files too.
- `lefthook.yaml:56-61` `turbo-proof` checks that an added test file is an input of its task. Neutral.
- **The caps bend.** `x-mod-stash` went 187 (2026-11-23, 4fd1c3f2) → 200 (2026-11-26, «14 rows its sixth sense asked for») → 215 (2026-11-30, 29b23460) → 245 cpu-s (2026-12-02, `test-cpu-budget.tsv`: «the suite outgrew 215»), the last two on dima’s ticks.
- **The start cap moves rows, it does not cut them.** 5e3bce9a (2026-12-21): «board-quiet's rows sit in board-chips, so the mod's host starts stay at 54»: 117 lines left one file and 117 joined another.
- **Bytes** (`/Users/dima/projects/bytes/lefthook.yaml:51, 58`): speak's daemon tests on staged files, typecheck at push. Nothing demands or limits tests. `AGENTS.md` and `docs/agents` hold no line on when to write one.
- No vitest or jest lint rule (empty, focused, duplicate, assertion-free tests) turned up in frame's `biome.jsonc` or bytes' `oxlint.config.ts`.

### contradictions

- **«tests last: few, each weighed» (L1) against P10, P11, P12.** Same file, 25 to 33 lines apart: a failure branch, a gesture, a parser, a queue each start from tests, or need a row. The mods are mostly gestures, parsers and queues, so the exception covers most of the work (last clause: inference).
- **«few» against «ten hostile inputs» and «a row per hostile order»** (L1 against P2, P4).
- **L1 against the exit lines.** «Weighed» assumes codie may say no; a sealed line that names a row is not his to drop.
- **L1 against the reviewer.** Codie weighs, then a mutant that stays green comes back as a P2 defect (part B).
- **tdd's «test only at pre-agreed seams, confirmed with the user» (Q19) reaches nobody**: codie is told to skip tdd for features, and no codie session loaded it (part B).
- **«reshape it, never raise the limit» (L8) against M/AGENTS.md:19**, which gives a raise a door on dima's tick; it was used on 2026-12-02.
- **Twins forced by the mods' folder rule (P6)**: each shared rule costs a copy and a test, against «Nothing twice» (L4).

### nothing on writing tests found in

`H/CLAUDE.md`, `H/rules-lazy/`, guide-typescript, guide-react (one passing mention), crew-lead and crew-subagent (only how to run), app-author-ftr, `H/agents/helper.md`, `MP/code-review/SKILL.md`, `F/AGENTS.md` (flakes and temp dirs only), herdr-app `mods/AGENTS.md` (size cap only).

## part B · what really happens

### the size of it

- Frame, 1 to 22 Dec 2026: tests +44,655 / −15,447 lines, code +59,600 / −35,177. **Tests grew by 29,208 net, code by 24,423.** Test files: 132 added, 20 deleted (`git log --numstat`, anything under `tests/` counts as test).
- Bytes, same days: tests +3,422 / −1,185, code +21,285 / −16,924. A far lower ratio under the same root rules.
- Test files in frame: 27 (1 Oct) → 216 (1 Nov) → 415 (24 Nov) → 633 (22 Dec); lines 4,001 → 38,251 → 100,044 → 143,758.
- `x-mod-stash` alone: 2,757 passing tests at 05:44 UTC on 21 Dec, 2,927 at 06:56 UTC on 22 Dec, about 25 hours (the sixth sense's reports, T/-Users-dima-frame/fbff580e…, fe98d8d3…).
- Since 1 Dec, 324 of codie's 375 code commits (10+ code lines) add test lines; bug fixes 174 of 181.

### eight commits, and what triggered their tests

Row counts are `test(` or `it(` lines in the diff; a table row counts once. One commit can have two triggers.

- **47a52e03** (21 Dec, herdr emoji), rows +35 −2, test lines +1,301 against code +514. **Exit lines.** Four of six name tests: «one snapshot row per family», «a row each», «`bun run test` is red and names the file» (`F/.scratch/_archive/herdr-emoji/spec.md:107-109`). A rider came greenlit as «a red-first row each» (lane-plan.md:28).
- **5e3bce9a** (21 Dec, herdr messages into a running turn), rows +38 −9. **Exit lines, then the reviewer.** «each of 1–4 and 6 goes red with its part reverted» (`_archive/herdr-surfaces/spec.md:66`); round 1 at 11:08 UTC, before the land: «row gaps: swapped out, still green» (P3, three places).
- **b91308f3** (21 Dec, AFK by itself), rows +69 −38. **Exit lines, reviewer, coordinator.** «red with either lift reverted» (`_archive/herdr-small/spec.md:64`); codie to the reviewer: «Your 1, 2 and 3 are fixed, each with a row proved red»; and for tilde's extra case: «The function already did your case 2 … so it got **one test row and no code**» (T/…/d7ee9768, 13:13 UTC).
- **a1e4f1b3** (22 Dec, the stash queue), rows +15 −0, code +144. **A mess hunt fix.** «a bug is first made red by a test row … then fixed» (`_archive/itrout-messhunt/spec.md:19`), and exit 1 wants «the test row that was red before» for each finding (:76).
- **d9907c5d** (22 Dec, one sender), rows +20 −0. **The same mess hunt.** The tester card's finding 5, «neither copy has a test» (`findings/tester.md`), closed by «press-write.test.ts, four rows» (`outcome.md:108`).
- **a7341b12** (14 Dec, keep-hot catch-up), rows +12 −0. **Exit lines, through clio.** Codie had planned none for W9: «proven by the existing hot.test rows, read again, no build» (`~/.local/state/x/lanes/frm-729-keep-hot/lane-plan.md:15`). Clio answered «Add whichever rows are missing; no build if they pass» (T/…--clio/6be1a056). The commit owns up: «every new row but W9's red on the base».
- **e868dd33** (17 Dec, a still lane), rows +11 −0. **Exit lines.** Seven sealed lines each end in «a test row» or «test rows», most «red-proven» (`F/.scratch/mods-hang/spec.md:37-43`).
- **e91da750** (21 Dec, one pitcher engine), rows +36 −17, a refactor where «nothing he sees changes». **The spec.** «the rows named per slice; every row red-proved» (`_archive/herdr-pitcher/spec.md:28`, new rows listed at :124). Many rows moved with their code.

**Trigger counts, of 8:** spec or exit line 8 (two of them through a mess hunt's spec) · mess hunt 2 · reviewer's finding before landing 2 · coordinator's added case 2 · a test rule cited by the agent 0 · the agent's own habit as the named reason 0.
The habit is invisible in this count: a row nobody asked for leaves no message. Some of the 69 and 38 rows go past their exit lines, but I did not match them row by row.

### the rules are read, never cited

- Of 23 codie main sessions since 1 Dec, 19 had the text «tests are good! endless…» in context, 19 loaded guide-code, 19 used `x verify red`. **None loaded `tdd`; none loaded or read `implement` or `implement-spec`**, though how-you-work.md:22 names them.
- In the four codie sessions behind these commits, no message to anyone uses «tests last», «each weighed», «nothing twice», «earns a test» or «tautological».
- The tdd trial closed on 2026-11-24 «unproven, since its comparison never ran» (412d34dd).

### the reviewer loop only adds

- Three sixth sense sessions raised 8 or more missing or hollow rows. Examples: «mutated away, hot and herdr-state stay green … P2 — defect (**a fix with no row**)» (cad5739d, 14 Dec 10:00 UTC); «row gap: drop presses.js's `if (!isTaken) return …` and presses.test.ts stays green — P2 — defect» (fbff580e, 21 Dec); «the code is right; the missing row is…» (21 Dec, 16:14 UTC).
- Their helpers too: across 7 sessions, 38 of 86 review-like subagent reports name a missing, hollow or unproven test (a word search, so an upper bound).
- I found no message in these three sessions asking for a test to go because it is useless.
- The door does open both ways when codie declines: «Two declines were accepted: … **no row for the tick's wiring** (the live run covers it)» (cad5739d, 14 Dec 11:37 UTC).
- Mess hunts are the one stage that also cuts. iTrout's tester had 15 findings; by my reading 6 consolidate or cut and 9 want a test added or repaired.

### tests refused or deleted

- **Refused as untestable:** «my step 02 (a queued turn's gap) has no reachable failure … a ms-wide window no test can hit, so I dropped it» (codie, 14 Dec 08:41 UTC).
- **Dropped as hollow:** «a test for it passed even with the fix removed. I dropped that test» (93c7b7f8, 1 Dec 15:26 UTC). The red proof caught it.
- **Swapped as hollow, bytes:** «a hollow test row swapped for a corrupt-index one» (6a1a338a, 22 Dec 11:36 UTC).
- **Cut as duplicates:** a996a4f6 (22 Dec), test lines +955 −1,645, yet rows +29 −28: «the shelf watch is proven once»; «20 rows fewer» on the pitcher's hold; 72 rows that ran real stat and git for a proven rule went to a small table (`itrout-messhunt/outcome.md:116-120`).
- **Shared worlds, not fewer proofs:** dfdb6837 (22 Dec), +479 −687, a store hand-written in 20 files becomes one.
- **Gone with their code:** cf482812 (22 Dec) +22 −340 «the dead code … goes, tests with it»; 48294130 (11 Dec) −432; f95901ac (21 Dec) −244.
- The cut in a996a4f6 came from a sealed spec line, «**tests go down**: a rule proven in several parts keeps its full table once» (`itrout-messhunt/spec.md:49`). It is the only spec of those I opened that asks for fewer tests. It cut 690 lines net; the row count stayed level.

## part C · «without that encouragement you probably wouldn't write the tests, right?»

**Verdict (inference): you would get fewer, not none, and deleting «tests are good!» would change almost nothing. The pressure sits in the exit lines and the reviewer.**

Evidence that the encouraging line is not the engine:
- «tests are good!» was in the root file by 24 Aug 2026 (2b8d891c), and «what earns a test» by 11 Sep. In 16 to 30 Sep only **44 of 155** code commits carried tests, about 1 test line per 9 code lines.
- The codie and verifier contracts landed on 27 Sep (e89f2d0e). In 1 to 15 Oct it was **337 of 366** commits, about 3 test lines per 4 code lines. It has stayed at 86 to 89 % of commits since.
- So the same sentence stood on both sides of a jump from 28 % to 92 %. What changed was the workflow around it. This is timing, not proof: the kind of work and the volume changed in the same weeks, and models may have too.
- «few, each weighed» (24 Nov) did not bring it down: 86 % of code commits before (880 of 1,024), 89 % after (595 of 667); test lines per code line 0.92, then 0.94.

Evidence that some tests would come anyway:
- 28 % of commits carried tests in late September, before codie and the verifier existed as roles. That period still had the encouraging line, so the true zero-encouragement rate is unknown.
- inference: for a bug or a parser an agent writes a test unprompted, since it is the cheapest way to show the work is done. For a visual change or a refactor it mostly would not.

What follows (inference):
- **A useless test here is rarely blind slop.** Most are red-proven and tied to a sealed line. The waste is narrower: rows for behaviour that already worked (the starry row, W9's rows), the same rule proven in several parts, and rows for a mutant whose failure Dima would never meet.
- **The system has one-way valves.** A missing test costs codie a review round; a surplus test costs nobody anything until the Mac is full.
- **Where a change would bite,** in order: the exit-line rules (say when a line needs a row, and when a shot or a live run is enough); the sixth sense's adequacy step (a surplus or duplicate row is a finding too, and a green mutant is one only if the failure would reach Dima); a «tests go down» line in refactor specs. The wording of code.md:48 comes last.

## not checked

- the zero-encouragement case itself: no run with the rules removed exists; it needs an A/B on one ticket
- which rows of each commit go beyond their exit line: no row-by-row match was made
- the codies' private reasoning: only their messages, commands and tool calls were read
- the refusal search covers messages by phrase in frame and bytes sessions since 1 Dec (25 files hit); a silent delete, or one worded another way, is missed
- how many existing tests are useless today, and what each costs in cpu
- bytes commits: only totals and one session line, none of the eight is from bytes
- whether models or their settings changed at the late-September jump
- the P, Q and L counts are my sorting: a line that both pushes and limits (code.md:48, how-you-work.md:21) is listed on both sides, and close twins share one number

<!-- end -->
