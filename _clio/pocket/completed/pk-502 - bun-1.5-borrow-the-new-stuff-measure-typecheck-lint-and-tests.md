---
id: PK-502
title: 'bun 1.5: borrow the new stuff, measure typecheck, lint and tests'
status: done
assignee: []
created_date: '2026-12-19T14:08:01Z'
updated_date: '2026-12-23T18:03:26Z'
field_updated_at:
  status: '2026-12-23T18:03:07.287Z'
  content: '2026-12-23T18:03:26.012Z'
labels:
  - s
dependencies: []
priority: now
type: task
ordinal: 5100
workflow_history:
  - at: '2026-12-23T18:03:07Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-502:W1 (2026-12-19 16:07, dima): Bun 1.5 was released recently and seems to have lots of updates. Read the video through the YouTube transcript skill in transit mode: https://youtu.be/pDpmOVHI0ls. I'm interested in borrowing nearly all of the new stuff.
PK-502:W2 (2026-12-19 16:07, dima): Type checking: 1.5 introduces it, it claims to be faster than TypeScript, and it changes how we do stuff. I want a weighted decision on this one, and I think we should measure first.
PK-502:W3 (2026-12-19 16:07, dima): Linter and formatter: I have an old plan to move from Biome to oxlint for both. I've wanted to get rid of Biome for a long time because it's clunky. Its good side is that it's quick, much more performant and prettier than ESLint, but that is its only strong side; the rules themselves are clunky.
PK-502:W4 (2026-12-19 16:07, dima): I don't really like the Ultracite linter plugin either. Turning rules on is a nice idea, but in reality it produces lots of noise, and I have lots of its rules suppressed. Biome also has its own strange syntax that I don't like.
PK-502:W5 (2026-12-19 16:07, dima): I started with Biome because it was mature while oxlint was still in early stages. Now oxlint seems much more mature: past the release candidate and stable, I assume. I didn't check; it should be verified.
PK-502:W6 (2026-12-19 16:07, dima): I was almost ready to solve this, but Bun changes it: if Bun can lint and format too, it is another viable candidate to replace Biome. Having everything solved by Bun means one less tool: Biome goes away and oxlint doesn't get installed.
PK-502:W7 (2026-12-19 16:07, dima): This is another decision point to solve. I think we need at least a deep research on all the linting tools out there, comparing Bun with oxlint, and the state oxlint is in now.
PK-502:W8 (2026-12-19 16:07, dima): The catch: Bun's linting only arrived in 1.5, just released, so I assume there won't be enough evidence yet. This research should probably be postponed by 1 or 2 weeks.
PK-502:W9 (2026-12-19 16:07, dima): For the other parts: go through the video, parse all the updates on all sides, and propose a comprehensive borrowing plan to adopt all the new stuff in 1.5. We groom and tweak our flows based on what it brought.
PK-502:W10 (2026-12-19 16:07, dima): Tests: the update claims Bun's testing is now faster and uses less memory than Vitest. Measure and evaluate whether we can move our tests to Bun; that would mean one less tool as well.
PK-502:W11 (2026-12-19 16:07, dima): Start by going through the video and propose a few points you can take care of right now that aren't tricky. Type checking, linting and formatting, and tests need measurement and research, so they go later, especially with so little weekly left today.
PK-502:W12 (2026-12-19 16:07, dima): Propose what we could borrow and what positive gains we get from it, as the nearest, easier actions.
PK-502:W13 (2026-12-19 16:07, dima): You have about 2 % weekly left. In any case fold a pocket item about Bun 1.5 with everything I've talked about. If you reach 100 % earlier, just stop, and we proceed with this update somewhere next week.

