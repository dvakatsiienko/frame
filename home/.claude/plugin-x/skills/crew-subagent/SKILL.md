---
name: crew-subagent
description: Load BEFORE any `Agent` or `Workflow` call, in any session — a helper, helper-lite, researcher, wisphunter, retro, scout or wishkeeper card, a fork, a worktree-isolated agent — and on «subagent», «delegate», «fan out». A crew lane member (codie, sixth sense, designer, probe, cloud session) is `x:crew-lead`.
---

# crew-subagent — the open door, for every fleet member

a subagent is disposable: it runs inside your session, dies with it, and dima cannot open it. the facts behind each line, probed: [spawn-mechanics](../crew-lead/references/spawn-mechanics.md) §§ 1–4 and 7; prices and model cards: [model-cards](../crew-lead/references/model-cards.md).

## when to delegate

- **a chore goes to a card** (dima, 2026-10-04: «delegate more dumb work to sonnet»): `helper-lite` (Haiku 5.5) for reads, counts and spelled-out edits; `helper` (Sonnet 5.5) when an edit needs care; `researcher` (Opus 5.5) for a bounded question answered from sources; `wisphunter` (Opus 5.5) for every code review of a diff, never `researcher` or `helper`; `messhunter` (Opus 5.5) for a mess hunt's read of code with no diff; `retro` for finished transcripts; `scout` to locate code. every card and its model: `rules/fleet-identity.md` § the subagents
- **a big read stays out of your context** — a read past ~200 lines of a transcript, a log or a json dump goes to `helper-lite`, a one-line lookup to a hand `jq`: only its short answer comes back, and its diff is read before anything lands

## how to spawn

- **a card starts lean**: `helper-lite`, `helper`, `researcher`, `wisphunter`, `retro` and `scout` set `omitClaudeMd` (8–10k on the first request), so the brief carries the whole job — the question, the paths, the output shape. a card without it writes the whole fleet memory (~82k, ~117k from clio)
- 📌 **the free api credit's one home** (dima, 2026-12-19): **none until 1 Jan 2027, every card on the plan**; after it, «default habit is to use free credits whenever they are present» (dima, 2026-12-08): a read-only card (a review, a comparison, a blind read) runs in the background as `~/frame/script/credit-run.sh <name> <cwd> 'Read,Grep,Glob' <brief file>`, outside the 5h window; no Bash, no web (a diff goes in as a file); a credit error → a plan card, said
- **a card's brief says: every wait in the foreground, end only when done** — else it reports twice (his o2)
- **a card's brief says: a shell line with a loop, an array or a redirect goes in a script file, run by path** — cc asks dima before one it cannot parse (2026-11-24) — and that it never kills a process: a hung one times out
- **a card that edits a cc mod names `x mods edit` in its brief**: the mod's own test rows only, a whole suite in the gate queue (`rules/fleet-hazards.md` § test cpu)
- **effort**: `medium` is the baseline for every model (dima, 2026-10-01: «use low effort only when necessary or via my ask. use medium as a baseline for all models»); a card call passes no `effort` unless it means to move the card for this job — `high` for a hard review or an exact count over a messy file. the per-call value overrides the card's and holds on resume, and only `CLAUDE_CODE_EFFORT_LEVEL` beats both; `docs/test-drive/agent-effort.md`
- **fork** (`subagent_type: "fork"`) carries your whole thread and runs on your model; its prompt carries `why-fork: <what parent context it needs>`. a lookup, a bounded research, or a chore you can brief in five lines goes to a fresh card instead, never a fork of a thread past ~200k tokens. `CLAUDE_CODE_SUBAGENT_MODEL=opus` sets the fresh-agent default (dima's yes, 2026-09-13)
- **the `Agent` tool's `name`** bans emoji, colons and spaces
- **`isolation: "worktree"`** only when agents would collide in one checkout; the tree starts from `origin/<default>`, so push main first
- **fan-out size** (measured 2026-10-15): x10 cards cost ~4× one card doing it whole and finish ~5× sooner; every card pays a ~12k floor, so a chunk under ~10k of real work is mostly floor. speed-bound fans out, cost-bound stays whole; x25+ goes to a `Workflow`, which shares the prefix cache between siblings (parallel `Agent` spawns share none), every `agent()` with `agentType: '<card>'` (the default one loads the fleet memory)
- **a haiku crew**: you plan and split the batches, `helper-lite` workers run at `medium` (they skip checks at `low`), you review every batch against a checklist naming the shared helpers each had to use
- **a haiku worker owns no wait and no loop against an outside api**: you fetch, it reads what was fetched
- **reuse is cold after 5 min**: a subagent writes the 5-min cache, so one revived by `SendMessage` minutes later rewrites its whole context — spawn fresh unless its knowledge is the job; the reuse math per model: [models.md](../crew-lead/models.md) § summon or reuse

## when it is done

the job is done when the card's answer is read, checked against its source or diff (a summary says what it meant to do), and folded into your own work — never relayed as-is.

- **a quote from `helper-lite` is checked against its source**: its numbers held in the trial, one quote came back with a word changed
- **a check that fails takes the ladder**: 🩹 fix — the card redoes the missed check — then 🪜 escalate — nothing to redo, so it climbs one rung, to you, then to dima
