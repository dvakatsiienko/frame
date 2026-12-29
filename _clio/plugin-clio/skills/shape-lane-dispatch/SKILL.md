---
description: load on dima's «what can we dispatch?», «dispatch», «start a lane», his pick of signed chunks, a shift starting from signed chunks, or a signed chunk joining a running lane — the spec, the exit lines, the seal and the summon.
---

# /clio:shape-lane-dispatch — signed chunks become a running lane

the machine part of lane init, clio's alone: the chunks are signed in `clio:shape-lane`, his pick starts them, and nothing below waits on him. the contract is `craft-fleet-flow` § lane init; a fix to how a lane starts lands here.

## 1 · the offer

each chunk his pick names gets `clio:lowtide-peek-chunk` and its gate before the summon (FRM-626).

«what can we dispatch?» → the signed chunks of both teams (`x linear list --team FRM --label signed` and `--team BYT`) with no open blocker, no `lane: main` (ours, never codie's) and no `human` or `needs human` label, grouped by milestone in the initiative's queue order (main road, then side tracks), each with its sign age; a body hash off its last `## signed` line means an edit after the sign: groomed and signed again first; a lane walks its area's milestones one after another, each one's chunks in their `blocks` chain (codie's ticket order inside a chunk is its lane plan). his pick is the summon word: no second ask. a sixth sense comes by default, none on an all-light lane (only research or test-drive markdown and `assets/`, `brand/` media; land-on-main's dry run names it); a quick lane's pick also says sixth sense yes or no. a quick lane is signed like any chunk (`x lane dispatch` refuses one with no `## signed` block).

**a chunk signed before its `## ⚖️ worth it` section existed** (root invariant 3): if it adds new surface, it gets the section and crow's read (`clio:shape-lane` § 3) before its spec; a fail goes to dima as one `🧐` line, the chunk waits for his call.

## 2 · the spec

read matt's `to-spec` and follow it whole; the spec is wholly mine (dima, 2026-11-05): its «check with the user» is my seam check, never a wait on him:
- the spec sits in `.scratch/<feature>/spec.md`, one section per chunk, each section opening with its own `wish: <ticket>` line; every lane with a member gets one, a quick lane too
- a chunk's whole signed scope is sliced at dispatch: every scope line lands in a named slice (A of N, B of N…), never a first slice with the rest left for later (dima, 2026-11-20 16:30: «I expected that since antenna started, you brought us the full spec for the entire antenna»); a pr holds at most two slices, reviewed from the first ready (W2601; gain unproven); the first slice with a screen ends on `uxhunter` and dima's look at a draft
- a `wisphunter` card reads the spec's paths, premises, «already exists» claims and each chunk's `decided` against live code, its brief naming the spec file and opening «no diff exists», each finding folded before the seal; a signed `decided` the code has broken is asked as a question when the choice is his, else signed again (`clio:shape-lane`); in a shift an asked one parks with its reason in the spec and the next chunk runs
- **his older words first** (dima's tick, 2026-12-29, trial until 12 Jan): each line on what he presses or sees names the W-line it rests on; two of his wishes that disagree, or a line against one, is one question to him before the seal
- `PRODUCT.md` is born at shape-idea; a chunk that changes what an app, a skill or a fleet tool does gets a «`PRODUCT.md` refreshed» exit line, its new lines opening with his words
- every rider rides in the spec, named at dispatch or added as a steer; a rider found only in a commit is a sixth sense finding
- a decided line that names a door by reference («the door `sign-untick` uses», «the same clears») lists that door's cases or says «only these»

## 3 · the exit lines

read [exit-lines.md](exit-lines.md), then write 3–6 given/when/then lines per chunk into the spec. the last line is the **want line**, seeded from the ticket's 🎯 done test: it replays dima's want or the incident behind the ticket, and sixth sense grades it apart from the rest. dima reads only the want line, printed and counted per the trial in `docs/test-drive/want-line.md`. a line that carries a decision he never made is asked, and waits alone. a chunk that makes or changes an app carries a line for its FTR lines and glossary words. a new-surface chunk carries a 🔌 fleet wired line: its diff holds the caller edit its `🔌 fleet wired:` line names; a caller that fires rarely (a cap, a hazard) gets a staged trigger or a replay, and a staging that is hard or costly goes to dima as one 🧐 line: only his word makes it an exception.

a fold that adds a rule the signed ticket lacks (a critic's finding, a drafter's pick) is an orbit ask before the seal; «clio's call» covers only a mechanic no signed line answers, so the ticket's `decided` is grepped first.

then the **blind critic**, on every lane: write the want plus the lines to a file and run `bun --cwd ~/frame crow:plan-critique <file>`; each finding is folded or answered in one line before the seal. a re-sign after 🚀 runs it first.

an exit line whose check reads shared state (a live session, `~/.local/state`, the tree) says how it stays steady; one that can flake is rewritten before the seal; one widening a rule or naming one example restates the list or names the code reading it

## 4 · the seal

`x brief preflight` passes; it reads the exit lines from the spec (FRM-423). `bun script/seal-numbers.ts <id> <spec>` exits 0. a flag on a verb that exists is proven by one grep and said so beside the line. the target's own AGENTS.md rules and its `FTR.md` decisions are read against the lines: a line they forbid is rewritten. a board or band change carries a shot of the board with every card open and the redraw cost measured. the chunk is 🦭 sealed, then [additions.md](additions.md) runs: what clio added unasked, one quiet ask.

## 5 · the summon and the greenlight

- the summon is `x:crew-lead`'s (load it): the brief's first step has codie run `to-tickets` on the spec after reading the code; the brief says «skip the quiz step of to-tickets», since the ticket settled the want; the slices go into `~/.local/state/x/lanes/<feature>/issues/`, never linear or the worktree
- **the marks**, right after the summon: `x lane dispatch <ids…> --session <codie sid> --lane <feature>`, then the same with `--apply` (the `signed` label off, In Progress, the codie delegate, `🚀 dispatched <YYYY-MM-DD>`); the sign was its promotion out of Triage
- a cancelled signed chunk, before or after dispatch: the `signed` label off, Canceled through `clio:pm`'s `references/closing.md`, and `🚫 cancelled <YYYY-MM-DD> — <why>` in its block; after 🚀: stop its members (`x:crew-lead` watching), close its pr and decamp, drop its spec section, end its glide step
- a merged or sliced sealed chunk: merged → a fresh spec section from the merged ticket, the old archived; sliced → each exit line moves whole to its slice (PK-468:W57–W58)
- **the lane plan**, `~/.local/state/x/lanes/<feature>/lane-plan.md` (outside every checkout, so an isolated codie can write it and a decamp keeps it): codie's side (the draft, the ticks, `## not greenlit`) is `x:crew-codie`'s `how-you-work.md` § the lane plan; mine: at its `[ask] lane-plan ready to greenlight` an exit line with no plan step gets no 🟢; i reorder it against what comes after and 🟢 greenlight it, my word final, again past a `[progress]` ping; a step may group tickets (`01–02`). its glide card takes `plan:` of `slices.md` beside it: lines i set, a slice or chunk each, named by what dima sees; codie ticks (o171); a lane of one ticket skips the file and i step its card

## 6 · while it runs

- **a joiner**: a signed chunk from a milestone the lane walks joins a running lane as a new spec section and lane-plan lines, gets § 5's marks in the turn of the steer (its sixth sense a `next:` message at the chunk's pr or codie's final, never at the steer: it carries that sha, `x:crew-sixth-sense` § the next chunk), and codie hears it as a steer naming that section plus a `## not greenlit` line, then re-runs `to-tickets` on it; an unsigned one is groomed and signed first
- **his reorder tick**: seal, steer at once
- **a wish of dima's mid-lane** goes into the ticket's wish block as W-lines, its chunk signed again and resealed that turn, and the spec cites them; never a bare message; every steer to a lane's codie also lands in its lane plan's `## not greenlit` that turn (`x:crew-lead` briefing); one changing the how, the spec too; a one-chunk lane has no lane plan: its steer goes into the spec section
- **a ↩️ back-to-Todo ticket** returns by a re-sign naming its left asks, which puts `signed` back so the offer carries it
- **a re-sign after 🚀** never puts the `signed` label back (the chunk is running), unless a ↩️ follows the 🚀 (the line above): that turn `to-spec` runs over its section alone, the spec's top following, its `wish:` line records `body <hash>`, § 3–4 re-run, codie is steered to the changed lines
- **a re-seal** lands on disk before its ping and re-reads its sibling lines
- **a park** — his weekly window out, the 5h pace, his pause, a decision only he can make — writes its reason into the spec; a shift then takes the next signed chunk, and a merge his override covers never stops it; the next siesta back on pace resumes a pace park
- **two sealed ahead** (dima, 2026-11-23: «seal two ahead, just in case. if the scope changes, reseal»), since 24 Nov the current and one up front (PK-468:W91); a member behind an unsealed one gets read-only prep that turn, the seal my next act
- **no unsigned ticket at a halt**: signed, or his word that its grill waits
- **a member that parks after its chunk gets the next signed chunk the same turn**, after `clio:lowtide-peek-chunk` and its gate, or a wait with its date; late evening it goes to orbit first, and a wind-down takes none (his o181 steer, 2026-11-12)
- **a merge** runs by [references/land.md](references/land.md)

**done** = each picked chunk, a joiner included, has its spec section with sealed exit lines, its `🚀 dispatched` line, a summoned codie (a sixth sense unless his pick said no), and a greenlit lane plan.
