Herdr and `x/go` are the two suites to cut. Herdr doubled in a month, and `x/go` starts the real `x` binary for logic that needs no process.

Read at frame `1d086e01` and bytes `96892878`. Nothing was fixed, and no suite was run. "Tests" means test calls in the source.

**A correction first:** "11 to 400" counts only unindented `test(` lines. The real herdr growth since 24 November is 1,168 to 2,405.

## 1. Inventory (24 November → now)

| Suite | Files | Tests | Test / source lines now |
|---|---|---|---|
| herdr mods | 87→199 | 1,168→2,405 | 38,277 / 44,595 |
| `herdr/` | 0→2 | 0→5 | 117 / 0 |
| `x/go` | 104→148 | 1,194→1,306 | 35,778 / 31,486 |
| `script/` | 53→64 | 635→700 | 13,422 / 10,715 |
| `_clio/script` | 29→64 | 776→855 | 13,277 / 9,762 |
| sline | 3→3 | 38→41 | 880 / 1,786 |
| `schedule/` | 6→4 | 72→49 | 361 / 1,190 |
| `hotkeys/` | 4→4 | 53→53 | 853 / 2,869 |
| speak Swift | 12→27 | 51→92 check groups (approx.) | 5,386 / 6,259 |
| speak web | 7→28 | 51→167 | 4,545 / 6,581 |
| trophy-sys | 14→14 | 108→108 | 1,813 / 11,365 |
| atelier | 14→14 | 65→65 | 949 / 10,957 |
| design-loupe | 5→5 | 51→51 | 537 / 3,279 |
| `packages/kit` | 19→19 | 49→50 | 859 / 2,730 |
| chords | 5→5 | 24→24 | 263 / 3,361 |
| financial | 1→1 | 2→2 | 22 / 2,865 |
| sketchbook | 1→1 | 1→1 | 34 / 3,616 |

**Cost**
- **`x/go`:** 206 CPU-seconds per whole run, over 220 runs in December.
- **Wall seconds over 292 pushes since 14 December (`turbo:report`):**
  - the rest of frame's vitest, `script/` included: 4,969, cached only 2% of the time
  - `x/go`: 4,079
  - **🦉 clio**: 2,354
  - herdr: 1,420
  - gate tools: 1,338
- **bytes:** I found no cost log.

**CPU limit:** in this area, only `x/go` has one (283 CPU-seconds).

**When it runs**
- **frame commit:** related vitest tests only.
- **frame push and CI:** everything. `x/go` also runs inside some `x lane commit` runs.
- **bytes commit:** only speak's Swift daemon tests, when daemon files are staged.
- **bytes CI:** the rest, affected packages only on a PR.

## 2. Dead weight

Herdr paths are under `home/.config/herdr-app/mods/`.

- **Duplicates** (count unknown)
  - `x-herdr-chat-settings/rows.test.ts:21` and `_shared/chat-look.test.ts:82` both check that an offered setting is kept.
  - `x-herdr-orbit/kept.test.ts:153` and `x-herdr-phases/kept.test.ts:155` are near twins.
  - `apps/speak/limits.test.ts:35` repeats its own type check at `:14`.
- **Constants, wording, config** (count unknown)
  - `_clio/script/flyway-done.test.ts:224` (`TAIL_CAP` is 5)
  - `script/lib/model-cards-cap.test.ts:4` (file size)
  - `script/lib/output-styles.test.ts:21`
  - `apps/speak/daemon/test/pill.test.swift:75`
- **Internals** (21 herdr files read files from disk; some are legitimate)
  - `_shared/threads-key.test.ts:14` matches import text.
  - `_shared/press.test.ts:268`
  - `x-herdr-chat/quill.test.ts:320`
  - Counter-example: `x-herdr-chat/list-rows.test.ts:26` reads source but guards a real blank-list bug.
- **A row per input**
  - `_shared/chat-look.test.ts:44` and `:82` (24 rows)
  - `_shared/open-path.test.ts:23`
  - `x/go/merge_tier_test.go:223` (16 rows)
- **Tests about test and gate tooling:** about 430 tests and 11,300 lines (by filename: 20 `script/` files, 22 Go files)
  - `script/lib/index-run.test.ts:117`
  - `script/lib/turbo-tasks.test.ts:60`
  - `script/lib/git-fixture.test.ts:17`
  - `x/go/gate_checkout_test.go:142`
- **Whole programs for pure logic:** about 883 of 1,306 Go tests use a process or repo helper, and about 210 do so per table row (both regex estimates)
  - `x/go/stats_outside_test.go:117` starts `x` about 39 times to parse command strings.
  - `x/go/lane_landed_test.go:545` builds 24 worlds to parse one line.
  - `script/lib/gate-queue-line.test.ts:19` runs 12 processes, some with real 1 s sleeps, to classify commands.
- **Cannot fail:** none found in the sample. `script/lib/vibe-contract.test.ts:28` would pass on nothing if the rule's format changed; it matches 3 lines today.
- **Deleted things** (few)
  - `x-herdr-chat-settings/rows.test.ts:31`
  - `script/lib/output-styles.test.ts:21` and `_shared/press.test.ts:268`, which ban old text (inferred)

## 3. Sample

I read 23 files whole and about 12 in part. Shares are my judgement. "Useful" means a user-visible break that I saw no other test catch.

| Suite | Useful | Doubtful | Dead |
|---|---|---|---|
| herdr | 75% | 15% | 10% |
| `x/go` | 70% | 25% (right check, wrong cost) | 5% |
| `script/` | 50% | 35% | 15% |
| `_clio/script` | 80% | 20% | 0% |
| speak | 75% | 15% | 10% |
| atelier, trophy-sys, kit, schedule | 90% | 10% | 0% |

## 4. Best and worst

**Best**
- **trophy-sys:** real names and real false positives (`non-game.test.ts:32`).
- **`schedule/`:** small, and guards against data loss (`x-cc-otel/housekeep.test.ts:38`).
- **sline:** pure tables, 1.3 to 3.7 CPU-seconds in its two logged runs.

**Worst**
- **`x/go`:** a process per table row, and the highest measured CPU.
- **`script/`:** over a third of its tests check the test and gate tooling.
- **herdr:** fastest growth and no CPU limit. Its core is good (`x-herdr-chat/notes.test.ts:200`); the tables and source-text checks are the bulk to trim.

## 5. Where 3,827 comes from

I could not reproduce it. Collecting test names with the push gate's herdr scope gives **3,551** rows:
- **Source calls:** 2,534, of which 124 are the herdr skill's scripts.
- **Generated rows:** 1,017, from about 270 `each` tables plus loops.

By folder: chat 1,867, `_shared` 640, orbit 355, the skill's scripts 201. The largest expansions are `open-path` (13 calls, 60 rows), `ask-card` (29, 69) and `ask-view` (49, 85).

The missing 276 are probably another commit or a wider file selection (inferred). Other logged runs show 3,785 to 4,826.

## Not checked

- CPU of any vitest or Swift suite. Collecting herdr's names alone cost about 27 CPU-seconds.
- Test bodies in `hotkeys/`, chords, design-loupe, financial and sketchbook; most of `x/go`.
- Whether each sampled test really goes red.
- Duplicates across suites, beyond those named.

The counting scripts are in `/private/tmp/claude-501/s/136855469827/scratchpad/other-tests/`.
