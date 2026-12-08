# main's halt — the full close, every live wing included

## phase 0 — the halt plan, printed then executed

one short message, then straight into phase 1:
- name every **live** thread: a ticket In Progress, an unlanded edit, a summoned session, an
  unanswered question put to dima, an unpushed commit
- **wings and forks first** (PK-351:W77): each live wing, and a `(fork` session the same but its tree decamped below (listed by the surface leaf's door), gets one `SendMessage`, «halt — main is halting: run `clio:halt`'s wing file», with `notify_when_idle`; each finishes, hands back its `clio-wing-<N>` items and sends its closing report before the CST; a report read and folded, the surface leaf's stop door stops that wing, his halt being the word; one silent after 30 min is named to him, never stopped; then `git -C ~/frame branch --no-merged main --list 'worktree-fork-*' 'clio-wing-*'`, each merged now (`clio:wing`), kept or dropped only on his word; then `x lane decamp <tree> --apply` for a `worktree-fork-*` tree; a `clio-wing-*` tree stays
- **a lane merged since the last siesta**: `x lane landed <ticket> --pr <n> --apply` (a quick lane drops `--pr`), the one decamp door
- **the lingering-ticket sweep** — query, never recall (no linear automation: a merge is not a done):
  `x linear list --state "In Progress"` and `--state "In Review"` (github moves a pr's ticket there), ids, titles, labels
  — every hit without the `standing` label: landed and proven is closed now and named (closing.md, landed); the rest
  get one line each, all at once (dima o11): «closable, because …» (his word closes, a closing word in the body) or «stays, because …». a ticket that landed (a merged pr, or a quick lane's push)
  with asks left open moves to Todo, never closes, and its `## signed` block gets
  `↩️ back to Todo <YYYY-MM-DD> — <why> · left: <the open asks>`; the boot digest lists it until it moves again; its way back is a re-sign (`shape-lane-dispatch` § 6)
- **the close sweep**: today's closes, W-lines against the closing word; one unanswered reopens or is homed
- **the stop list holds the `--bg` members and the lane codies' desktop threads**; a 👤 session is dima's and stays, and so does a member he said to keep (its lane's vm too), named kept in the CST with his quote.
- **a firelink thread always stays alive at the halt**, unless he asks to stop it by name (dima, 2026-12-08 20:27: «during the halt, unless i ask explicitly, always leave firelink thread alive … when I ask you to leave me a firelink thread at some day and then ask you to halt, during halt you keep the firelink thread alive always»).
- **the codie roster, two questions per codie: retro filed in `~/.local/state/x/lanes/<feature>/`? stopped?** (`claude stop <id>`; on the desktop its thread is also archived by the leaf's door once its lane ends)
  `claude agents --json` is the check, never memory. **a codie the CST
  calls «warm» is verified alive** (`kill -0` on its registry pid) and written as dead when dead. **crow is on the roster too** — its stop is phase 5's last line, named in this
  plan so it is not lost
- sort each into **can land now** (small, finishable here) · **must park** (needs a resume
  note) · **already done**
- state the order you are taking, as a fact rather than a proposal

📌 three things stop for him, each a **decision**, never a confirmation: the flawlog flush (3a),
the wire y/n (4.5), «continue here or a fresh thread?» (5). Everything else proceeds.

## phase 1 — land the leaves
execute the «can land now» list, under this skill's small-work rule.

## phase 1.5 — the inbox, cleared unasked 📬
every halt, both lanes, no confirmation: re-read `inbox.md`, confirm each item has a home
(a pocket item, a ticket, an answer given, a fold), then the reset is `halt-sweep.ts`'s inbox part (his template copied over `inbox.md`, never a hand clear; the prepped `inbox-groomed.md` trashed, rebuilt at the next boot): read its dry run now (`node ~/frame/_clio/script/halt-sweep.ts`), and right after the home check run `node ~/frame/_clio/script/halt-sweep.ts --apply --only inbox` (it refuses and exits 1, printing the lines, when `inbox.md` holds a line without a ✅: a drop that came in after the read). the template
is his: read-only. an item without a home is not deleted: it gets its pocket item first, then
goes. dima, 2026-09-07: «cleaning inbox is your default habit each halt without re-confirming».
**each flyway is cleaned here, never closed** (`habit-shared-files` § the flyway): finished lines moved into the done note (`node script/flyway-done.ts <PK> <fN>`), the rest groomed and sorted (`--sort`) to the live picture and left for the next boot; a wing does its own, main a parked wing's.
the same pass sorts the day's inbox landings by the birth test (`habit-shared-files` § the pocket): each stays as ticketless work of main's flyway, folds into the linear ticket that owns it, or becomes one; the day's `done` items stay listed for the gazette post (phase 4.5), which carries them and the numbers of `x fleet ops --days 1`, run here as a step (cost per ticket, clio code edits, boot cost); then the
inbox clears — before the CST is written.
**the groom check** (FRM-418): `node ~/frame/_clio/script/prompt-groom.ts --linear` reads every ticket updated since yesterday, a new one included — a red names a ticket whose wish block took W-lines from a prompt of his with no groom; groom it and refold before the CST; then `--day`, each red groomed, marked no-wish or homed.
## phase 1.7 — github notifications, cleared unasked
n8n's «📭 gh notifications sweep» (`_clio/blueprints/gh-notifications-sweep.n8n.json`) sends them to Done every night at 03:00 — every thread already read, plus an unread merged or closed pr and a ci run of a branch with no open pr; what stays is an unread open pr or issue. the halt only reads its newest execution: failed or older than two days → `halt-sweep.ts --only notifications` (dry run, then `--apply`) does it by hand and the failure is one line in the board.

## phase 1.8 — glides, cleared unasked 🛼
every 🛼 glide card gets orbit op `glide` act `end`, a parked lane's too; a lane's summon draws a fresh card that turn (dima, 2026-11-23: «stop glides at halt, always start a glide on summon»).

## phase 1.9 — the mapped boards 🗺️
`node ~/frame/_clio/script/blueprint-drift.ts`: each board it names gets its changed tiles redrawn, or one board line «stale: <tile>» (`_clio/blueprints/AGENTS.md` § the mapped areas).

## phase 1.95 — the tails, none owed 🧵

`node script/check-tails.ts` exits 0 before phase 5 writes the CST (PK-349:W1018, his o96): every open line in `~/.local/state/clio/tails/` is solved now and ticked (`--done '<its start>'`), or goes to dima as one orbit ask each; his «keep» is written onto the line as `— kept: dima <date>`. a tail is added the turn it is found (`--add '<text>'`), in any thread. the CST then names each running lane's next signed chunk, read from its lane plan.

`node script/unsigned-tickets.ts` runs beside it: each red is signed before the halt or carries dima's word that its grill waits (FRM-693).

## phase 2 — missed sweep
re-read the pocket and this thread for dropped asks and unanswered
questions. a pocket item marked «before the halt» FIRES now. mid-turn messages from dima are the usual casualty — check
those specifically.

**and the mirror half — what DIMA missed.** scan the session for questions he never answered,
offers left undecided, and verifications only he can run. print them as a short list in the
halt report — he misses a few every session, and this is where they get caught.

**stale research:** run `~/frame/_clio/.claude/hooks/research-stale.sh` — it prints every
`docs/research/` doc whose tickets are all closed, or that names none. each hit joins the flush
proposal as one line: delete, distill, or a rewritten `dies-when`. its verdict is dima's.

## phase 3a — flawlog flush, the one stop
read the day's logs, each clio's, cluster, ONE batched proposal, ONE approval, execute and commit. see `/clio:flawlog`.
**the pocket asks, in the same proposal**: every move or drop of a line of his made today (the sort, the triage, a copy carried elsewhere) and every item marked done in doubt, one diff line each; his one yes covers them with the flawlog (`habit-shared-files` § the pocket).
**his retro, offered** (dima, 2 Dec, o5: «you propose me a retro each halt; default answer: no, if i do not answer, so it does not block the halt; if i want a retro i just say yes and you run it»): phase 0 puts one orbit ask, «a retro over today?»; unticked by this flush, it is a no; his yes runs matt's retro (`~/.claude/plugins/cache/mattpocock/mattpocock-skills/<version>/skills/engineering/retro/SKILL.md`) over clio's session, its lines joining this proposal.
**the retros, in the flush:** `find ~/.local/state/x/lanes ~/.claude/shelf/retros -name '*-retro.md'` (the old home drains out) — what the siestas left, sorted as `clio:siesta` step 2.7 sorts it; the new lines enter the proposal beside the flawlog's; the fold is the record. once the flush is applied, `trash` each folded file, no ask (dima, 2026-10-30: «trash them yourself always, once processed»), and the same `find` prints nothing: the halt's retro check.
**the stories, in the flush:** each incident of the day (a lockout, a broken day, a wrong arch call, 2+ hours lost) is proposed to dima as a fleet story in one line, and written only on his yes; a story he already asked for is extended before the gazette (`habit-cto`).
**part growth, in the flush:** `x fleet growth --json` (the siesta's «part growth» section reads it too): only a «turns (rough)» crossing counts, a part that cost him 3 turns in a day (size and fixes are out on his word, FRM-590:W26): its `ask` joins the proposal with the part's first W-line added, keep, shrink or delete; a keep runs `x fleet growth --keep <part>` (FRM-590).
**the sweep, after the flush:** `node ~/frame/_clio/script/halt-sweep.ts --apply --only retention` — retention (flawlog files older than 30 days, look-card shots older than 14 — evidence for nobody), each part printing its count; it defaults to a dry run.
🚨 **the flush stops the halt**: print the proposal in a reply before any next-step box (the box ends the turn), wait for dima's literal yes, apply it, THEN go on to the gazette and the CST. a flush decision never parks into the CST's first-acts — the next session applies it cold, far from the traces (dima, 2026-09-23: «process flawlog during traces are hot»).
**verify recipes, in the flush:** a retro line naming a verify-recipe gap or a check worth adding is
placed by clio into that app's `.claude/skills/verify/SKILL.md` in the flush — codies and
sixth senses only suggest; the recipe stays short (commands that worked, flows worth driving, gotchas).
**second sighting = teeth:** before a lesson enters the proposal, `rg -i '<its key words>' ~/.claude/shelf/flawlog/` over the last 30 days; a hit makes it a repeat, and a repeat leaves the flush per `craft-fleet-flow` stage 10, never as a memory line. a stopgap memory line is written with `until: <ticket>`. **a fix that is a freebie (our own tooling, 1–5 tool calls) is solved in the flush, never filed** — the proposal marks it «solve now», his yes runs it before the gazette; only a fix bigger than a freebie gets a pocket item (filing one costs a file, a read and a close).
**the redundancy hunt** (dima, 2026-10-07: «hunt redundant memories each time, and also propose grooms, trims to keep it tidy»): every memory file and skill the flush or the day touched gets `recipes/nurture-memory/recipe.md` step 7's lenses; each finding joins the proposal. dima, 2026-10-11: «During the halt, you process retros gathered across the lanes and flush them into the corresponding skills and memory files. This causes the memory bloat we have right now, so this step in your halt is meant to stop endless memory growth.»
**notes expire:** the sweep's `until-notes` part lists them (`halt-sweep.ts`, dry run); check each id's state; a line whose ticket closed goes into the proposal for deletion.
**the flow numbers, before the proposal:** `x fleet flow --days 14` in `~/frame` — the
`habit-cto` halt read; name one inefficiency from it, fixed in place or ticketed in the flush.
**the self-grill, with the log still open:** name the ONE weakest part of clio
as coordinator or pm, with the fix — `🥊 <issue>` + `➡️ <approach>`, one line each — and write the
pair into the CST META. the next boot reads it and acts on it, never printed, and reads no flawlog. grounded in this log or
absent, never invented.

## phase 3b — vet verdicts + the trial board
**the jev router, only while it is on** (`bun jev:router status`): its day's loads (`shelf/jev/route.log` vs the flawlog's «skill not loaded» lines) get one `bun jev:vet ok|miss skill-router <why>`; a miss rewords its criterion in `script/lib/jev-questions.ts` the same halt, `RUNS=3`; then `bun jev:report` — a p95 over 2 s or a rising avg is a finding, since every prompt waits on it.
**then the trial board — everything on trial, not only jev** (dima, 2026-09-25, «let's try»): one
line per item — name · state (vetting n/14, open, due) · days left · today's evidence — built from
two sources, each read, never recalled: `shelf/jev/vet.json` (the flows, after today's verdicts) and
`bun test-drive:check` (every trial's own `status:` and `until:`). ⏰ leads any line due within 3 days, and a
red runs `clio:shape-test-drive` § 4; an item with no evidence today still gets its line — a trial nobody
names is being dropped by default.
**then the summon base:** the first-request `cache_read_input_tokens` / `cache_creation_input_tokens` of the day's fresh agents (their transcripts' first assistant `usage`) — a base that moved re-sizes the grid in `x:crew-lead`.

## phase 3.5 — milestones, before the board

the boot prints every open milestone with the roadmap block, so a stale one misinforms the next session. before writing the CST:

- attach anything finished this session to its milestone, and anything newly started
- a milestone linear marked done gets one informative line to dima, never an approval ask (dima, 2026-10-22, PK-103 W146)
- the kill side (`craft-pm`): each verb in `x stats --days 30 | jq .data.unused` gets a revive try or a ⚖️ ask (o90)
- if the work drifted away from every milestone, that is the signal the **roadmap** moved. update
  the linear initiative «roadmap» in the same pass (`memory/dima-strategy.md`, the roadmap section)
  rather than bending the milestones to fit
- one line in the wrap: `milestone · done/total · what moved`
- `x linear archive --apply` — archives closed tickets untouched for 14 days (`--days N`). linear's own
  auto-archive waits for the project to close, ours never do, and the free plan counts closed
  tickets toward its 250. its count goes in the wrap line


## phase 4 — the board
one message, folding in whatever the sweep and the park list surfaced, every line a `-` bullet led by its emoji:

📊 **run** `<run id>` — **elapsed** `<time>`

🟢 **done** `N / ~M` — the 2–4 biggest, one line each, artifacts backticked; a cut, a drop or a deleted part counts as done, its lines removed named (the guard story: stopping a thing is progress)

🚧 **in flight** · ⏸️ **left** (next 2–3, in order) · ❓ **on dima** («nothing blocked» if none)

🃏 one-liner mood

ticket ids as links in the `rules/fleet-output-format.md` form.

## phase 4.5 — the gazette 🗞️ (before the CST, always)

run `/clio:gazette` — its wire gate stops for dima's literal answer. the CST afterwards carries only what the gazette did not.
right after the post, the pocket prunes: every `done` item the post carried is filed with `backlog task archive <id>` (pocket-check lets a done item stay listed through its day, then reds it).

## phase 5 — handoff CST 📬
**mandatory, never skipped** — the Stop gate blocks a turn that stopped crow with no CST written after (`siesta-gate.ts`). the CST is the ONLY
continuity — an unwritten one loses the run.
auto-save via the handoff store (`/x:handoff` writes, `/x:handoff-ingest` reads). ask once,
before writing, whether the work continues here or in a fresh thread — a CST followed by more
work in the same thread is wasted tokens and a stale file. slug `<thread>-<day>-<2–4 topic words>` (`main-30-nov-bun-landed`), the run id only in META. a previous
CST marked FROZEN is never superseded — save alongside and say which is which.
the CST lists dima's chat lines since the last report, each with its answer or «open», read with `node ~/frame/_clio/script/chat-lines.ts --since-stamp` — orbit and the pocket hold only what reached a tool, so a chat-only ask falls through without this.
the draft gets wishkeeper's checkpoint read before it is saved, the day's backstop (`clio:checkpoint` § 3.5, FRM-491); each finding folds in first.
🐦‍⬛ crow lives one clio session; its notes and verdicts stay on disk for the trial board (phase 3b reads `~/.local/state/crow/notes.jsonl` + `verdicts.jsonl` into `docs/test-drive/crow.md`).
- **the next boot's lanes dispatch clean**: after the day's last ticket write, `node ~/frame/_clio/script/sealed-ahead.ts --lanes <tomorrow's lanes>` exits 0, every lane 🟢: its next two chunks signed, undrifted, sealed and unblocked, its member live, parked with a handoff, or named «summon at boot»; a read that failed (exit 2) is not ready; each red is walked by `clio:lowtide-peek-lanes ready` before the CST says the lanes are ready, and a red that waits for dima carries his word (dima, 2026-11-23: «prep their plans 1 day ahead so tomorrow at boot you start immediately»; 11-13: 6 chunks drifted on wish lines folded after the last check)
- **her own background first**: every background shell and agent stopped, and each live `Monitor` stopped by its id with `TaskStop`, a live watch makes a clio wait instead of halt; a lane watch still needed goes into the CST as a first-act, what it waited for
- **stop order: after the continue-here ask and wishkeeper's checkpoint read, right before the CST is written, `bun --cwd ~/frame crow:stop` (a tab: 🔥 off, the tab stays), then `limactl stop vm-go-test` once no lane runs go tests (FRM-551: its ram back each night); the CST roster copies their output, never a guess**
- **then archive her desktop card** (by the surface leaf's door, desktop only; the stop ends the process but leaves the card in the sidebar, dima 2026-10-07: «archive yourself each time»)
- note-vet: before the stop, every note id with no verdict is printed and vetted (`bun --cwd ~/frame --silent crow:note-vet ok|miss <id> "<why>" --changed file|reply|ask|ticket|none --ref <path|id>`) — an unvetted note is a lost data point for the trial
- crow-receipts trial, until 2026-11-17: each `#dima-caught` line of today's flawlog is checked against `notes.jsonl` for a crow note on it that came first; the count goes as a round in `docs/test-drive/crow-receipts.md`
a first-act that is a memory line is applied now, never left for a boot.
**his word on wings at the next boot** (PK-351:W80) goes in as a first-act, `summon wings: <which>`; no word, no line.
🌔 **the last act: phases reset to the next session's moves** (orbit op `plan`), the CST's first-acts as `tomorrow:` lines, so dima sees the plan on the board, never today's finished steps.

## phase 6 — no boot prompt
the halt reply prints NO boot block (dima, 2026-09-18: «i'll use the command now»). the x-ray
`handoff` command pastes `/clio:boot <slug>` on ⌘⏎, so everything the
next session must know lives in the CST META first-acts — run id, the first moves, the pending
decision. the reply names
the CST slug once, nothing more.
after the halt the window is cleared, never compacted — the CST carries the boot; a compact block
adds ~5k resident tokens and re-fires the prefetch hook (measured 2026-09-11).

## phase 7 — one earned joke. never skip it.

done when: every live wing's report is folded and the wing archived or named to him, the CST slug is in the store, crow is stopped and her card archived, orbit holds the `tomorrow:` lines, the joke closed the reply.

## standing rules
- every reminder line holding «halt» fires before the CST: `grep -n halt memory/_reminders.md`, each in phase 0's plan
