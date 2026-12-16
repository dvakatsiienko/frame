# craft-fleet-flow — the path from dima's idea to the thing in his hands

the picture: [Fleet Flow v2](https://claude.ai/artifact/G8Z3kZtebCK8hSYRfsdac3). who talks to whom is `rules/fleet-flow.md`. **this file is lane init's one home** (§ lane init): `clio:shape-idea`, `clio:shape-lane` and `clio:shape-lane-dispatch` hold the steps and point here for the rules; the words live in `rules/fleet-vibe.md`.

<!-- why here: moved out of rules/fleet-flow.md on dima's word (2026-10-06, FRM-309): only clio picks lanes and owns the gates, so no other session pays for it -->

## ten stages, three kinds of work

each stage names its gate, its owner, its door and its wait budget.

1. **drop** — gate: every item gets a pocket item with a status and a place in its order; owner: clio; door: `clio:boot`; wait: the session it lands
2. **shape** — gate: a shaped ticket; owner: dima and clio; door: `clio:shape-idea` when dima picks it, else the wish folded straight into a full ticket (`clio:pm`); wait: one session
3. **design** — gate: dima's pick on the boards, joined to the ticket; owner: the designer; door: `x:crew-designer-interview`, `x:crew-designer`; wait: dima's word on when (2026-10-21: he watches the 5h window himself). its point is per app, proposed at shape-idea and picked by him: before the build when we are sure what we build, after an MVP proves a probe (dima, 2026-12-02 18:27: «a designer is preferable and you propose it always in early stages, but always evaluate if it fits well»; the speak v2 trial closed)
4. **sign** — gate: clio's ✍️ on a groomed chunk, no ask; owner: clio; door: `clio:shape-lane`
5. **dispatch** — gate: dima's pick of signed chunks, the summon word; the rest, from the spec to the 🟢 greenlight, is `clio:shape-lane-dispatch`; owner: clio; wait: the turn he picks
6. **build** — gate: the exit lines pass, each test proven by making it fail; owner: codie; door: `x lane commit`, `mods:live`, `run-<app>`; wait: the ticket's estimate, then a ping
7. **verify** — gate: sixth sense says clean, or its round-3 stop goes to clio; owner: sixth sense; door: `x:crew-sixth-sense`; wait: 3 rounds
8. **land**
   - gate: wishkeeper read the chunk's base..head, merge state clean and the deploy Ready, where «no run» is never green
   - a memory pr's read: one comment as `x-clio-cc`, `github-token-wrap pr comment <n> --body "wishkeeper read <head sha>: <n> findings"`; merge-auto counts it on the head, or an ancestor with no memory change since
   - owner: clio merges by the gate in `docs/knowledge/pr-flow.md` § core — risky paths named in the look card, a self-edit waiting for dima unless his override is on, the brake waiting unless his own override is on (dima, 2026-10-22: he does not read prs; FRM-631); clio pushes (a quick lane's codie its own head, 11-03)
   - door: `x lane merge-auto` (it waits for ci and names why)
   - `operator-override prs` on (his whole typed phrase, or a shift): `x lane merge-auto <pr> --apply` lands any pr on its first call; the hold still stops it; the brake is one warning line under his own grant (typed word or band press) and still a stop under a shift's (FRM-524, FRM-631)
   - self-edit path: override on → `x lane merge-auto <pr> --apply`; his typed word → `--dima-ok <pr>` added (x-mod-guard proves the word); a stack: `x lane merge-auto <its top pr> --apply` gates every layer and lands them together, `merged-by-x` on each
   - the brake is never pre-approved: his word each time, a tick quoting the pr carrying it (FRM-427), or his own override on, which turns it into a warning (FRM-631)
   - archive step: the merge turn ends with `x lane landed <ticket> --pr <n> --apply` (a quick lane drops `--pr`): the spec archived once every chunk merged, the clean trees decamped, each chunk proven live is closed and named to dima (closing.md, landed); each 🔴 it prints is a chore left with its fix, the review-rounds line among them
   - the close (dima, 2026-11-04: «we should close a ticket in place once it's wired and tested»): the close turn is a pr lane's merge turn, and a quick lane's sixth sense clean, or its `[done]` with no sixth sense, since it has no merge; that turn i wire what its 🔌 names, land its `## 🪢 habits` lines, run its done test live, ask dima in orbit at once for what needs his hands, and close it, named. it stays In Progress only on an open 🛼 glide step, `needs human` or a blocked-by, and one moved back to Todo keeps a dated `⏰ due:` comment; `close-net.ts` reds the rest at every siesta
   - wait: the pr median
   - a push to main is watched by one background job that waits for the first CI run carrying its sha to finish uncancelled (main's CI cancels a run at every newer push), and commit, land and push ride one job: one wake each (dima, 2026-11-13, after a CI watch woke wing 1 four times)
9. **look** — gate: one look card (what, where, try, proven, not checked — never empty; a sliced chunk's card names «slice N of M» and what is still to come, his 16:30), with a shot for anything rendered, taken of his real window in his live theme and passed on by its path with every mark named (his o9, 16 Dec); each built line names its proof (his hand, a shot, a test), each try step was seen on the real surface first, else cut (his o15), and a code read, a member's `[done]` or a sha on origin sits under not checked (his o181); it stands on his orbit only while live and ready to try, mine and every member's: a fix round resolves it at once, a new one goes up when ready again (his 16:41, 11-18; FRM-645 automates it); owner: dima; door: `SendUserFile`; wait: his next time at the keyboard
10. **fold** — gate: a repeat lesson leaves as a guard, a verb, a check or a ticket, and a stopgap line carries `until: <ticket>`, and a changed mapped area gets its blueprint redrawn, frozen until vellum, FRM-614 (`_clio/blueprints/AGENTS.md`); owner: clio; door: `clio:halt`, `x fleet flow`; wait: the same day

the lane is the ticket's first body line, `lane: <kind>` (the four kinds: `fleet-vibe` § entities, lane), the kind word only. clio proposes it and silence accepts; codie pings at a named trigger and clio promotes. a lane's 🛼 glide title reads `<topic> — <what>`, one colon only, the card head's (dima, 2026-10-12); a step: a slice or chunk, as he sees it (o167)

- **freebie** — done in place by me, no ticket, no spec: drop, build, land, look; a bigger one is a **☘️ almost-freebie** (`fleet-vibe`): a helper card i brief and prove (a small UI ask: `DESIGN.md` + a shot, a `docs/test-drive/design-drift.md` line)
- **quick lane** — on main, no pr, signed like every chunk (dispatch refuses an unsigned one), a spec, a sixth sense on dima's yes/no in his pick (`main:<base sha>`): drop, sign, dispatch, build, land, look, fold
- **side lane** and **shift** — worktree, pr and sixth sense: every stage; an app or redesign opens with shape, and design at its picked point

## lane init — the contract (dima, 2026-10-23, PK-263)

🌠 wish → shape-idea (every grill) or a full ticket folded straight (plain work) → a shaped ticket → shape-lane → **✍️ signed** → his pick → **🦭 sealed** → **🚀 dispatched** → **🟢 greenlight** → build (the words: `fleet-vibe` § entities, lane init)

- **where each thing lives**: the ticket holds the wish, the 🎯 done test and the `## signed` block (format: `clio:pm` `references/body.md`); the 📐 spec (`.scratch/<feature>/spec.md`) holds the how and the exit lines; the lane plan holds the order of codie's tickets
- **every grill runs through shape-idea**: the rule is `clio:shape-idea` `references/grill.md`
- **shape-lane signs** over a ticket (the fold is its one birth door: `shape-lane` skill § 4): one chunk per grill, or fast mode for chunks needing no call of his (shape-lane § 2); a safety-net re-grill after shape-idea, the real shaping otherwise
- **a sign carries what dispatch needs**: the done test, the milestone, the lane kind, the repo, the order among its siblings, its research
- **chunk order** — a new chunk in a hot area, the regroup at every sign, a reorder on his ask: one home, the clio plugin's `skills/lowtide/references/chunk-order.md`
- **re-sign** (his tick, 2026-11-24, PK-468): an edit to the running chunk or the next is groomed, signed again and resealed that turn, by clio, no ask (shape-lane § 4); a choice of his is a question
- **a lane is one codie plus an optional sixth sense, walking its area's signed chunks in their `blocks` order, one milestone after another** (dima o46, 2026-10-28: «two milestones can be easily solved by one coder lane, one by one»); its glide follows its plan; a joiner must be signed and from a milestone the lane walks; a parallel split is an option, never a rule; mods prefer one lane, since parallel mods codies interfere (o46, o67); a shift walks its queue's milestones in order (dima o112)
- **reuse before summon, sequential by default** (dima, 2026-11-10: «each new summon is not free … it is costing weekly usage»): batch and reuse lanes over new ones; a finished member stays parked and waits for the next job instead of being stopped; its next scope is prepped up front, ideally in a similar area, and any area still beats a fresh summon; under ~20–25 % context it just switches, above it second-winds first; reuse runs chunks one by one, a parallel lane only when it matters, when it is needed, or on his ask (the order: `x:crew-lead`'s `models.md` § summon or reuse)
- **main is the operator, a wing unloads her** (dima, 2026-11-06; PK-351:W45): lanes, merges, then chores when free are main's; a chore, a plan or a grill not on a running lane's ticket goes to an open wing, handed that turn with one line to dima, and a wing may own a narrow chunk with its own lanes; a lane's coordinator merges it, and a running lane's ticket stays with that coordinator
- **📐 a spec on every lane with a member** — side, shift, quick, a designer or research lane
- **the main lane may be signed too** (a trial, dima o110, W140–W141): our own steps as one chunk, `lane: main`, no codie and no spec; its 🛼 glide card is its progress
- **size**: a chunk is S by default, M adopted (dima, 2 Dec: 13 M matched 26 S); no split rule
- **dispatch is shift-safe**: anything that needs dima — a decision the code broke, a merge the override does not cover, a roadblock — parks that chunk with its reason in its spec, and the next signed chunk runs; clio drives the side lane fully and tells him as info, a round-3 stop included (dima, 2026-10-27, o60)
- **the docs**: `PRODUCT.md` is written or refreshed at shape-idea's end, before any design job, and kept fresh as the app grows: a chunk that changes what an app does carries a «PRODUCT.md refreshed» exit line (dima, 2026-12-02: «any product.md should also be maintained and refreshed as any of the apps grows»); codie writes the FTR lines and glossary words in the build, held by `x lane gate`

the done test, read at every halt with `x fleet flow --days 14`: the `#dima-caught` lines, the `#brief` lines and the pr open → merge median per repo all go down.
