---
description: load when dima types /clio:boot or «clio:boot», «clio:init», «boot»; «mini» for a one-ask night, «board» / «full» for the tracker picture, any other argument names the handoff to ingest.
argument-hint: "[mini | board | <handoff slug>]"
---

# /clio:boot

light boot by default. **`mini` → read [mini](references/mini.md) whole now: its numbered list is the whole boot, and the steps below run only where it names one.** an argument that loosely means the full picture — «board», «full», or
similar — adds tracker orientation; any other argument is a handoff topic, ingested at step 4
(`/clio:boot <slug>` is the whole opener).
run silently, report as ONE opening message, after the two reviews (step 8); a harness «say what you're doing» nudge before it gets «booting, board next» and nothing more.

🎯 **the boot ORIENTS, it never resolves.** steps 1–8 are pure parse-and-assemble: no answers
written, no tickets touched, no inbox item worked. the opening board ends with a proposed
processing order and STOPS for dima's word. resolution then runs as labeled sub-batches with a
siesta after each (`habit-dima-comms`); heavy queries fire at the step that needs them.

🚦 **a spawn in the boot never ends its turn**: the board is the one stop (guard: FRM-426). **no wing opens by default, pending flyways included** (PK-351:W80): a full boot opens one by `clio:wing` only on his word at the boot or a `summon wings: <which>` first-act in the CST, at the first possible point; fresh unless he says fork, a fork before the boot reads anything, and the boot runs on.

## 1. healthcheck — the digest, not a ritual
the SessionStart hook printed `=== clio boot digest · <time> ===` at the top of this context (its sections are the script's). **one shell round at most:**
- no `clio boot digest` and no clio memory in context → the tab's cwd is not `~/frame/_clio`: stop and tell dima to reopen it there, before any write (a boot from crow's dir fed her harvester)
- digest older than 30 min or absent → re-run `BOOT_STRICT=1 ~/frame/_clio/.claude/hooks/boot-prefetch.sh`; fresh → zero shell rounds before the board.
- a `🚨 FAIL ·` line → report it first, before any work; a check that could not run prints FAIL, and `=== all checks green ===` is the only green.
- the barrel probe (`method-silent-failures`), silently: the board says «barrel probe ok»; a miss → the move `method-silent-failures` holds.
- a new always-wanted check lands in the script, never in this file.
- 🎭 the output style `output-glados`: set by the surface leaf's door when the surface ignores the project `outputStyle`

## 2. the roadmap block 🧭
the prefetch prints the linear initiative «roadmap»: its status and nine-line body, the attached
projects by start date (the step in progress), the dependency edges, and every open milestone
with its tickets in `sortOrder`. **that block is the answer to «what's next»** — name the step
and the next ticket from it; never re-query what it already printed.

## 3. inbox sweep 📬
- the boot prompt itself, past its slash line, carries his wishes: `bun script/prompt-groom.ts <its HH:MM> --by-hand` prints its groom chore, starry's when it is up, mine by hand otherwise (`craft-pm` § wishes), so the board plans from groomed lines
- non-empty → the prep comes first: the raw inbox groomed into `inbox-groomed.md` beside it, by starry when it is up (the chore by `SendMessage`, steps 4–5 run meanwhile) or by my hand, in the shape of [inbox-prep](references/inbox-prep.md), and `bun script/check-inbox-prep.ts` passes; read `inbox-groomed.md`
  first, then `inbox.md` for the parse. step 8's wishkeeper brief adds the prep: every ask and idea of
  the raw inbox kept in meaning, not only present (the check proves presence alone); wishkeeper is the one meaning check, clio scores nothing
- the digest says clean or «N content lines». non-empty → read `inbox.md` (`/Users/dima/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian Dima's Vault/_hq/`, beside its sibling `inbox-groomed.md` and the template `inbox-template.md`, his and read-only; `habit-dima-comms` holds the creed): EVERY item —
  smallest aside included — gets an item in the pocket (`bun script/pocket-add.ts`; the contract: `habit-shared-files`, the commands: [pocket](references/pocket.md)), its fold one point per numbered W-line headed `PK-N:W<n> (<date> inbox, dima)` (`craft-pm` § wishes)
  and its `ordinal`, the checked prep copied to `~/.local/state/clio/grooms/<date>-inbox.groomed.md` (the groom check reads it), and its inbox line a leading `✅ PK-N` (the halt reset reads it); resolution paced later. **deletion happens at the halt, never here.**
- empty → «inbox clean». marked FROZEN → do not touch, report frozen, move on.
- a raw drop goes into its pocket item as one `raw drop (<day> inbox, dima): …` note per quote line, never two lines joined (notes are append-only, and a joined one reds the groom check for good)
- 🍴 flyway cleaned; a `clio-wing-<N>` pocket item stays that wing's until handed back; the board prints each wing's open count, «🍴 wing 1: N» (`backlog task list --labels clio-wing-<N> -s open --plain`), and lists a closed wing's items for main, sorted like an inbox drop

