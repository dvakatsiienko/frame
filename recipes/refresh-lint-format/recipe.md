---
kind: refresh
owner: coordinator
artifacts:
  - docs/research/lint-format.md
script: none
draft: true
---

# refresh-lint-format

keeps the fleet's linter and formatter choice true: oxlint + oxfmt, our pick, ESLint + Prettier, and Bun's own `bun lint` and `bun fmt`. born 2026-12-21 from BYT-38.

## the want

dima, 2026-12-21, on why this is a recipe:

> My asks about linting and formatters are wide, deep and universal; they cover nearly every important question about linting and formatting, across the most visible tools. In about a month, rerun the recipe instead of holding my asks by hand.

dima, 2026-12-19 and 2026-12-21, the asks themselves (BYT-38:W4–W17):

> A full-scale research on all the top-tier linting and formatting tools out there, with the freshest data on their state and performance. Gather as much as possible about every tool, public tests and benchmarks included. Apart from raw numbers, look for user experience and user satisfaction. A linter gets set up, parked and used all the time: a helper tool, but a very important one. Do it well, with a weighted decision; I don't want to revise this topic often.

his standing calls:
- no Ultracite and nothing like it: a clean setup, only rules truly useful for our system (2026-12-21)
- aligned object values stay a must (2026-12-21)
- losing CSS checks, SVG formatting and the single command is no big deal; he expects oxc to add them (2026-12-21)
- a careless migration is not allowed; the config is reviewed with him, never swept in (2026-12-21)

## the run

- suggest a run when: about a month after a `bun lint` release that matters (first: 2027-01-20), oxfmt 1.0, or oxlint's plugin api leaving alpha

1. **shape**: `clio:shape-recipe` step 0, the grill. done: his word on the round. (open)
2. **research** — the brief from `bun run recipe:brief refresh-lint-format`; `bun run research:lanes <brief> <out>` + the `researcher` agent on the same brief, the local-file vectors to the researcher alone. done: every lane returned or marked failed. (script)
3. **distill** — into the artifact below. done: read and touched, or named «unchanged». (open)
4. **log** — the line in `log.md`. done: the line is there. (template)

## vectors

papers: no — it picks a linter and a formatter

### research
- `bun lint` and `bun fmt` a month in: who moved, who moved back, open bugs, what Hacker News, Reddit and GitHub say
- state and maturity of each tool: versions, 1.0 or not, release pace, breaking changes
- speed on public benchmarks, the vendor's own numbers apart from independent ones
- how each feels to use: noise, config, messages, autofix safety, editor support in Cursor, user satisfaction
- rules: React, JSX, hooks, React Compiler, Next.js, Tailwind, type-aware, CSS, custom plugins
- roadmaps and predictions: who leads in a year, and who pays for each tool
- one config shared by oxlint, `bun lint` and `bun fmt`: still true, and on which versions
- good starter configs worth reviewing, never adopted whole

### analysis
- a live try on copies of frame and bytes: findings, time, reformat size per tool
- dima's spacing and alignment rules through formatter then fix: still the same bytes in both tools, still settled by round 2
- what the current linter cost us since the last run: suppressions, blocked commits, flawlog lines

## artifacts

- `docs/research/lint-format.md` — the comparison and the map of dima's old rules; the distill replaces stale numbers in place and keeps the map

## findings

- the checklist each print carries: stay or switch, and why · `bun lint` ready or not · dima's look still holds · one rule worth adding, or «none» · what we would lose
