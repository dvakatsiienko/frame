---
kind: refresh
owner: [codie, coordinator]
artifacts:
  - docs/knowledge/monorepo.md
  - ~/projects/bytes/AGENTS.md
script: none
groomed: 2026-12-10 (dima)
was: [refresh-branch-monorepo]
---

# refresh-monorepo

keeps the fleet operating a monorepo efficiently with agents: the baseline every bytes codie reads, the expanded monorepo knowledge, and the wins that land each run, sharpened against turborepo. born 2026-10-05.

## the want

> i want the fleet to operate a monorepo efficiently and use most features of the monorepo and turborepo to get the most gains. i think turborepo scripts and workflows can be especially useful to you, because you are a coordinator — my inference; we'll see more closely as we get to the monorepo. (2026-10-13)

> this recipe is only for improving your overall knowledge of efficient monorepo operations with agents. sharpen it against turborepo, because we use it. (2026-10-13)

> since we plan the move to bytes and your folder will most likely migrate there, everyone should have a baseline knowledge of how to operate a monorepo efficiently with agents: that goes in the agents doc, the expanded part in the knowledge folder. we refine how much it holds as we move closer to bytes. (2026-10-13)

> refresh incrementally, as we find new best practices and tips and tricks. (2026-10-13)

> how to use a monorepo and turborepo efficiently with agents? power-usage recipes, tips and tricks, best practices? pitfalls? things NOT to do? easy things to do for the most gain? (2026-10-05)

> we use turborepo — why don't we exploit it? … it's actually an orchestration tool! why don't you befriend turborepo? (the big prompt, T5, ~2026-10-01)

> the main point why i want turbo in frame is to actually get gains from it, not just connect it as dead weight: it must be useful or go away. more specifically, my idea is that you, as a coordinator, would use turbo a lot, since you have lots of knobs and scripts. so the research should also investigate what we have in frame and propose the best candidates to turbo-ify, based on the freshest knowledge of turbo's capabilities, so we already know what and how to move to turbo, and use it from day one. (2026-12-10)

his standing calls: turbo's want is a + b (the task graph and cache for gates; fleet scripts as a graph), the clock stays `launchd`.

## the run

- a run's gains never stay parked: each small win lands in the run itself; a bigger one becomes a dated pocket item, never only a ticket line; the print names what landed
- each bytes codie lane proposes this recipe's vector changes at its end (the codie thread)
- suggest a run when: a turbo minor ships

1. **shape**: `clio:shape-recipe` step 0, the grill. done: his word on the round. (open)
2. **research** — the brief from `bun run recipe:brief refresh-monorepo`; `bun run research:lanes <brief> <out>` + an opus source lane (turbo docs + bytes, measured). done: every lane returned or marked failed. (script)
3. **distill** — the baseline into bytes' `AGENTS.md` (short, every codie reads it), the rest into `docs/knowledge/monorepo.md`; raw lane output stays in `last/` until the next run's distill. done: both read and touched, or named «unchanged». (open)
4. **land** — every small win done in the run; the rest dated pocket items. done: each win landed or dated. (open)
5. **findings** — the print, naming what landed. done: printed. (template)
6. **log** today's line in `log.md`. done: the line is there. (open)

## vectors

### research

1. **efficient agentic monorepo use** — how teams run a pnpm + turborepo monorepo with coding agents: what works, the measured gains, the agent loop
2. **codie's loop** — what codie runs before a commit or a pr in a turbo monorepo: affected gates, `turbo query affected`, caching across worktrees
3. **turborepo for a coordinator** — turbo scripts and workflows as an orchestration layer for fleet jobs (dima's inference, tested here): task graphs, `turbo watch`, generators, tags
4. **power usage** — task graphs as agent gates, local and remote cache, boundaries, `futureFlags`, task `description`s, the turbo ai guide and its agent skill
5. **pitfalls and don'ts** — cache poisoning, env vars outside the hash, worktrees sharing a cache (absolute paths in outputs), lockfile churn marking everything affected, context bloat
6. **easy wins** — the few changes with the most gain per effort, ranked
7. **scheduling** — re-check each turbo minor: still no time-based runs?
8. **agent layout** — settings scoping in worktrees, per-task context, gates only for what codie touched
9. **turbo in a mixed tooling repo** — a repo of scripts, not apps: go tests, python and shell jobs, git hooks and plugin tests as turbo tasks on bun workspaces; root tasks, `inputs`/`outputs` for non-js work, what teams moved from commit to a cached push run, with numbers
10. **when turbo is dead weight** — repos that removed it or chose `just`, `mise`, plain scripts or a build tool, and the reason; the sign that a script gains nothing from a task graph

### analysis

1. `turbo.jsonc` + root scripts in bytes against the knowledge file — every easy win applied or named as open
2. the lockfile fallback — `turbo query affected` on the last lockfile commits: still all packages?
3. worktree health — does a fresh bytes worktree pass its gates today
4. turbo version vs latest, and what the next minor changes
5. what tripped bytes codies since the last run — the flawlog's bytes lines and the codie retros
6. **frame's candidates** — every script, hook check and scheduled job in frame and clio's home: how often it runs, what it costs, whether its inputs are declarable and its result cacheable; ranked by time saved, each with its turbo task sketch, and the ones that must stay plain scripts named with why

### cut

- nested `AGENTS.md` loading — answered by the 10-12 probe (its notes sit in frame's gitignored scratch, research/nested-agents-hunt.md)

## artifacts

- `~/projects/bytes/AGENTS.md` — § «operating this monorepo with agents»: the baseline every bytes codie loads; short, the distill adds or cuts lines there only
- `docs/knowledge/monorepo.md` — the expanded reference (core first, then what we have, then the next bump); its open wins sit in [BYT-125](https://linear.app/x-com/issue/BYT-125)

## findings

- print dima the delta: new wins, new don'ts, what landed this run