16:15 clio's read of the video (transit, trashed) and https://bun.com/1.5 (sections read, not the whole changelog). release bun-v1.5.0, 18 Dec 22:02 UTC; our 3-day age gate opens 21 Dec 23:02 local. we run 1.4.5
first, easy: (1) upgrade frame and bytes to 1.5 (brew, `toolchain:sync`, both lockfiles, CI reads packageManager); it carries security fixes to bun install, run, fetch. (2) sweep our traps: a top-level await that can't settle exits 13; runtime error texts reworded; gzip bytes and `bun pm pack` hashes differ; process.version reads v26; `bun run --filter` prints all output, `--elide-lines` shortens; `bun run check` still runs our own script. (3) `bun install --offline` + `bun pm cache pack` for CI runners; a cache hit measured first. (4) `--cpu-prof`, `--files-from` only with a bun test move. (5) `Bun.diff`, `Bun.archive` zip: only where they replace a package of ours, not searched yet
measure, 1–2 weeks: typecheck: `bun check` against tsc 7.0.2 (we are on the Go tsc already, so «up to 6x» may shrink; vendor numbers, baseline not named as ours): time, memory, same errors, frame and bytes
tests: frame has 355 vitest test files, already on bun's runtime (`bun --bun x vitest`); `bun test` reads no vitest.config (options move to bunfig). vendor number 11.3 s against 45.3 s was vitest 3.2.7, ours is 5.1.2. bytes uses vitest browser mode (@vitest/browser-playwright), which `bun test` does not support: bytes can't move whole, so frame first
lint + format: `bun lint` takes rules from oxlint and reads an oxlint or ESLint config, `bun fmt` builds on oxfmt: choosing the oxlint config first keeps both doors open. the old ticket is BYT-38 (MVP-test oxc stack as Biome replacement), W3–W8 join it at the promotion. oxlint's state not checked
later idea, never now: `bun compile` (ahead-of-time) for our hot scripts and hooks; type errors fail the build, macros don't work
order: upgrade Tue 22 Dec → typecheck measure → tests measure in frame → lint research from 2 Jan

PK-502:W14 (2026-12-19 16:22, dima): CI installs: I think installs can be faster on CI if set up properly. Peek into some recent CI runs and see how much time the install step took. I assume everything is much slower on CI, so an install can take a minute or two or more, while an install from my cache takes seconds. Worth peeking into.
PK-502:W15 (2026-12-19 16:22, dima): Tests: the bytes browser part changes things slightly, but still go and measure when we install it. Browser support is to be double-checked too, maybe Bun supports it after the release: test it, or figure out a way to test in a browser when you get there.
PK-502:W16 (2026-12-19 16:22, dima): If the config is shared between Bun and oxlint, then once we leave Biome we can use oxlint, bun lint and bun fmt interchangeably with one single config, right? ❓ If so, it's good news, and we can prioritize moving off Biome to any of these, but as the last step of the one Bun 1.5 ticket.
PK-502:W17 (2026-12-19 16:22, dima): When we get to the linter and formatter, your part is a full-scale research on all the top-tier linting and formatting tools out there, with the freshest data on their state and performance. From what I know: Biome, oxlint, and now Bun with 1.5.
PK-502:W18 (2026-12-19 16:22, dima): Gather as much data as possible about every tool and report from public info, public tests and benchmarks included. Apart from raw numbers, look for user experience and user satisfaction, specifically Biome versus oxlint, and Bun 1.5 if there is any data.
PK-502:W19 (2026-12-19 16:22, dima): Why: my own take is that Biome is not the prettiest tool and has some flaws, so I want to know about the UX and the DX too. If Bun and oxlint can share a single config, that is nearly the best case.
PK-502:W20 (2026-12-19 16:22, dima): Research the maturity of oxlint and Biome and compare them, and compare the roadmaps of all the tools. What are the predictions for Biome, oxlint and Bun as linter and formatter? ❓ Which would be the headliner for all of this, Bun or oxlint? ❓
PK-502:W21 (2026-12-19 16:22, dima): Look for complementary info too: from what I know, Biome is sponsored by Vercel. Who sponsors oxlint? ❓
PK-502:W22 (2026-12-19 16:22, dima): I want the full picture, because a linter gets set up, parked and used all the time: a helper tool, but a very important one. Do it well and very carefully, with a weighted decision; I don't want to revise this topic often. Set it up once, set it up well, and it works beside what we do.
PK-502:W23 (2026-12-19 16:22, dima): bun compile is interesting and worth a probe and a measure. It goes as the step before the very last one in the Bun 1.5 ticket: a probe and test drive, whether we can borrow it to improve our flows; the linter and formatter go after it. Its exit criterion: it must actually help us with positive gains; if it doesn't, we don't adopt it.
PK-502:W24 (2026-12-19 16:22, dima): go. Are you sure you can't install 1.5 right now, ahead of time, in a force mode or similar, so you could do some initial stuff today? ❓ I have lots of stuff to drop on you about chords, but all of it is less important than this ticket.

