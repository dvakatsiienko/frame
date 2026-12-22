Pinned at `1d086e01`; HEAD and the mods tree were unchanged when I finished. Paths are under `/Users/dima/frame/home/.claude/plugin-x/mods/x-mod-stash/tests/`, `.test.ts` dropped.

**Verdict:** most tests here are useful. The waste is mainly repeated full-session rows and slow clock work, not thousands of junk tests.

The 1,850 figure is stale. There are 2,105 `test(` sites in 63 files, 257 of them in loops, so more rows run. The four mods hold 2,430 sites I could name.

## 1. Dead weight
Counts are estimates from names plus sampled bodies; kinds overlap.

- **Full session for pure logic, one row per input (~80–120 rows).** `quiet-gate:82` (24 bodies) and `:121` (30) each start a session to check wording. `quiet:157`, `:184` and `:245` test the same functions with no engine. Also `parked-wake:504`, `:517`, `:531` (ticket text parsing). A row or two per verdict would prove the wiring.
- **Duplicate proof (~40–70).** `switches:441` tests each model-reaching part switched off. `orbit-tool:825` and `step-notes:342` repeat its phases case. About 56 names mention a switch being off; many test drawing or timing, so not all are duplicates. Also `quiet-gate:461` after `:356`, and `parked-wake:440`, the default other rows already use.
- **Constants and wording (~50–80).**
  - Prompt text: `orbit-tool:555` (about 16 rows).
  - Colours and bold: `board:202`, `:250`, `:255`, `meters:449`.
  - Label: `board-orbit:407`.
  - A 4,096-character limit (`orbit-tool:452`) is a real contract; keep it.
- **Tests for something deleted (~10–15).** `orbit-tool:883` (catch op), `settings:222` (cut row), `board-chips:379` (old card), `band:124` (old counts). `board-orbit:511` and `quiet-gate:1131` cover old stored data: useful until it expires.
- **Weak or cannot fail (few; 1 confirmed).** `board:263` only asserts «not red», and its helper returns `'no cell'` when the cell is missing, so that passes too. `quiet:105` checks a count its fixture table already fixes.
- **Internals:** no large group found. Most tests assert messages, stored state or drawn output.

## 2. Sample: 154 sites, 12 files
Useful: a user or agent would notice the break, and I saw no other proof. Doubtful: overlap, styling, or a cheaper level would do. Dead: already proven, or cannot catch its break. One reader's judgement, no mutation runs; a loop counts once.

| file (lines) | useful | doubtful | dead |
|---|---|---|---|
| waker-watch (75–400) | 16 | 3 | 0 |
| quiet-gate (82, 121–480) | 20 | 8 | 3 |
| quiet (34–267) | 12 | 3 | 0 |
| parked-wake-records (190–370) | 6 | 4 | 0 |
| parked-wake (424–594) | 10 | 5 | 1 |
| board (181–341) | 8 | 6 | 1 |
| meters (610–776) | 11 | 4 | 0 |
| wind-knobs (33–141) | 8 | 1 | 0 |
| herdr-state (967–1064) | 7 | 2 | 0 |
| hot (325–395) | 3 | 1 | 0 |
| afk (280–374) | 7 | 0 | 0 |
| switches (406–470) | 4 | 0 | 0 |
| **total** | **112 (73 %)** | **37 (24 %)** | **5 (3 %)** |

By rows, dead weight is higher: two of quiet-gate's dead sites hold 54 rows.

## 3. Good tests
- `waker-watch:187`: a reload inside the turn sends no second line. A real race, with a visible result.
- `herdr-state:1018`: a finished watch reads idle though its text still says «ci done». Pure function, no engine, a trap from real data.
- `switches:406` with `:433`/`:441`: one table covers each part on and off, and reds when a new part has no scenario.

## 4. Growth
Sites at each date: 143 (10 Oct), 690 (1 Nov), 1,304 (15 Nov), 1,749 (1 Dec), 1,846 (12 Dec), 2,105 (22 Dec). The November work shared boots and split files; the count never fell.

- **waker-watch:** 2 commits, 780 lines added. Born 21 Dec in `d1c9afe9`, which also deleted `pace` and `pace-waker` (1,249 lines): a real consolidation.
- **quiet-gate:** 21 commits, +1,423 −129. A 973-line split-off, then a feature or fix at a time.
- **parked-wake:** 14 commits, +1,341 −142. Split off 20 Nov, +493 for a fix on 23 Nov, then two review-fix commits (+109, +80).
- **meters:** 66 commits, +1,926 −642. Features, a UI experiment later removed, then three fixes on 23 Nov (+127, +81, +77).

Inference: fixes and review rounds add a scenario each, and nothing asks which old row it replaces. The CPU cap follows: raised to 215 on 30 Nov, 245 on 2 Dec, «the suite outgrew 215».

## 5. Why a test costs this much
- **Not a boot per test.** Each file shares one host start (`shared-boot:130`). Each engine row still gets its own hooks and state, usually a session start, then a quit and settle.
- **Every engine call crosses about 40 or more hooked doors** (`shared-boot`, `hookDoors`).
- **Mock hours run real polls (inference from code, not profiled).** `pollSkip` cuts a wait to two polls, but only the waker and quiet helpers import it. `hot` does not: `hot:331` walks 8 mock hours four times, and 22 `hot` sites set their own timeout.
- **Pure logic sits behind the session,** so wording cases pay for the whole path.

**Where to research first:** `pollSkip` in `hot`, quiet-gate's 54 rows, and a rule that a new test names what it replaces.

## Not checked
- I ran no tests, profile or mutations; CPU figures are yours.
- No sampled file was read whole; `parse` was judged by name only.
- The other 50 stash files were read by name, plus a few bodies.
- Names in the guard, holds and redact mods were listed but not read.
- Overlap between `waker` and `waker-watch` was not compared.

Name list: `/private/tmp/claude-501/s/136855469827/scratchpad/mods-tests/names.txt`
