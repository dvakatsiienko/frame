---
id: PK-502
title: 'bun 1.5: borrow the new stuff, measure typecheck, lint and tests'
status: open
assignee: []
created_date: '2026-12-19T14:08:01Z'
updated_date: '2026-12-19T14:09:15Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 24000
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
<!-- SECTION:NOTES:END -->