16:40 first measures, bun 1.5.0 unpacked beside ours (checksum ok), nothing installed; scripts in ~/frame/.scratch/bun-1.5/, the Mac at load 5–14
typecheck, second and third runs: frame 397 files: tsc 0.25 s, 372 MB → bun check 0.05 s, 160 MB. speak 0.29 → 0.07 s, 390 → 186 MB. chords 0.14 → 0.04 s, 257 → 143 MB. trophy-sys two projects 0.42 → 0.07 s. a file with 12 planted errors: the same 12 codes from both. next typegen && tsc (one app) not tried
📌 trap: `bun check` in frame runs our own «check» script (biome --write); the type checker needs `--no-script` or the script renamed
tests, frame: herdr mods, 160 files, 2,795 tests, all pass on both: vitest 4.05 s, 10.6 s user → bun 3.28 s, 3.8 s user. the whole suite, 364 files, 6,592 tests: vitest 43.3 and 38.3 s, bun 48.0 and 47.9 s (`--isolate=modules` 48.4 s), so bun is slower there; the one red row is my temp dir's name in the probe preload, not bun. needs a 20-line preload (the herdr shared files, X_TEST, TMPDIR) and `./` before dot dirs. memory not compared: time -l reads one process, not the sum
why the whole suite is slower: not known; most of its time is system time (103–106 s on both), so spawned processes, an inference
CI installs: bytes main job 8, 9 and 13 s of 27, 64 and 58 s; its chromium install 17–19 s is the bigger one; the per-app clean installs 2–4 s; frame's install under 4 s. so a packed cache saves a few seconds at most; caching chromium saves more
shared config (the 1.5 post): `bun lint` reads .oxlintrc.json and behaves like oxlint; `bun fmt` takes an oxfmt or Prettier config. so one lint config and one format config, each shared by both tools: two files, not one. no language server in bun lint yet
browser tests (the 1.5 post): «We don't support browser mode … yet»
his order: upgrade → CI installs → typecheck → tests → browser tests → bun compile probe (adopt only on a real gain) → the full lint/format research, then leave Biome

PK-502:W25 (2026-12-19 16:34, dima): Tests: Bun not being faster on the whole suite needs further investigation. The claim is that Bun is faster, so I'd like to know why it isn't here.
PK-502:W26 (2026-12-19 16:34, dima): Can you still switch to 1.5 now? ❓ I think there is no need to wait 3 days: swap the package version right now, and we roll back if something goes off.
PK-502:W27 (2026-12-19 16:34, dima): CI: still probe whether caching makes the installs faster, and fix the browser download as well.
PK-502:W28 (2026-12-19 16:34, dima): On CI failing unseen while I was told you were tail-free: fix.
PK-502:W29 (2026-12-19 16:34, dima): I have no chords asks right now; proceed with Bun instead.

second round, 19 Dec afternoon. 1.5.0 is live: brew, frame f2a1c24e, bytes 6226f864, ci green in both, no bytes app redeployed. rollback: `brew` keeps 1.4.5 in the Cellar, then packageManager back. @types/bun 1.5: spawnSync's exitCode may be null (one fix). `toolchain:sync` under 1.5 reorders package.json's root keys, bytes' shape check refuses it: put the order back by hand, or fix the sync
ci, for PK-502:W27: a packed bun cache probed on 3 runners each: restore + unpack + offline install 14–19 s, plain `bun ci` 7–13 s: slower, not adopted. chromium: `--only-shell` without `--with-deps` 3–4 s against 15–32 s, the browser tests green on it: adopted in bytes 814814f6; its own browser step has not run on main yet (nothing affected)
the hidden red, for PK-502:W28: check-tails.ts reads ci and deploys, the mini boot arms the ci watch
tests, for PK-502:W25: why bun was not faster on the whole frame suite, two causes, both proven by a rerun: (1) `bun --bun x vitest` swaps every child `node` for bun (7 ms a start), `bun test` runs the real node (46 ms), even with --bun; many of our tests start scripts by `node`: siesta-checks 28.7 s against 5.1 s. swapped by PATH, user cpu fell 134 → 78 s. (2) bun takes files in its own order, so the 35.7 s file (gate-queue-order) starts late; `--timings` fixes it. both fixed: bun 36.4 and 37.7 s, cpu 176 s; vitest 38.3–39.4 s, cpu 203–211 s. so about the same wall, about 15 % less cpu. the floor for both is that one 35.7 s file: splitting it is worth more than the runner
📌 the children then run bun, not node, as under vitest today: those scripts are never tested on the node they run on live
open for dima: switch frame's typecheck to `bun check --no-script`; tests stay on vitest until the slow file is split, then race again
left: typecheck switch, slow file split, browser tests with bun (not supported yet), bun compile probe, lint research last

