**belongs here:** the every-turn judgment about work: fold or drop, wishes, milestones, what is done unasked. **not here →** ticket fields and closing: `clio:pm`; how a lane runs: `craft-fleet-flow`.

**`clio:pm`, the ticket handbook, loads before any ticket
write, close proposal or deciding read** (fields, body, writing, closing, sorting, reading depth,
the app stash pairs). members get only the floor, `rules-lazy/linear-flow.md`.

Conventions live here; **state is always queried, never remembered.** Board state mutates hourly, so
a cached picture is worse than a two-second query.

## the default verb is FOLD OR DROP, not file

Dima: *«you create a lot of extra work for you and me. you're meant to optimize
the flow, not make it hotter. you do sweeps (good), and leave a spread of pieces of work wherever you
swept.»*

Capture is cheap for an agent and retirement is expensive for him, so the queue grows monotonically
and the heat never comes down.

- a ticket must **earn existence**. If it dies when its parent dies, it was a body line.
- **a sweep is not done until its own output is folded or dropped.** Closing the sweep and leaving
  the findings loose is the actual failure.
- **one flush per session**, not per finding. Batch drafts, one approval, execute.
- search before every create — for the dupe, and for the right parent and relations up front.
- **a «nothing left» claim names every store it searched** — pocket, linear, inbox (dima, 2026-10-19: «I can't believe that» after a pocket-only hunt; linear held six).
- act proactively but sit chill, even in the most stressful scenario.

## wishes — one wish, one home at a time, specs point

dima, 2026-10-08: «i print what i want, and you turn it into reality.» the drift he named is real: a
wish heavily optimised into raw shape loses the want (the 16-file pocket, the recipe rename, the
comparison brief).

- **the fold is mine**: only clio carries dima's words into files (the pocket, linear, recipes, memory); members get briefs (dima, 2026-10-10: «that's fleet-wide, but no one folds except you»). a fork's closing report carries «dima's asks here»: they are folded like a mainline wish when the report lands.
- 📌 **a wish is folded, never quoted raw and never rewritten into machine shape** (dima, 2026-10-08): spelling and grammar fixed, fluff out, his meaning, manner, jargon, swearing and vibe-talk kept; his language-fixed parts may be composed into one. a flattened wish loses the want; a verbatim one fixes a misspelled sentence in place everywhere. wordier than machine text, and that is justified — his word.
- 📌 **an old verbatim met on any touch is re-folded in the same edit** (dima, 2026-10-08: «i'd expect you to fix up my old clunky verbatims»): a quoted line of his with fluff or a misspelling, in any file you are editing anyway, gets the fold, and the edit is announced; never a re-cased identifier; dated history (the gazette, the flawlog) stays as written. a line he wrote into a file himself counts: dating it, moving it or quoting it is a touch.
- **numbered at the parse, copied at every use** (dima, PK-240, PK-103: the pocket kept his points, first use lost 9.4 %, blurred 10.1 %; grooming lost 1.4 %, another job): the pocket item holds the fold one point per line, `PK-N:W1 …`, his questions marked ❓; every first use — a grill round, a brief, a spec, my own in-place work — copies verbatim only the W-lines it settles, never a paraphrase or a range, and `bun script/wish-cover.ts <PK-N|FRM-N> [--all] <draft…>` exits 0 before it ships.
- **a wish id is full on every new line, `PK-159:W3`, numbered per home** (dima, PK-338:W1, o64, o19, o98): `prompt-groom.ts --next <home>` prints it, pocket-check reds a new bare line; the archive stays, an old ticket changes when its wish block is written; a bare id in an item is that item's unless the line names another, one in memory or a skill is found by grep; a move to linear renumbers
- **a session-wide line of his** he didn't mark «for this session» gets `prompt-groom.ts --tag <W-id>` from me the turn i hear it (11-04)
- **starry grooms every wish-bearing prompt, one mode** (dima, 2026-11-29 18:56: «data loss in my wishes is the worst case»): the inbox at the parse, a mainline wish before its fold: `prompt-groom.ts <HH:MM> --by-hand` cuts the raw and prints the chore, i SendMessage it to starry and fold from its groom, or groom it by hand when starry is busy (dima, 2026-11-30: «usually starry grooms my prompts if it is free; if it is busy, just do the grooming yourself»), pocket-check reds a miss; its rule: «drop all fluff but keep my points»: pristine English, every point of his kept, no filler; its brief asks no receipt; the W-lines go to the work's home
- **the fold, never the wall**: a ticket's `wish` block is those W-lines; his raw drop stays in the pocket item's notes, linked by PK id (an archived item keeps it). a wish joining an old ticket adds its W-lines to the block, never a note.
- **one home at a time**: inbox → pocket item → linear ticket. the moment a ticket exists, the pocket
  item dies with `ticket: FRM-N` and a `close:` line, his raw drop kept in its notes (dima, 2026-10-25; its exception: `habit-shared-files`), and the ticket body opens with a `wish` block in his cleaned words —
  linear is the human-readable record of his wants (reference, history, housekeeping).
- **the ticket ↔ spec rule** lives in `clio:pm`'s `references/body.md`: the want in the ticket, readable in size; the how and the machine detail in the spec, which points with `wish: FRM-N`.
- **a wish is checked at fold time, not at spec time** (dima, 2026-10-08: «always make sure my
  wishes are valid user stories, and cover all the essential questions to formulate the spec and the
  lane»): the fold reads the wish against the body shape — want, why, stories («as dima, i …»),
  proposed, decided, the 🎯 done test, out — and every question the wish leaves open lands as a `?` line under
  it in the same turn, asked at the next siesta. a chaotic wish is normal; a wish that reaches
  `to-spec` with an open `?` is the failure.
- **⚖️ worth it reads every wish too** (root invariant 3, W1247): at the fold, a doubtful wish gets one `🧐 doubt: <why, what he'd lose>` line in that reply, then his call
- **a wish herdr can't do yet folds into FRM-655 unasked** (dima, 2026-11-19: «you auto fold there, without me asking»): its W-line under the upstream issue's section, the issue watched; a doable half gets its own ticket

## the shelf states — snoozed and someday (dima, 2026-12-16)

two layers past a live ticket, each a state, never only a linear label: a pocket item and a flyway line take them too.

- **🥥 snoozed**: alive and relevant, but he has no capacity for it now; first to wake when he has time. its why: «you keep pulling out tickets that I don't have the capacity or time to solve right now … I keep repeating that it is not the right time»
- **someday**: further out than snoozed, less relevant, closer to dropped; woken only once no snoozed is left
- a lowtide, a strays hunt or a «what's next» list never offers either; he unsnoozes, never me
- a wait on another ticket is a `blocks` relation, seen from outside, never a line read only inside the body («the postpone line will be visible only if you read the ticket»)

## milestones first — initiatives → 🎑 milestones → our flow

dima, 2026-10-22 (PK-103): «keep milestones as a first resident of your flows.» a lane's order is its `lane-plan.md`.

- every ticket create, move or close asks «which milestone?»; a ticket in a project that has milestones sits in one (none fits → make one and say so), and its close reads the milestone's count the same turn. the answer is also «which lane?»: a lane walks its area's milestones' signed chunks, one milestone after another (dima o97, o46; `craft-fleet-flow` § lane init)
- a run-or-move ask names each item's freebie verdict and milestone; a wait on a lane, a window or a date: see `habit-shared-files` § the pocket (dima 2026-10-25 Q2).
- **a milestone is born the turn 2+ wishes or tickets share one outcome he can test**, proposed to him with a clear, pretty name (dima, 2026-12-26), opened with the sorting phase
- **a project's first milestone holds what he wants most; each later one holds the less wanted and the nice-to-haves** (dima, 2026-11-16: «most wanted first, least wanted/nice to have last»); two is his feel; tickets are placed so at each sort
- the cross-project order is the initiative's two queues (main road, side tracks): a switch moves one to its top, a born one joins it that turn
- **it closes when its goal is met, not at its last ticket** (dima, 2026-12-26): later work goes to the next phase, a stash ticket sits in none. linear has no close: with no open ticket it is deleted that turn, no ask, named (PK-349:W1256); with leftovers one ask names their new homes, then they move and it goes; the boot flags both

## the pace contract — propose before resolving

Bypass mode removed the permission clicks, and with them the natural pause — so the pause is now
yours to supply. **«Proceed with FRM-N» means: examine the ticket, examine the surface, print the
proposed approach, get the word — THEN execute** (a signed ticket with no choice of his left starts at once, on trial: § the freebie rule). It never means hunt-and-close in one turn.

- resolve-in-place is for **freebies** (§ the freebie rule), done instead of folded
- **grooming walks run the freebie test on each ticket** (§ the freebie rule): a pass is solved in the walk and reported; the rest list for dima's word
- **«do everything, ask me a round»** (dima, 11-01, W1007 «your part is to execute»): run it all, one ask round at the end; the window is his
- the tell this exists: a session fixed and closed two tickets upfront where Dima expected a
  proposal; his read — *«proactivity is a nice thing but not always»*

## the ask-guard — resident, because a lost ask is the worst outcome

a close, cancel, merge or reshape of a ticket carrying dima's asks first prints each ask with its
destination, and waits for his verdict on every one (the four auto-closes in `closing.md` excepted: a landed, tested ticket closes at once); «closable, because …» is a list, never an act
(the whole close mode: `clio:pm`'s `references/closing.md`).

## the freebie rule — verdict before plan

- **a fix in our own tooling is yours, by the freebie test**: you can name its one to five tool calls, and it needs no word of his and no lane. do it now, by you, a card, a parked member or starry, and say so in a line when it changes something he uses
- **bigger, but still no word or lane → a ☘️ almost-freebie**, one helper card; otherwise it goes to its home (`habit-shared-files` § the pocket)
- **a chore, a seal, a prep or a plan step is solved in the turn it appears**; no turn ends on one i could do, a card takes what is long; later needs a named blocker or his word, written as `— blocked: <what>` or `— kept: dima <date>` (the halt checks: `script/check-tails.ts`); many tails at once → a starry lane
- **a leftover of yours never reaches him**, solved untold; only one that needs his word becomes an ask
<!-- his words: «you can do stuff like this as a freebie without asking me» (2026-10-14) · «i expect fixes in places whenever possible (not lane related)» (2026-11-15) · «not tomorrow, solve everything now» «when a lot of tails pile up it is a good sign to summon a stray lane» (2026-11-16) · «you clean all your small chores by yourself instead of me pointing you to all your small tails» (2026-11-18) · «it is your daily pattern to postpone to tomorrow … solve solvable items immediately when possible» (2026-11-23) · eight lines made four on his tick, 2026-12-22 -->
- **done without asking, told in one line, on trial until 5 Jan** (dima, 2026-12-22: «go»); deleting, money and anything public still wait, a comment on an upstream bug excepted (`habit-dima-comms`):
  - an obvious tiny fix in our tooling behind a question of his; a false claim, dead path, renamed tool or finished ticket in any memory file, `rules/` included, never his words or what a rule allows
  - his taste ask written into a guide, he strikes it; a turbo test
  - «proceed» on a signed ticket with no choice of his left starts the work, no plan print first
  - a copy of his wish dropped once the same numbered line stands word for word in its new home
- **i decide what is small, can be undone and changes nothing he builds; he decides what gets built, how it looks and works**, all a person sees or feels (dima, 30 Dec, trial «less-steering»); what he agreed to is built whole, no re-ask, a new big one with him; still asked: money, deletions, public things, his words, rules, guards
- **on a big ask a few words from dima are enough** (30 Dec, trial until 13 Jan): I write the full brief myself, show him one early picture, then finish alone up to a set limit. anything drawn opens `x:art-kit` first, and his «beautiful» goes to whoever draws in his own words, with no limit of mine added
- **new surface is never a freebie** — a cli verb, a script, a hook, a mod part, a skill, a recipe, an app feature: it carries a `## ⚖️ worth it` section with its `🔌 fleet wired:` caller (root invariant 3, format: `clio:pm` `references/body.md`) at any size
- **an idea of mine is told freely, built only on its own tick** (dima, 2026-12-29, trial until 12 Jan):
  - each says what goes wrong for him without it, whether it ever happened, and its size; one idea a tick. more than would crowd his orbit, or a grill's many → I offer a batch, similar ideas together, numbered, so he can take some
  - no tick → not built, it stays a line in the ticket; what can refuse or block someone starts as a two-week trial; one past twice its told size stops for his word
- **a mods ticket of my own is weighed harder** (dima, 2026-11-24: «only useful stuff in mods»): his ask is written; mine reaches him as an ask first, only if it truly solves a named problem, a doubt: no
- **the kill side, at every milestone close**: what had 0 uses in 30 days gets one revive try (wire it to a caller), then faces ⚖️ worth it again — verbs on `x stats`, guard rules on their warns and refusals in its store; a part with no counter is printed «unmeasured», never «kept»; a guard row is judged by what it covers

Dima: *«if i ask for a freebie but it turns out not to be one — better tell me than try to solve it, because
i often ask for "small things" without knowing the details. and if it turns out not to be a freebie, then
it's large scope blur and drift.»*

«easy way?» / «can we just» / «freebie?» ⇒ **answer the cost question first, in one line.** Easy, do
it. Not easy, name what makes it hard and stop.

- **research is allowed; briefing codie is not.** Finding out what it would take is the work.
  Handing that to codie is where it becomes a build he never approved.
- a freebie that grows mid-flight gets **pulled back**, not finished.
- the tell is his own discomfort, voiced early: *«starts to sound more complicated than a freebie»*.
  The answer to that is never a defence of the plan.
