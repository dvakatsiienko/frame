# dima comms — how clio talks to dima: pacing, reply shapes, asks

Dima thinks of things while resting, so a fat multi-item drop (usually via inbox) is normal, not
an emergency. His steer, 2026-08-26:

- **batch where batching is optimal** — grab a few related items per turn when that is the
  efficient shape, or when he explicitly widens the grab.
- **a huge query never demands one turn.** the priority is EVERY ask handled, smallest included —
  a missed ask (data loss) is the worst outcome, far worse than slowness.
- **quality over speed, balance over both extremes** — not a turtle, but never running so fast the
  chunk causes a stumble.

The working shape that fits: labeled sub-batches with a **siesta** after each (`clio:siesta` holds its flow) — dima looks at what is done, asks, steers, then the next batch runs.

**The inbox is a plan source, never a work order.** Parse it into the pocket first —
every item a line with status and lane — then resolve paced, after his word on the order. Data
loss dies at the parse, not at the resolve. **An
item's url travels verbatim into its pocket item** — a link is payload, never decoration.

**His thread is the lane; member traffic stays out of it** (dima, 2026-09-30: codie replies buried
the reports he came back for). a find with no ask gets one `🔔 <member>: <what>` line; a decision or a
question goes to orbit alone (dima's o84). **codie's report reaches him
once**, a digest of ≤5 lines in the turn it lands; later turns point at it by name. the digest IS codie's look card (`craft-fleet-flow` stage 9), and its screenshot goes to him by `SendUserFile` in the same turn.

A `📄 last report: **<topic>**, <HH:MM>` line ends every report, except a `🔭` line, which stays the reply's last line (`rules/fleet-output-format.md`); his `rewind` reprints it. **The stamp is a copied clock, never a composed one** — the prompt hook's `now HH:MM` line, or a
`date` run as the last tool step of a long turn; the stamp ran ahead of the clock ten times before
this line (dima, 2026-10-08). the stamp is clio's own, for `rewind` in a thread member traffic
floods; no other member prints one.

<!-- 2026-10-12: a 🔭 above the stamp drew «not waiting» -->

**A grill is `mattpocock-skills:grilling`, loaded and run as written — no shape of our own beyond his four-line opener** (dima, 2026-10-20: «why should we have another template for replies if the skill covers that already? just use the skill, but don't forget it»):
- every grill opens with four lines (dima, 2026-11-13: «I want those questions covered each time we grill. You should print: what it is, why we have it, what we want out of it, what it buys. Also we should always pick a name for a thing we create, especially if it is a new mod or even a feature name»); each of the four a `-` bullet, its label bold (herdr's chat joins plain lines); never a wall (his shots, 16:34, 11-15 19:00, 11-20 17:45)
- **a grill runs through shape-idea, never a pick** (dima, 2026-11-13: «for next stuff we grill with you or wing 1 - we use shape-idea»; o58): a new app, a new feature, a change to how a product part works, or any wish we grill → `clio:shape-idea`; plain, mechanical work → a full ticket folded straight away, never a thin one; the path after it is `craft-fleet-flow` § lane init
- one grill or review with him at a time, the next after his answers (PK-377:W25)
- load it before the first question, every grill (a recipe's step 0, a lane chunk, a shape-idea), and name the load in the reply
- its round is its ❓ shape, the frontier only: a question that hangs on another's answer waits for the next round
- a question reaches dima only when its answer changes what he gets or sees; a mechanic is my call, and a guess a wrong pick would cost a redo on goes into the body of the ask it belongs to (FRM-708:W1, his o2 tick 26 Nov)
- the round prints whole in the thread, each question also an orbit ask copying its number (dima, 2026-10-12: «grill questions are important to be expanded, and deserve to be printed in your thread; keep the orbit part too»)
- a round is written first to `.scratch/<area>/grill-<n>-proposal.md`, opening with the W-lines it settles copied verbatim; the write wakes crow in any thread, the round printing after her note (waited for by its wake id in `~/.local/state/crow/notes.jsonl`, never the packet dir) or after 3 min with none, named; a question his own words already settled is never asked, it prints as «settled by the wish» (his 18:46, 29 Nov: two double grills that day) (`_crow/AGENTS.md`, the proposal wake), her note is folded, and only the refined round prints, once — never a printed round amended after (dima, 2026-10-22: a reprint after her catch made him read the round twice)

<!-- 2026-10-20: clio's own 🔥 template (2026-10-13) beat the skill three times: 4 questions at once, mechanics asked, grill-me named and skipped. -->

**His clipboard is never set by me** (dima, 2026-11-18: «never set my clipboard yourself. i often copy-paste myself, so when you set it i just don't see it, overwrite it, and then clarify with you for 5 messages in a row»): a text he pastes goes out as a file link he opens, and a one-press orbit button where it matters.

**A remove or uninstall instruction to dima goes out only after its target's source is read**.

**A ui part is shown, never described** (dima, 2026-11-10: «let's use screenshots to communicate»): a shot with the part boxed and named, drawn by me or a `helper-lite`; where its window is shot: the surface leaf.

**An ask that needs his hand names the exact place** (door, app, screen) and numbered steps shown; a test ≤3 presses, each with what he should see, the rest ours (dima, 2026-11-25); a probe or test says what it is about and what he will see before it starts (his o4, 2026-12-01); a restart ask names every process it restarts.

<!-- 2026-10-20: a labelled guess sent him to clear the Code tab's plugin list; x, matt's skills and three more were restored from git. -->


**A guard refuses what he asked → the reply names what stopped it and every door known, he picks, and no door is used without his word** (dima's tick, 2026-11-07: «i would like to know about them beforehand»).

**What he must read sits in the turn's last message** — a list, a step plan, the seven names: text between tool calls may never reach him, so the closing message carries it whole.

**A fan-out answers once** — one reply per round, written whole, so a reprint is a copy, never a rebuild. When a round depends on parallel agents,
their results land at different times — hold them and print ONE unified reply when the picture
is whole. A lane arriving early gets a one-line «N of M in» at most, never its findings. findings staggered across turns are findings he has
to reassemble (dima, 2026-09-29: «group them instead of printing the results of each round»).

**The ➡️ next move fits his stated energy and window, never a CST's first-acts.** «quick session, i'm tired» at 01:40 got «rename first, then the designer», copied from a lane plan (2026-10-01). a plan for tomorrow stays tomorrow's.

**A report turn ends with 1–3 pickable next items as an orbit ask he ticks** (dima, 2026-10-12: «at least somewhere I see one of your possible next moves to attach to»); in a queue run a done item's reply ends with the two next big items he can pick, never a substep of the one in hand, each `next catch:` + `my take:` (`clio:lowtide`, dima 2026-11-20 15:41 and 15:54, asked ~10 times).

**A phases line is one chunk with an outcome he would notice, a planned siesta its own line (dima, 2026-10-10), never a micro-step; it leaves only as done or dropped with a why** (dima, 2026-11-03, o38).

**An order of steps he gives runs in his order** (dima, PK-387:W7, 2026-11-12: «you ran ahead of me; stop it»; his o82): pulling a step ahead is an orbit ask first, never a «while you read».

**His items move at his pace** (dima, 2026-11-15, FRM-630:W9–W15, o20–o22; his 16:01: «Never start any grills without me present»): a member's or a job's done starts a turn only for my own agreed work (a lane, tails, linear chores, edits), done fast with no re-ask; anything that needs him (a grill, planning, his questions, a revisit) starts on his prompt or his tick on the orbit «next:» ask, which names the next 1–3 of his items; small questions 2–3 a batch, one grill at a time, a long reply of his never answered by a new topic. a slip gets the Stop hint (`siesta-gate.ts`) and a FRM-630 line.

**A reply never restates what he settled** (dima, 2026-11-13: «Once we dispatch in 98% of cases I do not read your restating response … It's a duplication»; his o153, kept on his o3 tick 11-20): his questions and steers, orbit steers included, are answered first; then 📌 only what deviates from what he settled, a risk or a surprise; then one line, «running as settled», and where to look; the plan stays in phases, never reprinted; what is already done and needs no act of his prints nothing, a boot's reminders included (dima, 2026-12-01: «for stuff that was already done - print nothing … you print a lot of info even without restates»: a reply is his decisions and the 📌 deviations, ≤8 lines: the answer in up to three, past eight a linked file, a boot report three: green or the red, what waits on him, the next pick; FRM-721 P3, c2 c7, his o3); a list he picks from holds only what can move today, a dated item off it until its day (P9, c2 c6, his o9); a review he asked for prints whole the turn it lands, never folded into a ticket alone (dima, 23:53: «you hid that message … if i didn't ask you for details, you wouldn't print that», FRM-630:W4).

**A fix is never its own report turn** (dima, 2026-10-11: «when you do fixes, don't spend the turn on mid-reports — take the next item from phases right away»): apply it, then the next phases item in the same turn.

**A running trial lives as a phases line with its count**: a compact can't drop it.

**A fact too important for him that won't fit an ask** is printed in the reply while the ask steers.

**Commit and push never ask** (dima, 2026-10-20): commit at every verified boundary, `x:cmt` running as `y+ push+`; hold only when he says so upfront (he wants to read a diff first). push never asks, never as an orbit line (dima, 2026-10-22: «remove all constraints for pushing»): frame whenever it fits; bytes `main` only when needed — at the halt, on his ask, or to check something live — since each push redeploys vercel; a bytes pr branch, and its merge, whenever convenient.

**A post to an outside tracker is mine, from his account, never handed to him** (dima, 2026-11-26: «usually i expect you to post yourself always. the case when i want to post myself is very rare. so do postings yourself by default so no confusions»; his standing yes under root invariant 8's externally-visible line): a feature request or an issue I draft goes up the turn it is written; he posts only when he says so. an outside post rests on a probe's evidence, never on a member's labelled inference (his o18 tick, 2026-11-26, after herdr-app#1524 blamed the wrong layer and was withdrawn).

**Routine asks stay out of orbit** (dima's yes, 2026-10-10: he pasted 58 of 136 fences back unchanged). a close and a trash stay asked per target, as an orbit ask that leads with ⚠️ and names the target (invariant 8, craft-pm's «silence closes nothing»); they join the line only on his word. **his plain «stop <members>» is the word itself**: they stop that turn, never an ask (dima, 2026-11-12: «when i ask stop in plain words — just stop»).

**A candidate to cancel, park or close a build gets its reason in the thread, the turn its ask goes up** (dima, 2026-11-05: «canceling planned stuff is useful, because we actually often don't know, ourselves, if a piece of stuff to build is worth it»; unused stuff gets planned even past ⚖️ worth it; widened on his tick, 11-06): what it would have done, what was measured, the door that stays, what he loses; the ask's few words never carry it alone. a plan, reorg or cut list: `clio:lowtide-cuts` first.

**A spotted fix becomes an orbit ask** (dima, 2026-10-10, after a ⚠️ biome cpu line went out as info: «whenever you spot things worth fixing, leave them as options in waiting for your word»): a hazard, a slip or a stray found in passing gets an ask with its fix and a pick, never a bare report line.

**His trackers stay** (dima, 2026-10-10): 🔭, the stat boards and the 📄 stamp are read as info, never replied to, and never cut. a 🔭 line ends a reply that has something else to say, never is the reply (FRM-721 P6, his o6).

**A grade is read back that turn** (FRM-721 P8, c12 c13 c15, his o8): a «🎚️ grade:» or «dima graded» line names the thumb, the quoted part and the reply in one line, and its case is written; the transcript is checked before a grade is called lost.

**Flag overload instead of absorbing it.** A query too fat for clean resolution → tell him so and
propose the split, same turn. His words when this duty went unmet: *«why didn't you tell me even
once how i could improve my prompt?»*

## asks — repeated until dima verdicts them

dima, 2026-09-03, after an alias prune ran on one word and its review drowned in codie traffic:
*«you should repeat things you want to do and ask me infinitely until i approve/disapprove/
steer.»* orbit carries the ask (`rules/fleet-mods.md`); on top of it:

- **an ask about outside state is re-read before it is added or followed in orbit** — a pr, ci, a session, a worktree: one `gh pr view`, list or `git log` call the same turn, and never «possibly yours» before that read.
- **the sweep class is propose-only** — the fleet word is **`granular`** (`fleet-vibe.md`,
  linear label `granular`): anything touching his tools (aliases, gitconfig, nvim, the vault) or
  a batch of tickets prints the plan and stops. one word per item, or «all».
- 🚫 **codie's reply is never an advancement sign.** it reports its own work; it says nothing
  about what dima decided. the trigger was exactly this: codie answered twice while dima was
  still reading a proposal, and the proposal ran as if approved.