19 Dec 16:55 the typecheck switch is on dima's orbit

PK-502:W30 (2026-12-19 17:03, dima): On bun test using the real Node: strange. Why does Bun use Node under the hood and not Bun? ❓ Are you sure you've wired everything up correctly? ❓ It makes no sense that Vitest uses Bun for tests but Bun uses Node. Why is it like this? Verify your approach with the docs and a light web search, using the web search tool.
PK-502:W31 (2026-12-19 17:03, dima): 15 % less processor work is a large gain, especially given our earlier trouble with CPU roasting, so proceed with this investigation. Measure properly; I want the real numbers. If the CPU saving is that large, we can freely move to Bun: slightly faster and much less CPU is a good thing.
PK-502:W32 (2026-12-19 17:03, dima): On the CI failure missed: can you fix this so it doesn't happen in the future? ❓ I assume the mini boot should start the CI watch too.
PK-502:W33 (2026-12-19 17:03, dima): Go with everything (the typecheck switch ticked), measure properly, and tell me the numbers on each step.

third round, 19 Dec 17:04–17:26
typecheck switched in frame (his tick): `typecheck` 1.24 → 0.28 s, cpu 3.2 → 1.1 s; `mods:typecheck` 1.42 → 0.43 s, cpu 4.6 → 2.1 s; herdr's part 0.84 → 0.18 s. each door red on a planted error. typescript stays until 2 Jan, then bytes
the slow file: gate-queue-order 35.5 → 17 s, its sibling 20 → 6 s, the tests wait side by side; the longest file now is test-vm-go-leg, 27 s
whole suite, five alternating rounds each, medians, 6,594 tests, the Mac at load 15–29 (the rounds' own): vitest 33.8 s wall, 208 s cpu; plain `bun test` (real node for child scripts) 37.8 s, 242 s; `bun test` with node swapped for bun, as our vitest run does: 32.3 s, 180 s. so −14 % cpu, −5 % wall, only with the swap
📌 one bun round of five had 1 red test, name not kept, and one took 43.6 s: a flake to find before any move; vitest had none in ten
for PK-502:W30, why node: bun's docs (bunfig `run.bun`, `--bun`): bun runs a script's own `node` with the real node unless `--bun` or `run.bun = true` puts a `node` alias first on PATH. our vitest command carries `--bun`; `bun test` has no alias of its own, and `bun --bun test` adds none (probed). the door that works: `bun --bun x --no-install bash -c 'bun test …'`; `bun --bun run bash` does not (probed). so both were wired as their docs say, they were not compared alike
what a move needs, a codie chunk: the commit gate runs `vitest related` with our own running reporter (script/test-commit.sh), turbo's tasks run vitest (script/turbo-vitest.ts), ci and `x verify red` too; `bun test --changed` and `--timings` are the stand-ins, not probed; the herdr preload becomes a real file; the flake first

PK-502:W34 (2026-12-19 17:26, dima): How is the probing going, and why does it take so long? ❓

PK-502:W35 (2026-12-19 17:33, dima): In the new race Bun uses Bun for the tests and everything else, and no Node is involved any more, right? ❓ That was for probing; what about the real Bun in the future: will it use Node, or is that fixed? ❓ I don't want any Node involvement.
PK-502:W36 (2026-12-19 17:33, dima): This is a subtle place for a major flaw: if something silently uses Node at some point, it throws away the whole idea and makes everything much slower for nothing. This silent Node mode is really not a good one.
PK-502:W37 (2026-12-19 17:33, dima): How do we set it up properly? ❓ Is Node used by default? ❓ That doesn't look good. Why can't Bun use Bun by default? ❓ Are you sure you set up all the configs properly? ❓ The whole idea of Bun is to replace Node, so why would it use Node? ❓
PK-502:W38 (2026-12-19 17:33, dima): Moving frame's tests to Bun: yes, shape the ticket, to be done after herdr's itrout and before the cc mods part, so the cc mods are built with the new shiny Bun.
PK-502:W39 (2026-12-19 17:33, dima): When you've shaped the ticket, what else can you do on your side today? ❓

19 Dec 17:35 PK-502:W35–W37 answered: bun runs a child `node` with the real one unless told, by design, so old scripts keep working; frame's bunfig now has run.bun = true (it was false, set by the 30 Nov pnpm move), pushed. 📌 it does not reach a bare `bun test`, only one started by `bun run <script>` (probed); FRM-763 holds the guard test. bytes keeps node: next.js and vercel run on it, his call later

PK-502:W40 (2026-12-19 17:36, dima): After all the optimizations I expected the push to be faster. Why is it so slow? ❓
19 Dec 17:45 run.bun went back to false: bun's stand-in has no `node --version`, the push check refused (d1c13da2). push walls today: 32 s, 63 s and 70 s when the go or gate scripts' tests run; the biggest part is x's go suite, 53–58 s, not vitest. FRM-763 carries both traps

PK-502:W41 (2026-12-19 17:28, dima): Your background process has been running for 25 minutes, so I moved it to the background. Tell me what's happening there: is it hung or what? ❓
push walls from the log, correcting the line above: the test part takes 17–18 s when only scripts change, 74 and 86 s when x's go suite and the gate scripts' tests run too (go alone 53–58 s)

PK-502:W42 (2026-12-19 17:43, dima): On the ticket's plan for Node: the solution smells. I don't want any workaround to make Bun use Bun and not Node. I asked you to verify with the sources and look up on the internet how to set it up properly.
PK-502:W43 (2026-12-19 17:43, dima): It should work the other way around: Bun uses Bun by default everywhere, and Node only when asked. That's why I'm doubting your solution.
PK-502:W44 (2026-12-19 17:43, dima): Go write the spec for the tests ticket, so codie can start it right after herdr.
PK-502:W45 (2026-12-19 17:44, dima): Do the spec, then peek into the final parts of Bun 1.5 and propose what you could do on the Bun side that isn't gated by the tricky last parts needing research: the linter, the formatter and bun compile. If nothing is doable there, do the evergreen planned for Wednesday right now, ahead of time.
PK-502:W46 (2026-12-19 17:45, dima): Print a short list of what you extracted from the Bun video and the actual changelog: short, easy-to-read action items, checkmarked, showing what is already done and what is left from the Bun 1.5 borrows and adoptions.

19 Dec 17:45 for PK-502:W42–W43, read in bun's docs (bunfig `run.bun`, the runtime page) and probed on 1.5.0: bun never picks node by itself. a file, a script and a child that say `bun` run bun; node runs only where a command or a shebang says `node`, and ours do (9 package scripts, clio's hooks, 4 shell files, lefthook, 28 ts files). so the fix is our own commands saying `bun`, no alias; `run.bun = true` is bun's documented switch for third-party launchers with a node shebang. the alias never reaches a `bun test` child, `bun --bun test` included. start cost: node 40 ms, bun under 10; siesta-gate 70 → 10 ms, prompt-raw-save 100 → 20 ms, both run on each prompt. `bun test --changed` picks related tests, staged files too (probed, a two-test repo)

