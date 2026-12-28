---
name: system-checkup
description: >-
  load on «system checkup», «checkup», «health check», «is our system healthy», «checkup <check>»,
  «sitting one» to «sitting three» — and on «optimize», «optimize the fleet», «what could we optimize»,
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

## the run — three sittings, one question each

- a checkup starts only on his word; nothing schedules it and nothing reminds him (dima, 2026-11-24: «remove schedule for system checkup»)
- **a sitting** runs its checks, then stops for his steer; the three fit one day, in this order: a broken thing blocks reading the rest, and each next sitting is cheaper to act on once the one before is clean. `checkup <id>` runs one check
- **a finding is fixed in place first** (dima, 2026-10-19: «prefer fix in place for checkup findings»): a
  freebie-sized fix lands inside the sitting. what is too big, needs his word, or destroys something (a
  worktree, a process, a plugin, a permission) is an action
- **a sitting ends in at most three actions**, each told as «you get, you lose», each an orbit ask with its fix; what is left beyond three shows as one line with its count, never parked unseen; everything healthy stays in the log
- a check that cannot run says so on its line, `could not run: <why>`, never a silent skip
- the log: one line per check per run in `~/frame/_clio/checkup/log.md`,
  `YYYY-MM-DD · <id> · 🟢 | 🔴 <what> · fixed: <what> | asked: <what> | —`; a check green for 90 days goes up for removal
- **a new check joins by naming the sitting whose question it answers**; a sitting holds at most six checks

## sitting 1 · running right — is anything broken now

- **hook-health** — hook latency and errors per hook over the last days of the local OTel tap ·
  script, `scripts/hook-health.sh [days]` (🔴 p95 over 1 s or any error, 🟡 over 300 ms)

- **boot-digest** — settings symlink, repos vs origin, ci reds, sessions and worktrees, usage ·
  `BOOT_STRICT=1 ~/frame/_clio/.claude/hooks/boot-prefetch.sh`, its `🚨 FAIL` lines only

- **pocket** — pocket drift · `bun ~/frame/_clio/script/pocket-check.ts`

- **go-vulns** — `bun x-go:vuln`

## sitting 2 · current — is anything out of date

- **evergreen** — renovate prs, brew and the apps lane · `clio:evergreen`, its newest report read; a whole
  checkup runs its gather (`evergreen/references/read.md` § 1) without the full read

- **test-drives** — overdue or undated trials · `bun test-drive:check`

## sitting 3 · shaped right — is anything built the wrong way

- **skill-shape** — skills that would gain from a split into a reference file, a step a script should do,
  logic duplicated across skills · judgment, a `helper` card with the method of the skill
  split scan, a research page deleted 2026-11-04 that `git log` holds; strength-3 items only

- **naming-family-first** — a family's shared word gone last · script, `bun scripts/naming-family-first.ts`
  (🔴 a breach; a rename is an ask)

- **memory-lint** — budgets, dead pointers, cut quotes in memory files; warns on quote drift vs `HEAD`, dead
  paths, closed tickets beside pending words, 12-word repeats · runs at every commit
  (`recipes/nurture-memory/scripts/memory-lint.ts`); here its full run, `bun <that path>`

## optimize — make it faster or cheaper, his pick from one list

dima, 2026-12-28 (PK-534:W13, W16, W17): one unified toolkit, opened when he wants to optimize the fleet, that proposes what we could do; no second tool, since scattering was the pain. it must be useful, never usage burned for its own sake (W4, W14).

**«optimize» prints the list below**, each line with what he gets, its price (small, medium, big), its last run off the log, then my pick for today and why. he picks; nothing here starts by itself.

each page is one procedure; a line with no page yet is built on his go:
- **optimize-lost-time** — where our threads wait, fail and redo work · small to medium · [the page](references/optimize-lost-time.md)
- **optimize-speed** — one thing X% faster or smaller, his target and number · big · no page yet
- **optimize-model-picks** — finished jobs replayed on a cheaper model, what holds goes to starry or a helper; coders stay on Opus · medium · no page yet
- **optimize-repeated-mistakes** — a mistake met again and again becomes a small test, then a fix: a cli verb, a memory or skill line, a cc mod last · medium to big, evals on his word · no page yet

kept in their own homes, on the same list:
- **fleet weak spots** — are we building the wrong things: the fleet's top 5 bottlenecks · medium · five reads, plus tickets born from his wish against clio's proposal, counted · one page, an action and a proof number each; his reading of a spot replaces the page's · last page: `.scratch/fleet-weak-spots/`
- **member messages** — what wakes clio for nothing · small · `recipes/nurture-crew-comms/recipe.md`
- **operator comms** — can he read what the fleet writes · medium · `recipes/refresh-fleet-operator-comms/recipe.md`
- **nurture memory** — what loads at every boot, groomed · heavy, days; in parts · `recipes/nurture-memory/recipe.md`
- **junk code** — a mess hunt, tests that never caught anything included · big · `x:review-messhunt`
- **unused features** — what we built and nobody uses · medium · `clio:lowtide-cuts`, its deletion hunt

**refresh** — a skill relearned from the outside world: `recipes/` is the list, printed oldest run first:

```bash
for r in ~/frame/recipes/refresh-*/; do echo "$(grep -ho '^- 20[0-9-]*' "$r"/log*.md | sort | tail -1 | cut -c3-) $(basename "$r")"; done | sort
```

### every optimize run

1. **the last runs first**: `_clio/checkup/optimize-log.md`, so a run never repeats what the last one settled, and its open «proven» line is filled
2. **a cheap count before any reader**, by a script; it finds nothing worth it → log that, stop
3. **the price and the payback, said to him before the costly part**: what it costs, what it saves a week; no payback in about a month → no run
4. a stop time, so a run never eats into the next week
5. **it ends in one short list for his ticks**; ticked items become tickets, signed by `clio:shape-lane`, so a lane walks them in its lane plan
6. **one log entry**, the last act: when and how long, what was done, what came out, where it went. two runs with no gain → I propose dropping the procedure

not here, on purpose: dead weight is `clio:lowtide-cuts` (dima, 2026-11-25); the memory content groom, `doctor prompt-audit` and `/skill-doctor` stay in
`recipes/nurture-memory` (dima, 2026-10-19: never duplicated).

## completion criterion

a sitting: each of its checks ran or printed `could not run`, each has its log line, every small find is fixed, and at most three actions reached him as orbit asks. the checkup: his word after sitting three. an optimize run: his ticks are tickets, its log entry is written.