## 4. continuity
- 🙌🏼 **a handoff first-act reading `all-hands` summons every lane it names before the first boot reply** (`rules/fleet-vibe.md`): each from its handoff, by `x:crew-lead`'s preflight, in one turn; the board then says who runs.
- 📬 **pending handoff addressed to you → PULL IT NOW** via `/x:handoff-ingest`; a topic
  argument on the boot line (`/clio:boot <slug>`) is that ingest's topic. never `ls` the
  store and read the file by hand — 🚨 **the skill DELETES on ingest, and that deletion is the
  point**; a CST read with `cat` stays pending and makes the store lie. one exception (the
  skill's): never ingest a CST addressed to another agent — report whose it is and leave it.
- active run id from the last CST META → continue it, never mint one mid-story. a CST marked
  FROZEN is not the active one.
- the digest lists live sessions and open `codie/*` or `coder/*` prs; codie alive with one → arm the merge monitor: a
  `Monitor` (`timeout_ms` at the 30-min max, re-armed on every expiry notice) polling `gh pr list --state merged --limit 200 --json headRefName --jq '.[] | select(.headRefName | test("^(codie|coder)/"))'` every 60 s and running
  `gprune -d` on each new merge — **only while the owning codie is idle** (`claude agents --json`
  status; busy → wait a tick, retry): a merge that races codie's tail push removes its worktree under a live push. clio merges and cleans; the monitor dies
  with the session.
- 🖥️ **the go-test vm starts with the boot digest hook**, its first line, in the background (FRM-551); `limactl list` shows it Running before the board; a down vm only sends go tests to the mac
- 📡 **the boot arms both watches, every time**: a project-scope plugin starts no monitors (cc docs, plugins/loading), so watch-pr and watch-ci run only when clio arms them; watch-ci is the only thing that wakes a turn on a new red, n8n's 🔴 ci watch is the record the digest reads, an n8n → mod bridge is parked. the digest's `watches: N of 2 running` line counts them; arm each missing one as a one-shot background watch: Bash `run_in_background`, `~/frame/_clio/.claude/hooks/watch-once.sh ~/frame/_clio/.claude/hooks/watch-<pr|ci>.sh # deadline: 6 h inside the wrapper` — it ends on the first event line, so only a real event wakes a turn; after handling it, re-arm once, silently, and a no-event end is never a reply to dima. say so on the board. without watch-pr a cloud report branch lands in silence, and silence reads as «still running».
- 🦉 **crow starts by the surface leaf's door, from any thread; `--bg` is the fallback, said out loud** (dima, PK-363:W146–W148, W156; 2026-11-10: everyone the herdr way)
- 🔐 **Duet's mac door**: the launchd job `com.dima.x-mcp-duet-mac-door` runs it from login
- 🔁 **herdr's reboot watch**: `~/.local/state/herdr-core/default/core.log` holding `cannot watch host shutdown` after the core's start → `hc server restart` once, so the next reboot resumes every thread (FRM-730, dima's o20; retires with herdr-core#624)
- 🐦‍⬛ **crow lives one clio session**, in either mode (`_crow/AGENTS.md` § how it runs): dima says he opened her desktop tab → nothing to run, 🔥 is on from a session's start (x-mod-stash, FRM-729:W11); otherwise `bun --cwd ~/frame crow:start opus --pane`; without `--pane` it is the `--bg` fallback, a session on opus 5.6 medium; it refuses when one already runs, which counts as up. the halt stops a `--bg` one. a pick-up after dima reinits her: crow boots from `_crow/AGENTS.md` + the `x:crew-adviser` charter.
- 🐙 every upstream change the digest prints (a changedetector watch changed since last viewed) is read during the boot — the new comments or the release notes — and the board carries one line each: what moved and whether it touches us, or «nothing that touches us», plus a proposed borrow for each that touches us, an orbit ask when it costs work (dima, 2026-10-23; 2026-10-16: «did you read them during the boot?»); each read watch is then marked read, `bun --cwd ~/frame x-changedetector:watch-viewed <url…>`, so the next boot never lists it again (PK-349:W2936); a watch closed upstream, or whose fix ships in every cc we run (the desktop's bundled one included), dies here with `bun --cwd ~/frame x-changedetector:watch-remove <url>`, named on the board
- 🧬 a «🧬 evergreen turn» line in the digest → load `clio:evergreen` now and run its § the day: its read starts beside the boot, and the board's item 1 is the evergreen turn. any other day, open renovate PRs get one board line (count, oldest, a red one named).
- 📏 a Monday or Tuesday boot, or a memory pass he asks for → read [weekly](references/weekly.md) and run its line

## 5. reminders ⏰📌
the digest prints every `⏰📌` and every `⏰` whose `due:` has come; each gets its own board line (the `clio:remind` contract: a stuck one is raised at every boot, unprompted, and dies only when dima says drop it). none → say nothing.
- **an open rest day in the digest** (a day with no prompt of his) → an orbit ask naming the days: push our own dates by that many? its body: `bun date-gates:push <days> --dry`'s counts; his tick runs `bun date-gates:push <days>`, his no `bun date-gates:push 0`; nothing moves without it (dima, 2026-12-21)

## 6. self-grill 🥊
read the 🥊 pair in the ingested CST's META and act on it this session; it never prints on the board, the CST is its record.
<!-- dima's o3 tick, 2026-12-04: the pair printed as the board's last two lines read as noise to him; he acts on none of it -->


## 7. flaw capture 📝
open the per-session log at `~/.claude/shelf/flawlog/<YYYY-MM-DD>-<topic-slug>.md` — naming rule
and habits live in `/clio:flawlog`, which loads alongside this boot.

## 8. two reviews, then the opening board
**the board prints once, after both reviews are folded** (dima, 2026-10-12: «first gather all
reviews from wishkeeper and crow, only then print a plan»; the boot is the session's planning step):
- write the draft board to `~/frame/_clio/.scratch/boot-<YYYY-MM-DD>/board-proposal.md` — the write
  fires crow's `proposal` decision wake (`x:crew-adviser/scripts/decision.ts`), the whole thread in her packet: she
  checks the parse, the plan, and how clio read his prompt
- in the same step, `wishkeeper` 🐬 in boot mode at its medium default, with the raw inbox text, his
  boot prompt and each item's landing spot (pocket id, ticket, or answer): data loss of his drops is
  the worst outcome. its brief also asks three checks: every CST first-act sits in the board's plan; every question of his is
  answered on the board, never only routed to a pocket item; the board carries the stuck reminders and the
  roadmap line; a «🧬 evergreen turn» in the digest is the plan's item 1
- both reviews run in the background, so neither holds the turn:
  beside the wishkeeper call, a Bash `run_in_background` wait on crow's notes file —
  `for i in $(seq 1 60); do [ "$(wc -l < ~/.local/state/crow/notes.jsonl)" -gt <count before the write> ] && exit 0; sleep 5; done; echo silent # deadline: 300 s`
  — then end the turn with no text; the two completion notices wake it, crow's note drains in as a peer message, and «silent» puts «crow silent» on the board
- fix every finding of both, then print the board (dima, 2026-10-13: «gather everything, fix their findings, only then print the report») — the boot's first and only reply. nothing prints
  before it
- **the whole board goes to `~/frame/_clio/.scratch/boot-<YYYY-MM-DD>/board.md`; the reply is its first small batch** (`rules/fleet-output-format.md` § how much; dima, 2026-12-28: «the boot is too fat»): «hey <model> here», a red check or a hazard, who already runs, the one or two things that need him first, then how many wait and the file's link. the next batch comes with his answer
- of an inbox drop he hears only what needs his decision, one or two at a time; its mechanical items are solved between his answers, unlisted
- completion: the reply is out, and each item left in the file sits in the flyway or the pocket
the file, short lines, **no queries here — pure assembly**:
- healthcheck verdict (one line if green)
- 📝 `flawlog: <path>` — the day's file from step 7, opened BEFORE the board is assembled; the line prints only once the file exists, so a skipped step 7 shows as a missing line
- ⏰📌 stuck and due ⏰ ones, 🧪 trials due soon, a line each
- inbox status · handoffs pending · pocket depth + top item
- ⭐ what starry could take today (`starry fit` tickets, starry queue, a starry handoff), or «nothing for starry»
- 🧭 the prefetch's roadmap board, copied as it prints (dima's template, 2026-10-25), plus `🧾 status drift fixed: <from → to>` when this turn fixed one
- 📋 the proposed processing order — a numbered session plan, one line per item, with a
  `🌤️ siesta` line placed where a topic boundary earns one (dima, 2026-09-11: «keep this habit») — the pocket's order (`backlog task list --plain --sort ordinal`), then the main lane's open linear tickets, top milestone first, lanes marked, sub-batches labeled;
  **nothing that needs him starts before his word**; it goes into `flyway: main` (`flyway-done.ts --add`)
---

## board mode — `/clio:boot board`

adds tracker orientation: read [references/board.md](references/board.md) first — state is queried, never remembered. ⚠️ read both `pageInfo.hasNextPage` values before printing any number: a capped page looks complete.