19 Dec 17:50 the clock of W45 is 17:44, of W46 17:45, and the Node note is 17:45: the stamps above were guessed. spec written: ~/frame/.scratch/bun-tests/spec.md, FRM-763 signed again

PK-502:W47 (2026-12-19 17:53, dima): The Node cleanup of our own commands goes to codie with everything else. Don't waste your own critiques and effort on it; codie does all the replacements.
PK-502:W48 (2026-12-19 17:53, dima): So commands that say bun are the cleaner and more appropriate solution, and in the future there will be no subtle silent Node, right? ❓
PK-502:W49 (2026-12-19 17:53, dima): The same should be done in bytes and everywhere else, in Firelink and Lookout, in all places in my system, so no Node at all.
PK-502:W50 (2026-12-19 17:53, dima): Maybe we can move everything right away, bytes included, and keep 2 Jan as the date to measure and review whether we had any issues.
PK-502:W51 (2026-12-19 17:53, dima): Postpone everything about Bun until Monday. On Monday codie starts as planned on herdr's itrout, finishes it, then solves Bun fully, then moves to the cc mods area.
PK-502:W52 (2026-12-19 17:53, dima): On Monday, right after the boot, the first action point is the Bun research, you and me together, to unblock the gated parts: the browser tests, bun compile, and everything about linting and formatting I asked for. By the time codie switches to Bun he has a groomed scope to codify.
PK-502:W53 (2026-12-19 17:53, dima): I suppose you folded all my wishes about the linter and formatter, from yesterday and from today. ❓
PK-502:W54 (2026-12-19 17:53, dima): Now do evergreen as usual instead. If you stop at 100 % and can't finish, it's fine: I do it on Wednesday instead.

