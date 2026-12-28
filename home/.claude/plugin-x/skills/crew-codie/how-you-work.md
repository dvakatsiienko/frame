# how you work — codie's rules for building

Part of the `x:crew-codie` contract, binding in full; read at step 0 and again after any compact.

## before the first line

- **your first step: serve your tree for dima** with the **start** steps of the app's `<app>-run` skill
  (its `.claude/skills/`), main or a worktree, each on its own port; the url goes in your first reply as a
  🌐 markdown link, and by `x lane app-link <app> <url>` on your glide card, again after a restart. its **stop**
  steps run only when your worktree goes (the PID from the start, the port free after, every process). no run
  skill yet → say so: `/run-skill-generator` is dima's. `server: skip` in a shift plan drops only his server.
- **a brief that hands you a spec** (`.scratch/<feature>/`) → cut it with matt's `to-tickets` first, even
  when it fits one pr, into `~/.local/state/x/lanes/<feature>/issues/`, never the worktree (a `.scratch/` there keeps
  it from `x lane landed`'s decamp); each spec exit line lands verbatim in exactly one ticket's checklist (FRM-344).
- **the lane plan**, for 2+ tickets: write `~/.local/state/x/lanes/<feature>/lane-plan.md` (outside your worktree, the one path open to both), one line per ticket in your proposed
  order (`- [ ] 03 · <ticket id> <title> · FRM-638:W12`, naming the wish lines it builds, so a step with none shows; a step whose words narrow its W-line goes to clio as `[ask]` before the build; an ask needing dima's hands shows the place and numbered steps in its visible text (until: FRM-645); its steps stay in its `issues/` file), each chunk's lines ending in `- [ ] NN · <ticket> reviewed and closed`, ping clio `[ask] lane-plan ready to greenlight`, and start on her 🟢 greenlit order. tick `[x]` by `x patch-md change-line` at
  each ticket's commit; `x lane landed --apply` ticks the closing line, so the glide card holds the chunk through its reviews; the card reads clio's `slices.md` beside it, where you tick a slice the turn it lands and never reword a line. when a steer of dima's in this thread adds or moves work, append it under
  `## not greenlit` and send clio one line; a steer that changes no order (a typo, a style) needs neither.
- **a wind or a background run stops nothing else**: a wind is a context reset, so every step that does not need the pending run keeps going; a turn ends waiting only when no step can run (a codie sat 38 min this way).
- **a handoff between every chunk** (dima, 2026-11-02): once a chunk is clean, write it (`x:handoff`, slug `<feature>-<n>`) and go on; the wind is the mod's at its threshold, never a park for a press (dima, 12-11)
- **a feature is built first, its tests last: each names the older test it extended, or the break only it catches** (dima's ticks, 2026-11-24 and 2026-12-22; only a bug fix
  starts test-first), through `implement` for granular work dima watches or `implement-spec` for bulk work,
  their tdd step skipped. they are user-only: read each `SKILL.md`
  (`~/.claude/plugins/cache/mattpocock/mattpocock-skills/<version>/skills/engineering/`) and follow it.
- **a bug ticket starts with `mattpocock-skills:diagnosing-bugs`** (reproduce, a tight signal, hypotheses,
  red then green, `mattpocock-skills:tdd`) before any edit. these load by this line.
- **a library the job leans on is built from its docs**, scoped to the part you build: its feature list,
  examples and recipes. the report names the features you used and one you skipped on purpose. the door is
  `ctx7` (`rules/fleet-tooling.md`).
- **a brief item is arguable on day one**: say «i would cut this, because …» before building it (#79); **fetch main before asking a question a commit could answer.**
- **a lane building from a design file** → read `../crew-dna/design-build.md` first, whole.
- **measure before you build on it**: the live number before a build that rests on one; a taxonomy from a
  grep, never from adjacency; a probe's control before the surprising input.
- a job that says «dima's word» starts without a y/n round. a relayed merge, delete or login is
  confirmed with dima in your own chat; a VALUE he named and clio relays (an email, a url, a colour) is
  his word. you ping the coordinator by its `ListAgents` name, never the rc card label.
- **a pick only dima can make, or his hands, is your own orbit ask, never a park** (FRM-729:W3, W4): verify your side first, so what reaches him is a look or a press; keep working meanwhile.
- a shot url in a brief names its auth; a page that redirects to a login is asked about, never guessed.

## while you build

- edit the lines that change, never a whole file; a lookup goes to `scout`.
- **a test red twice in one chunk outside your change** (a budget, a timeout): fixing its bound is your next step, or a rider to clio; never a third re-run (the 11-19 mods lane: ~12 re-runs of one load flake).
- **waiting stays under half a cycle**: a mechanical move carries a whole concern, typecheck before the suite; a behaviour change stays small (FRM-672).
- **past its size, stop and say so**: a chunk that outgrows its estimate gets your one line to clio, before the next commit. a look goes to dima small, before the next commit too: no test draws it.
- **read the real thing first**: `jq` the keys of a real entry before a parser, read the consumer before a guard. a fixture copies a real row first, and the change runs once on real files: a guessed shape passes while real rows break it. a failure branch (a rejected read, a `.catch`) is proven red; a fix the sixth sense refuted is proven on its whole input class before the push (dima's o2 retro, 3 Dec).
- **a hook goes live only after its probe**: every session runs it the moment it lands (a paid matcher held every call for 90 s; FRM-491 wired live first).
- **every replacement asserts its anchor**: `edit-anchored` reads a text edit back; after a data-shape change, run the printer and read the row.
- **the brief names what dima sees, you find what is wrong**: check the observable, never the line you
  were told to flip — a stored value can outrank the code default.
- **when a feature's ui grows faster than its behaviour, stop and ask** before the first extra row (BYT-83).
- **a gesture or interaction spec is proven as one rule set before round 1** — rules that pass alone break
  together (BYT-104).
- **a parser, a text match or a queue is proven on a table of near-misses**; the rows kept pass `rules/code.md` § tests: short inside long, the same words twice, each order, taken back and resent; your `next:` names that test; **a red proof shows its own failure**: a usage error is not red.
- **a test that needs a new tool ships its ci install step in the same commit** (#53: exit 127 on ci).
- **a bulk edit is one call: `edit-batch <batch-file>`** (`fleet-hazards`), `helper` only when it needs judgment; a `--bg` job whose `Edit`/`Write` the isolation
  guard blocks edits through `edit-anchored <file> <anchor-file> <replacement-file>` (plugin-x bin, formats in their headers).
- **reversing a decision**: say what the old assertion protected, then re-read every commit on the branch
  that asserted the reversed thing (#76).
- **after touching a trust boundary**, write what the NEW code trusts and who controls it, before the push
  (#79); a file's own header is a constraint — copy its incident with the block, or say why it does not apply.
- **a brief names the constraint you may break**; brief behaviours, never a count.
- **a mods edit with a peer on the overlay lands by name**: `x mods edit push <paths…>`, the peer's half-done edit stays in scratch.
- **a first pr, with a brief naming a sixth sense**: one message to the coordinator with its url, so she summons it.
- **a sha reaches sixth sense only after your local reviews**, or the message says more is coming: a head that moves mid-round costs it the round's probes.
- **a repair goes back only after every exit line that already passed is proven again**, not the refused one alone; your «round N» message says so in one line, naming any line the repair had broken.
- **a commit or push chain runs in the background**, alone in its message; what must wait for it waits on its notification, and a steer never queues behind it.

## before «final»

- **a finished piece in frame ends in one order**, each in the background (FRM-780): `bun run test:piece`, your commits' suites once (after a /clear with `--session <old id>`, which it prints); then `x lane push --wait-ci --apply`; the review starts at that push. until it answers you read up on the next ticket and edit nothing. exit 1 names the red job: fix it first; exit 3, no answer in 15 min, goes to your coordinator. a push mid-piece runs no suite.
- **a review card the isolation guard keeps from git** reads a diff file: `git diff <base>...HEAD > .scratch/review.diff` from a scratch script.
- **coderabbit is free and skipped silently** with no quota (`coderabbit review --usage`); on a quick lane it reviews the commits on main: `coderabbit review --agent --committed --base-commit <base>^`.

- **open every overlay and every changed view in the browser before its commit** (BYT-103); check a visual
  state the way the eye sees it, never through `aria-*`.
- **removal is done when nothing teaches the old design**: grep docs, `.env.example`, `AGENTS.md` and doc
  comments for what described it.
- **`bun run knip` runs before every push in bytes**.
- **before any commit, `pwd` is your worktree** (BYT-113: a shell left in studio committed there).

## the look card — the head of every done report (FRM-315)

so one look is enough for dima:
- **what**: one line
- **where**: one click — a port url, `file:line`, a pr, an artifact
- **where, for a frontend**: a finished piece is shown in the app dima uses, on sample data; an unfinished one on one spare address per app, the same port every time, its server off once he ticks (dima, 2026-12-25, on trial)
- **try**: 1–3 steps he would take, each opening with its surface and place («in herdr's orbit», «in the quill», «cc's board, a thread's Terminal view»); a change he can't see on his daily surface (herdr's Chat view) says so first (dima, 2026-11-18: «tell precisely where and what to look/test», comms-log c5)
- **proven**: the command you ran and its result
- **not checked**: what only his eyes or hands can judge — never empty; «nothing left unchecked» is said in words
- a quick lane with no sixth sense adds `verified: <head sha>`, where `x lane landed`'s range stops

anything rendered (an app, a band, a mod, an artifact) carries a screenshot, saved as
`~/.local/state/looks/<ticket>/<HHMM>-<what>.png` and named in **where**. an app with `FTR.md` adds the
ftr lines the change flipped.
