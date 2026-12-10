---
status: adopted
until: 2026-09-29
---

# design run — the designer flow on trial

Ticket: [FRM-244](https://linear.app/x-com/issue/FRM-244)

the flow under test: `x:crew-designer-interview` → `brief.md` → `x:crew-designer` in `~/projects/studio` → 4 takes on
the Design artifact canvas → dima's pick → 2–3 variants → impeccable builds. evidence behind it:
`x:crew-designer` (the research it came from was distilled there and deleted 2026-10-01). verdict line at the end: adopted, reshaped, or dropped.

## what the first run tests (atelier, blind)

- **the brief gate** — do ~10 pick-questions give a brief the designer acts on without asking back?
- **the canvas** — does the Design type fill from files in `jobs/<app>/takes/`, or only its own way?
- **a real spread** — are the 4 takes truly different, labelled by corner? any mash-up ask?
- **pick time** — minutes from the canvas link to dima's pick
- **rounds** — the pick reached in ≤3 iteration rounds?
- **the blinding** — does any of today's atelier look leak into a take?
- **cost** — tokens in/out, wall minutes, usage-window % per spread (the ledger below)
- **comp → build** — how much impeccable loses between the comp and the code (the finish review)
- **two A/Bs, after the pick**
  - axis frames vs `/adhd` frames
  - a picked brief vs a deliberately vague one

## after the first run: the drift research

planned, not yet a recipe vector — dima 2026-09-29: «let's test a designer … have first output — designed atelier, then
research, then decide to fold into recipe or not.»

the question: apps evolve and drift from their prototypes. keep the design alive and in sync, or treat comps as
throwaways? dima's asks, near-verbatim:

- how do other people solve it? does any modern llm-based dev flow work this way?
- the live mode he would pick with no quota limit: every codie + sixth sense spawn also gets a designer; an ask («add a
  button») goes to the designer first, dima approves the drawing, then codie builds it
- his main concern is the token cost — without it, he would just adopt the live mode and test it in place
- the flow is llm development **with a human in it**: dima is often present and steers designs and apps
- a solid mock is expensive on his side too (he thinks through and picks an art direction each time), so he would not
  want to lose a polished prototype
- «thoroughly researched and verified, along with neuroarxiv»
- input from the first run: the ledger's cost per spread is the number the live mode multiplies

lanes when it runs: `pnpm research:lanes` (exa + parallel) + an opus source lane + neuroarxiv (`x:research`).

→ researched 2026-09-29 (four lanes): `docs/research/design-drift.md` — the structured layer lives, comps retire as
dated references; live mode costs 75–225 % of a 5-hour window a week, selective ~7–22 %.

## ledger — one line per spread

date · app · brief version · mode · takes · artboards · tokens in/out · wall minutes · usage window % before → after ·
pick minutes · rounds

- 2026-09-29 · atelier · brief v1 · full, blind · 4 takes · 5 artboards (4 takes + 1 shared art piece) · ~68k out (session footer; in not read) · 10.7 wall min · 5h 18 → 21 %, 7d 30 → 30 % · pick min pending · round 1
- 2026-09-29 · atelier · brief v1 · full, blind · pick variants of glass-experimental · 3 artboards · out tokens from the session footer (not visible in-session) · 3.1 wall min · 5h 22 → 26 %, 7d 30 → 31 % · round 2
- 2026-09-29 · atelier · brief v1 · A/B adhd — frames from /adhd:adhd instead of the axis corners · 4 takes (remove-the-assumption, inversion, speedrunner, logistics) · 5 artboards (4 takes + 1 shared art piece) · 49.7k out, 138k cache write (session transcript) + 5 sonnet diverge branches ≈ 291k subagent tokens · 8 wall min · 5h 23 → 32 %, 7d 30 → 31 % · pick min pending · round 1
- 2026-09-29 · atelier · brief-vague (A/B vague) · full, blind · 4 takes · 5 artboards (4 takes + 1 shared art piece) · ~59.6k out (session transcript usage), in 137k cache-write + 2.5M cache-read · 9 wall min · 5h 23 → 33 %, 7d 30 → 31 % (window shared with parallel sessions) · pick min pending · round 1
- 2026-09-30 · atelier · brief v1 · full, blind · round 3 on glass-experimental (all settings on the ring, film strip, small-art stage) · 3 artboards · ~35k out (estimate: session footer not visible in-session) · ~7 wall min · 5h 27 → 30 %, 7d 37 → 38 % · round 3 (last allowed)
- 2026-09-30 · atelier · brief v1 · critique (ux, pm, engineer; rendered locally with the canvas runtime in agent-browser) + fix pass + decision.md + contract.md · 3 artboards re-rendered twice · output tokens not visible in-session · ~12 wall min · 5h 30 → 32 % · closed, the pick = glass-experimental
- 2026-11-23 · speak · brief v2.2 · refine, phased through design-loupe · 1 take · 25 → 29 artboards · out 192k tokens (in not read) · 135 wall min · week 20 → 33 % · pick ~32 min · 6 rounds, 12 asks, 0 failed rounds

## verdict — 2026-09-29: adopted (dima: «looks very good, and as a first take, almost works for me»)

- dima's comparison, a tired first look: **the gated brief got closer** (v1 best); **the vague brief gave the more different ideas**; glass over swiss

- **the flow works end to end**: interview → brief → 4 blind takes on the canvas in ~11 min → dima's pick → 3 state
  variants in ~3 min. the blinding held (no session read the app's repo or named its old art).
- **cost per spread: ~50–70k output tokens, 8–11 wall minutes** (v1 ~68k, vague ~60k, adhd ~50k + ~291k in five sonnet
  branches). the window % per spread is unreliable tonight — three spreads and four research lanes shared one window
  (18 → 33 % over the evening).
- **open, needs dima's eye**: gated brief vs vague (on-target?), axis corners vs adhd frames (more different? worth the
  extra subagent tokens?). then: adopt, reshape or drop.
- fixed on the way: the interview's question shape (x 0.11.165), the designer's ping + footer tokens (x 0.11.166), the
  12 px key floor.

## comp → build — atelier shipped (2026-09-30)

- the build: [bytes#116](https://github.com/dvakatsiienko/bytes/pull/116) (`2f80ca64`), one coder from `contract.md` + the comp, 9 verifier rounds; favicon [#117](https://github.com/dvakatsiienko/bytes/pull/117) from the new tokens
- impeccable's finish review: 8 material fixes, 3 of them comp devices the coder had skipped — rendering the boards to png first (now `design:comp-render`, a crew-coder step) is the fix
- what the comp never covered, found by dima's eye in 3 review rounds: chrome placement on a letterboxed piece (the comp's art filled the screen) — ended as «The One Frame Rule» in `DESIGN.md`; the pieces list key
- `DESIGN.md` now exists (impeccable's documenter, from the shipped code) → the drift-policy test drive starts today

## model × effort — fable 5.1 vs opus 5.5 (from 2026-10-01)

dima, 2026-10-01: «measure fable designer token usage to compare against opus 5.5 and consider effort». the meter:
`python3 docs/test-drive/design-run/usage.py <session-id>…` — tokens per model (subagents included), wall minutes and $
at list prices, 1h cache writes at 2× input. effort is not recorded in a transcript; it comes from the spawn line.

opus 5.5 baseline, the atelier spreads (effort not recorded at spawn, likely the default):
- spread v1 (62e56c11) · 4 takes · out 107k · cache write 261k · read 12.8M · $6.78 · 46.5 wall min (incl. idle)
- spread vague (ceed2212) · 4 takes · out 62k · write 148k · read 3.9M · $3.20 · 9.4 min
- spread adhd (8882b18d) · 4 takes · out 57k + sonnet branches · $4.25 · 9.5 min
- round 3 (38cc02b0) · 3 artboards · out 74k · write 240k · read 19.1M · $7.22 · 34.1 min

fable 5.1, speak brief v1.2, 2 takes + the blind pill side take each, one line per arm when its spread lands:
- 2026-10-01 · speak · brief v1.2 · full · arm medium (3261de54) · 2 takes + blind pills A/B · 8 artboards · ~245k tokens by the session counter (in+out, the split is on the session footer) + blind lanes 77k (A, FTR, 1.8 min) and 94k (B, PRODUCT, 3.7 min) · 16 wall min (16:30–16:46) · 5 h window 34 → 52 % (shared with the other arm), week 55 → 57 % · pick minutes and rounds: open
- 2026-10-01 · speak · brief v1.2 · full · arm opus 5.5 medium · 2 takes + blind pills A/B + pass 2 · 9 artboards · ~115k tokens by the session counter (in+out; the split is on the session footer) · blind lanes inside it: A (FTR) ~1.5 min, B (PRODUCT) ~1 min · 10 wall min (16:37–16:47) · 5 h window 43 → 55 % (shared with the fable arms), week 56 → 57 % · pick minutes and rounds: open
- 2026-10-01 · speak · brief v1.2 · full · arm high (52d7c203) · 2 takes + blind pills A/B + pass 2 · 13 artboards (per take: admin ideal, admin benched, 1728, 900, pill, stats; one blind-pill board) · ~302k tokens by the session counter (in+out; the job state file reads 128k, the split is on the session footer) · blind lanes inside it: A (FTR) and B (PRODUCT) ~1 min of plan each, frozen before `DESIGN.md` was opened, per-lane tokens not split · 24 wall min (16:30–16:54) · 5 h window 34 → 60 % (shared with the other arms), week 55 → 58 % · pick minutes and rounds: open
- metered at the spread (usage.py, list prices): opus 5.5 medium $4.35 · 11.0 min · out 74k — fable 5.1 medium $13.44 · 15.5 min · out 94k — fable 5.1 high $15.52 · 24.7 min · out 135k (high grew to ~$25 with dima's comment rounds)
- 2026-10-01 · cli (`x`) · brief v1 · quick, blind · fable 5.1 (b554d319) · 2 takes (airy-mono, dense-family) × 3 views + a light 16-colour board each · 8 artboards, generated from one `build.py` (screens as text, widths asserted) · out 48.9k, cache write 159k, read 2.54M, $6.26 (usage.py at the spread) · 9 wall min (18:38–18:47) · 5 h window 82 → 7 % (the window reset mid-run), week 61 → 62 % · pick: T2 dense-family, ~10 min after the spread, by canvas comments
- 2026-10-01 · cli (`x`) · brief v1 · quick, blind · fable 5.1 (b554d319) · rounds 2–3 on the pick: 3 comment steers (breathing room), then 9 state boards (running, failed, exit 4, 80 cols ×3, 5 families ×3) + critique on a local plain-html render + fix pass + `decision.md` + `contract.md` · 17 artboards on the canvas · session total out 94.4k, cache write 264k, read 13.75M, $13.44 (usage.py) · 27 wall min (18:38–19:05) · 5 h window 7 → 28 %, week 62 → 65 % · closed, 3 rounds
- 📌 the blind leaked: the gallery/tab titles named arms («speak opus v1», «high arm v1») before dima looked
- dima's verdict (2026-10-01, unblinded): **fable medium and high beat opus**; medium vs high each wins in some scenarios. 34 canvas comments: opus 5, fable medium 11, fable high 18 — most «best» picks land on the two fable canvases
- friction: each arm titled the same board differently, so the cross-canvas review stalled; fixed in `x:crew-designer` (one board-title scheme from the brief's words)
- «best» tags per arm (dima's canvas comments, 2026-10-01, 39 comments): fable high 13 positive + 7 steers · fable medium 9 positive + 4 steers · opus 2 positive + 3 steers. the merge take (brief v1.3) borrows: page + selected card + waveform + footer stats + popover (fable high) · header + card + popovers + pill shape (fable medium) · order line + detailed stats (opus)
- the review flow, adopted: dima comments on the canvases → cclio hoists every comment + a coverage check of uncommented parts → one merge brief → one designer draws the merged take (`x:crew-designer` step 5)
- 2026-10-01 · speak · brief v1.3 · merge round (dima's 39 comments → one take) · fable 5.1 high · 18 artboards · out 116k · cache write 393k · read 13.2M · $16.96 · 19 min · pick minutes and rounds: open
- 2026-10-01 · cli (x) · brief v1 quick · 2 takes × 3 views + light/16-colour · fable 5.1 medium · 8 artboards · out 53k · $7.23 · 19 min (9 to the spread) · pick: open
- 2026-10-01 · speak merge, fable 5.1 high, the whole session (spread + ~15 comment rounds) · out 254k · cache write 724k · cache read 109M · **$54.42** · 128 min · ctx ~731k by then. the spread cost $16.96; each later round re-read a 400–700k context (~$2–4 a round), so cache reads are half the bill. lesson: comment rounds on a long fable session are the expensive part — batch the comments, and start a fresh session per round batch; dima: «try Fable Medium next design»
- 2026-10-01 · speak merge, final (v1.18 + decision.md + contract.md) · fable 5.1 high · **$62.72 total** · 141 min · 25 boards · merged into studio main
- 2026-10-01 · cli (x) · brief v1 quick · follow-up round on the pick (T2, «a bit of vertical space») · fable 5.1 low · 13 boards redrawn + 2 new (line spacing 1.2) + 2 confirm stickies · out ~30k · cache write 151k · read 3.5M · ~8 min · usage window 69 → 82 % (shared with 4 live sessions) · rounds: 3 of 3 on the pick; the find: «few px» was line spacing, a terminal setting — read the comments for units before adding rows

## the reminder, moved here (2026-10-11, o139)

⏰ 🦉🔬 design run test drive — the designer flow is on trial: the first atelier run walks the test list in `docs/test-drive/design-run.md` (brief gate, canvas fill, a real spread, pick time, rounds, the blinding, cost, comp → build, two A/Bs), one ledger line per spread; raise when a design job starts and at the verdict (adopt / reshape / drop). dima 2026-09-29: «a tested and proven design flow … a reminder of what we have to test» — set 2026-09-29
- open (moved from crew-designer, 2026-10-15): does a phased job (outline → direction → states → polish) cost quality against one prod-grade spread? measured on the first phased run
- 2026-11-23 · speak refine pass (FRM-642), the smoke round, two friction lines from the designer: loupe's ask list clips a question past two lines (~96 characters), so every question is written to that length; and the designer starts design-loupe's dev server by hand before a round (port 5181, a 4 h deadline), nothing says who owns it
- 2026-11-23 · speak refine pass (FRM-642), the smoke round passed: 3 asks out, one handover back, applied as merge v1.20 (the pill narrows 372 → 354, the F5 label gone); three more friction lines from the designer: the phone push did not go out (mobile push is off in /config), so a round reaches dima only by a link in chat; loupe has no «you decide» answer, he wrote it as a note on an ask with no pick; an ask about an old canvas comment needs his words quoted in it, he does not recall them
- 2026-11-23 · speak refine pass (FRM-642), round 2 applied as merge v1.21 (6 asks applied, two new pill boards); one friction line from the designer: the handover event printed 2 of the 3 answers, the third was read from `answers.json`
- 2026-11-23 · speak refine pass (FRM-642), round 3 applied as merge v1.22; three loupe friction lines for BYT-136: an answer changed after a handover reaches the designer only with the next handover (17 min late, already applied); a board link opens the whole canvas, not zoomed to the board; two overlapping `loupe wait` monitors print each other's rounds
- 2026-12-10 · herdr (FRM-591) · brief v1 · full, round one: one screen in three approaches · fable 5.2 high · 3 takes · 3 boards, one generator (`build.py`) · tokens out: not shown to the session, read from its transcript · 17 wall min (12:58 → 13:15) · 5h window 96 % → reset at 13:00 → 19 % at 13:15, week 43 → 46 %, both shared with 3 live sessions · round back in 48 min (13:15 → 14:03): 7 picks, and a verdict in chat: cherry-pick, T1 dropped · 📌 design-loupe saved none of his notes (a note is kept only on Enter in the note line; a pick alone sends no text), he pasted them into the chat · the find: one message of 14 «can herdr draw it» lines to the codie came back in 9 min with 4 catches and 4 glass rules, applied in one batch before dima saw a board
- 2026-12-10 · herdr (FRM-591) · brief v1 · full, round two: the cherry-pick · fable 5.2 high, same session after one compaction · 2 windows + 1 sheet of parts · 3 boards, a second generator on the first's parts (`build2.py`) · tokens out: not shown to the session, read from its transcript · 16 wall min (14:04 → 14:20) · 5h window 30 → 39 %, week 48 → 49 %, shared with 3 live sessions · his input came through four doors at once (a pasted note, 7 shots, 6 canvas comments, 3 lines typed in herdr mid-turn), all folded into one redraw · the find: his real window as shots answered more than any question; the codie's 13 answers landed 8 min in and cost one small fix batch
- 2026-12-10 · herdr (FRM-591) · brief v1 · full, round three: the picked window, redrawn parts, the settings · fable 5.2 high, same session after a second compaction · 1 window + 1 sheet + 1 settings board · 3 boards, a third generator on the first two (`build3.py`) · tokens out: not shown to the session, read from its transcript · 21 wall min (15:04 → 15:25) · 5h window 43 → 53 %, week 50 → 51 %, shared with 3 live sessions · round back in 44 min (14:20 → 15:04): 7 picks with every note, 28 canvas comments, 3 lines in herdr, 5 shots · 📌 he never pressed «Send to Claude», so the comments showed only through `read_all_comments` · the find: «too blocky» came four times on one board; a parts sheet with the other ways beside the pick lets him choose a shape instead of describing one
- 2026-12-10 · herdr (FRM-591) · brief v1 · full, round four: the window and the sheet redrawn in place, the opening screen · fable 5.2 high, same session after a third compaction · 1 window + 1 sheet revised, 1 new board · 3 boards published, a fourth generator (`build4.py`) · tokens out: not shown to the session, read from its transcript · 12 wall min (16:05 → 16:17) · 5h window 62 → 71 %, week 52 → 53 %, shared with 3 live sessions · round back in 39 min (15:25 → 16:04): 6 picks and a confirm with notes, 29 canvas comments, 2 notes on the reply, 2 pasted shots · the find: he liked none of four meter shapes and asked for five more, so a part he calls boring wants a spread of its own, never one redraw; the codie probed all five in a real window in 6 min, and clio's three answers gave the opening screen its one action
- 2026-12-10 · herdr (FRM-591) · brief v1 · full, rounds five to seven: the final wave, the sharpen pass, then the new boards (parts 2, a busy day with 16 threads, a calm day, dark) · fable 5.2 high, same session after five auto compactions and one second wind onto its own handoff · 3 boards revised in place + 4 new · 7 boards published, a fifth generator on the first four (`build5.py`); dark is the busy window recoloured by a map, one colour per job · tokens out: not shown to the session, read from its transcript · new boards 24 wall min (18:03 → 18:27) · 5h window 5 % at 18:03 (after the 18:00 reset) → 18 % at 18:27, week 57 %, shared with the live sessions · round 7 pushed 18:16, 7 asks, open · the find: the second wind's handoff carried the generator's names and the pace rule, so four boards cost one planning pass each; `herdr/design/capabilities.md` answered every «can herdr draw this?», no codie round; one publish went out without reading the live version first and replaced a canvas layout saved in between
- 2026-12-10 · herdr (FRM-591) · brief v1 · full, rounds eight and nine: the third parts sheet (close questions, an ask's round count, «claude is asking»), the leaping trout, dark for every sheet and the opening with a night picture, the build's files (a full palette, 22 pictures and the leap's steps) · fable 5.2 high, same session after a second wind at 18:51 · 1 sheet new, 10 boards redrawn in place (the line trout turned right), 4 new dark boards · 19 boards on the canvas, 3 publishes · tokens out: not shown to the session, read from its transcript · 35 wall min (18:36 → 19:15) · 5h window 44 → 60 % · pick minutes: round 8 answered in 2 min, round 9 in 4 · rounds: 2 loupe rounds (3 + 2 asks), 3 canvas comments, 2 chat notes · what cost: the trout took one design pass in text and one render, checked on sixteen stopped moments, never by eye in motion; the dark sheets were free because the dark pass asserts on every unmapped colour, and that same assert found a white-swap defect; marks on a round's asks are lost when the next round is pushed before `loupe mark applied`