PK-502:W55 (2026-12-19 18:06, dima): On Apollo Server 6 and GraphQL 17 in Space Explorer: yes, let's do this, but only at the point where codie touches bytes anyway, when he moves bytes to Bun's type checking. He does the Space Explorer, Apollo and GraphQL parts at once then, so he doesn't hop back and forth between frame and bytes too many times.
PK-502:W56 (2026-12-19 18:09, dima): On trying the streaming there: no need. Space Explorer is just a small pet app and doesn't warrant that effort. Just upgrade to the latest versions and that's it.

PK-502:W57 (2026-12-21 07:03, dima): Summon the herdr lane as part of your boot and let it move right away. I'm AFK for ~10–15 minutes and read your boot reply when I'm back.
PK-502:W58 (2026-12-21 07:03, dima): Propose what to solve and in what order.
PK-502:W59 (2026-12-21 07:03, dima): The important one is the Bun 1.5 research we planned to do before the herdr lane moves to the Bun part, after its itrout v2 part. See what's on your side and propose what to do before the research, or open with it.
PK-502:W60 (2026-12-21 07:03, dima): Remind me what else is left on the Bun 1.5 side to fully adopt all the parts we planned and discussed before. A previous research file should be parked somewhere, and you can refresh your knowledge from the release notes.
PK-502:W61 (2026-12-21 07:03, dima): It's a big update with lots of neat stuff, so let's seek the parts to borrow and adopt properly. The previous borrows and adoptions already showed very good gains, so let's see what else we can improve in our stuff.

PK-502:W62 (2026-12-21 07:44, dima): Bun compile and leaving Biome: are these two parts to research? ❓
PK-502:W63 (2026-12-21 07:44, dima): As for the linter, I remember telling you a long list of my wishes, why I want to go away from Biome, and asking you to research certain specific topics. I suppose you folded all of them into the ticket. Confirm this. ❓
PK-502:W64 (2026-12-21 07:44, dima): Linters and formatters are a very important topic to evaluate, compare and pick from: Biome, oxlint, or do everything with Bun instead. I'm very interested in whether Bun would solve the linting and formatting problem. It would be nice.
PK-502:W65 (2026-12-21 07:44, dima): Bun compile is a fully new thing for me, and I don't know if it will land or not. I suppose this is also a topic for research, right? ❓
PK-502:W66 (2026-12-21 07:44, dima): The researcher should do both sides: analyze our system on the file system and do web searches as well. He then maps the data from the internet over our system and proposes his verdict: will compile help us or not?
PK-502:W67 (2026-12-21 07:44, dima): Browser tests are also a topic for research: find out or confirm when browser support for tests in Bun will be present. If it's truly not working currently, maybe there are announcements for the nearest or future releases.
PK-502:W68 (2026-12-21 07:44, dima): On the first bun compile tries: interesting info. I'd like some test that shows when and where Bun compile shines.
PK-502:W69 (2026-12-21 07:44, dima): I'd like a researcher to scan my system and find which places on my file system would bring positive gains out of Bun compile. I want to figure out its appropriate usages: when it makes sense and when it doesn't, so we understand when it is dead weight and when it is useful.
PK-502:W70 (2026-12-21 07:44, dima): When the research lands, make sure you print me a pretty report about everything I'm interested in and curious about, in detail.
PK-502:W71 (2026-12-21 07:44, dima): Subagents: let's have no cap. The processor was roasted by tests before, but because of an improperly set up testing system and poorly written tests, not because of a large number of threads. I think we shouldn't cap the maximum number of agents.
PK-502:W72 (2026-12-21 07:44, dima): Instead we should pay more attention to appropriate ways to write tests, with scalability and a lot of parallel runs in mind.
PK-502:W73 (2026-12-21 07:44, dima): So, what could you do now? Start the research? ❓

