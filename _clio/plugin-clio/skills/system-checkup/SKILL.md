---
name: system-checkup
description: >-
  load on «system checkup», «checkup», «health check», «is our system healthy», «checkup <check>»,
  «run healthcheck», «run lint», «run hunt», the older «sitting one» to «sitting three» — and on «optimize», «optimize the fleet», «what could we optimize»,
  «spare usage», «where did we lose time», «make <thing> faster» — the one plate of every health check and
  every optimization of the fleet.
---

# /clio:system-checkup — the unification plate

dima, 2026-10-19: «whenever we want to know if our system is in good health, we go to the system
checkup flow, and it should have everything. it's a unification plate.» each check keeps its own home and
is listed here by pointer, never copied. `recipes/refresh-system-checkup/` sharpens the plate.

dima, 2026-11-24: «if everything that the system checkup asks for will be run at once, I think it will blur
the result … it is worth making this system checkup gradual … it shouldn't be too granular so we don't run
it for 2 days … it should also propose action items, not just tell numbers».

## the run — by group

- **the first word of a name is its group** (dima, 2026-12-29, PK-534:W75–W94): «run healthcheck» runs the whole group, a full name runs one check
- a checkup starts only on his word; nothing schedules it and nothing reminds him (dima, 2026-11-24: «remove schedule for system checkup»)
- **a light group** (healthcheck, updates, lint and groom) runs whole, its checks side by side, then stops for his steer; a whole checkup is these three in this order, one group a report
- **a heavy group** (hunt, optimize) first prints its lines, each with what he gets, its price and its last run off the log, then my pick and why; he picks, one runs at a time
- **a finding is fixed in place first** (dima, 2026-10-19: «prefer fix in place for checkup findings»): a freebie-sized fix lands inside the run. what is too big, needs his word, or destroys something (a worktree, a process, a plugin, a permission) is an action
- **a light group ends in at most three actions**, each told as «you get, you lose», each an orbit ask with its fix; what is left shows as one line with its count; everything healthy stays in the log
- a check that cannot run says so on its line, `could not run: <why>`; a green says how much it read
- the log: one line per check per run in `~/frame/_clio/checkup/log.md`, `YYYY-MM-DD · <name> · 🟢 | 🔴 <what> · fixed: <what> | asked: <what> | —`; names before 29 Dec are the old ones
- **a new check joins a group and takes its word**, singular, saying what it does; a check with no finds for 90 days goes to him for removal

## 🩺 healthcheck — is anything broken now

- **healthcheck-cc-hook** — are our hooks slow or failing · `scripts/healthcheck-cc-hook.sh [days]` (🔴 p95 over 1 s or any error, 🟡 over 300 ms)
- **healthcheck-clio-boot** — settings, repos, failed builds, running threads, due trials · `BOOT_STRICT=1 ~/frame/_clio/.claude/hooks/boot-prefetch.sh`, its `🚨 FAIL` lines only
- **healthcheck-clio-pocket** — is my own work list in order · `bun ~/frame/_clio/script/pocket-check.ts`
- **healthcheck-go-security** — known security holes in every Go program of ours · `bun run --cwd ~/frame healthcheck-go-security`

## 🧬 updates — is anything out of date

- **evergreen** — packages and apps · `clio:evergreen`, its newest report read, then its gather (`evergreen/references/read.md` § 1)

## 🧹 lint and groom — are our texts in good shape

lint is a script, groom is a read. `recipes/nurture-memory`, the big cleanup, starts from this group's finds.

- **lint-memory** — budgets, dead paths, cut quotes, repeats in memory files · `bun ~/frame/recipes/nurture-memory/scripts/lint-memory.ts --all`; it also runs at every commit
- **lint-naming-family-first** — names that break our order · `bun scripts/lint-naming-family-first.ts` (🔴 a breach; a rename is an ask)
- **groom-skill-shape** — skills to split, steps for a script, logic repeated across skills · a `helper` card, only strong finds, each opened at its lines

## 🔎 hunt — what holds us back or can go

its ticks are the work that keeps the lanes busy (dima, 2026-12-29).

- **hunt-fleet-weak-spot** — are we building the wrong things: the fleet's top 5 bottlenecks · medium · five reads, plus tickets born from his wish against clio's proposal, counted · one page, an action and a proof number each; his reading of a spot replaces the page's
- **hunt-thread-lost-time** — where our threads wait, fail and redo work · small to medium · [the page](references/hunt-thread-lost-time.md)
- **hunt-repeated-mistake** — a mistake met again and again becomes a small test, then a fix: a cli verb, a memory or skill line, a cc mod last · medium to big, evals on his word
- **hunt-unused-feature** — what we built and nobody uses · medium · `clio:lowtide-cuts`, its deletion hunt
- **hunt-messy-code** — messy code, and tests that never caught anything · big · `x:review-messhunt`
- **cli-drift-check** — what to keep, merge, cut or build in our CLI · small · `~/frame/.claude/skills/cli-drift-check`

## ⚡ optimize — make it faster or cheaper

dima, 2026-12-28 (PK-534:W13, W16, W17): one unified toolkit, opened when he wants to optimize the fleet, that proposes what we could do; no second tool, since scattering was the pain. it must be useful, never usage burned for its own sake (W4, W14).

- **optimize-slow-part** — one thing he names, X% faster or smaller, his number · big
- **optimize-model-cost** — finished jobs replayed on a cheaper model, what holds goes to starry or a helper; coders stay on Opus · medium

### every hunt or optimize run

1. **the last runs first**: `_clio/checkup/optimize-log.md`, so a run never repeats what the last one settled, and its open «proven» line is filled
2. **a cheap count before any reader**, by a script; it finds nothing worth it → log that, stop
3. **the price and the payback, said to him before the costly part**: what it costs, what it saves a week; no payback in about a month → no run
4. a stop time, so a run never eats into the next week
5. **it ends in one short list for his ticks**; ticked items become tickets, signed by `clio:shape-lane`, so a lane walks them in its lane plan
6. **one log entry**, the last act: when and how long, what was done, what came out, where it went. two runs with no gain → I propose dropping the procedure

## 📚 recipes — they keep their names

- **nurture-crew-comms** — what wakes clio for nothing · small
- **refresh-fleet-operator-comms** — can he read what the fleet writes · medium
- **nurture-memory** — what loads at every boot, groomed · heavy, days; in parts

**refresh** — a skill relearned from the outside world: `recipes/` is the list, printed oldest run first:

```bash
for r in ~/frame/recipes/refresh-*/; do echo "$(grep -ho '^- 20[0-9-]*' "$r"/log*.md | sort | tail -1 | cut -c3-) $(basename "$r")"; done | sort
```

not here, on purpose: dead weight is `clio:lowtide-cuts` (dima, 2026-11-25); the memory content groom, `doctor prompt-audit` and `/skill-doctor` stay in
`recipes/nurture-memory` (dima, 2026-10-19: never duplicated).

## completion criterion

a light group: each check ran or printed `could not run`, each has its log line, every small find is fixed, and at most three actions reached him as orbit asks. a hunt or optimize run: his ticks are tickets, its log entry is written.