moved: PK-502:W3 → BYT-38:W4, PK-502:W4 → BYT-38:W5, PK-502:W5 → BYT-38:W6, PK-502:W6 → BYT-38:W7, PK-502:W7 → BYT-38:W8, PK-502:W8 → BYT-38:W9, PK-502:W16 → BYT-38:W10, PK-502:W17 → BYT-38:W11, PK-502:W18 → BYT-38:W12, PK-502:W19 → BYT-38:W13, PK-502:W20 → BYT-38:W14, PK-502:W21 → BYT-38:W15, PK-502:W22 → BYT-38:W16, PK-502:W64 → BYT-38:W17

PK-502:W74 (2026-12-21 07:57, dima, o4 steer): Your ideas on tests are sound, but our earlier CPU roasting problems were pretty intricate. We spent a lot of time investigating them and fixing them, and I can't recall precisely what the reason was. In my memory it was some tricky details, like the tests spawning a lot of processes, and lots of redundant tests as well.
PK-502:W75 (2026-12-21 07:57, dima, o4 steer): Adding this to the code guide is a good idea, but I want the lines that truly make sense for the problems we had, and a steer that prevents creating such problems again. They shouldn't be added blindly, but based on the actual CPU roasting and bottleneck problems we had and the solutions we made.
PK-502:W76 (2026-12-21 07:57, dima, o4 steer): Then merge the corrections into your code guide proposal and repropose it.

21 Dec 07:44 restarted on Bun 1.5 (his o1 tick), measure on 22 Dec with ps -o etime,time,rss: the chords page (com.dima.x-monitor-hotkey-live), Shepherdr (dev.shepherdr.service), the stats collector (com.dima.x-cc-otel); on 1.4.5 they took 35:15, 21:49 and 0:49 of cpu over 3 days 20 h
21 Dec the researches: docs/research-log/2026-12-21-bun.md (leave Biome for the oxc config) and 2026-12-21-bun-2.md (bun compile: no, not now); full results in ~/frame/.scratch/bun-1.5/r2/; bun compile W23 and W65–W69 answered, browser tests W15 and W67 answered: not in 1.5, no date

PK-502:W77 (2026-12-21 08:27, dima): So the verdict is that bun compile is not compatible with what I have currently, right? So we don't use it for now, until we have some surface that gets positive gains out of it? ❓ (answered in the thread: right, not worth it rather than incompatible)

22 Dec 07:24 measured after 23 h 40 min on Bun 1.5.0, cpu per day before → after: the chords page 9:12 → 10:03, Shepherdr 5:41 → 4:24, the stats collector 0:13 → 0:18; memory now 156, 82 and 40 MB, none measured before. one day against almost four, so no clear change; next look with him on 2 Jan (W50)

close: 23 Dec, his tick 20:02. Bun 1.5 is in: FRM-763, FRM-766, BYT-137 done; lint words live in BYT-38; W50 is the reminder of 2 Jan, bun lint the one of 20 Jan

close: PK-502:W1–W2 done, PK-502:W3–W8 moved to BYT-38, PK-502:W9–W15 done or measured in the notes, PK-502:W16–W22 moved to BYT-38, PK-502:W23–W49 done or answered, PK-502:W50 moved to the reminder of 2 Jan, PK-502:W51–W63 done, PK-502:W64 moved to BYT-38, PK-502:W65–W77 done or answered
<!-- SECTION:NOTES:END -->
