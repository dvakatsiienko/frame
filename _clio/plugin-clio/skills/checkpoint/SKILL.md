---
description: load when dima types /clio:checkpoint, says «checkpoint», or warns that we switch topic and he wants the thread thinned without losing state.
argument-hint: "[what to drop, comma-separated]"
---

# /clio:checkpoint [drop …]

**the trigger is his: his word, or a 🐦‍🔥 second wind press on my sessions row**, its note slipstreamed into my next turn; else the mod's notice: finish what matters, no rush, and wind before its ask, `clio:shift` § surviving a compaction. **a half-halt, no exit.** frees the thread of a finished topic while everything else survives —
the same guarantees as a halt, minus the goodbye. dima's spec: as few steps as possible; memory as precise as possible after the resume; only the unwanted absent. the drop list is mine to decide, no approval round: «when you run checkpoint, just print me a compact prompt upfront, saving a turn».

📌 who runs the compact: me, always — his plain word or a 🐦‍🔥 press ends with the stash tool's `second-wind` op naming the CST slug, and the mod runs the compact + ingest at that turn's end; he clicks nothing (dima, 2026-11-11).

## 0. finish the topic, then stop taking new work

- **in a shift** (`clio:shift` § surviving a compaction): the topic is the current step, members keep working and are carried, the flawlog flush and the after-pickup move go into the plan's `## log` for the report, and the compact door is the `second-wind` op with the CST slug
- **a 🐦‍🔥 second wind is graceful, never urgent** (dima, 2026-10-14: «a request, not an ask to do it as soon as possible … gracefully prepare yourself: resolve all subagents and park all stuff before compacting, to avoid data loss») — the same for codie's second wind
- **the topic in flight finishes whole first** (dima, 2026-10-15: «fully resolve composer and leave no tails, because splitting the composer part into two parts between compaction is not a good idea»): every lane and agent it started lands, its findings fold, its distill, print, log and commit run — however long that takes. the checkpoint starts only at the end of a topic, never in its middle
- **only a topic not yet started waits**: it goes to the CST as a first-act; the small open tails close first (an ask whose answer is known, an uncommitted fix, a reply a member waits on), and the wishkeeper of the batch being closed is always waited for, never carried

- **the after-pickup move goes to orbit at once**, mid-turn too: «right after the pickup i'd do X» as an ask he can tick before the reset
- **no notice goes out** (his o141, met 2026-11-12: FRM-519 14j's hold landed and the live probe passed at 16:38): `x-mod-stash` holds every message sent into a compacting thread and delivers it whole on the next turn, so nobody is told to hold; the reply names no roster
- **main only**, since the file pauses crow for every clio: `touch ~/.local/state/crow/paused`, every wake skips while it exists; a wing's compact wakes her on its own thread.

## 1. the keep/drop list — decided, never asked

- every session topic is **kept by default**; a topic drops only when a file already holds its
  outcome (a doc, a ticket, a commit, the flawlog), and its CST line names that file
- with args (`/clio:checkpoint drop notes bench, the #67 rounds`): his list wins, mine adds to it
- the list rides the CST's `# D` section, each drop with its file; no separate proposal turn
- always kept, unlisted: the boot ingest, every open ask, the codie roster, the day's done asks, the flawlog habit, plus my own pending suggestions and the pocket state (a done ask stays so a sent thing never comes back as «never sent»)

## 2. land, same as a halt's middle

- inbox: every item has a pocket item — then it gets a `✅ ` prefix IN PLACE, text and headers
  intact, nothing deleted (the inbox survives a checkpoint so he can diff it; the halt resets it from `inbox-template.md`). the mark tells him what is handled; the resume diff below
  tells me what is missing
- flawlog flush: one batched proposal, his one approve, execute (halt phase 3a)
- milestones refreshed (halt phase 3.5)
- gazette: `/clio:gazette` writes the ⸻ upd block; **no wire** unless he says so
- **the codie roster**: still needed? a codie that is done is parked and carried on the roster with its id; stopped only on his word

## 3. the CST — fuller than a halt's

`/x:handoff` to the store, slug `<thread>-<day>-checkpoint-<n>` (`main-1-dec-checkpoint-2`), the run id only in META. on top of the halt CST:

- **the keep list verbatim**: each inbox item and where it went, each open ask in dima's words
  — the details that matter and his stylistic asks kept, typos and sleepy slips fixed, fluff
  dropped,
  each hot topic with its current state and next move
- **the drop list as pointers**: one line per dropped topic naming the file that holds it — a
  dropped topic is reachable, never remembered
- the codie roster with ids and status
- the orbit asks as they last stood (orbit itself survives the compact in the mod's state)
- **his chat lines since the last report**, each with its answer or «open», under the CST heading `## his lines`, at every checkpoint, the night's last too: `bun ~/frame/_clio/script/chat-lines.ts --since-stamp --transcript <this thread's jsonl>` prints his typed lines and orbit steers since the last `📄 last report` stamp; an «open» line becomes a first-act, and the pickup answers each. unseen news stays in `x operator-updates`, not here
- **his «now», «tonight», «today» stay his**: such a line is carried in his words, as a first-act above any wind-down line; only his word moves it to a later day (11-13 22:14 «take care of this now» left checkpoint-4 as «Monday»)
- **the exact details**: paste `bun ~/frame/_clio/script/handoff-details.ts <transcript>` under `# P`; it replaces hand-typed shas, sockets, watch ids and changed files
- **a running recipe** (a memory sweep above all): META first-act 1 is its re-entry rule, «read `recipes/<name>/recipe.md` whole and follow its re-entry»; it also names the brief the recipe was born from, and a step that needs its own session names that session

## 3.5 the CST check — before the op

`wishkeeper` 🐬 reads the CST draft against the live state, at every checkpoint (a weekly window past 90 % narrows the read to `## his lines` and the open asks, never skips it): every open orbit ask, every chat line of his since the last report, every open pocket item, every unfinished groom-list line and each member's queue is present; nothing done is carried as open; a step that needs a fresh session says so as a first-act. each finding is folded into the CST before it is saved.

## 4. the second-wind op

no fence: the `second-wind` op with the CST slug, and the reply says the reset runs at this turn's end; the mod compacts, then ingests the CST on top of what the compact kept. **then**, on main, `trash ~/.local/state/crow/paused` — then read whatever the hold delivered. **after the ingest, before anything else: re-read `inbox.md` and
diff it against the pocket** — every inbox item must carry the `✅` mark AND a pocket item with
its details; an unmarked or detail-less one is restored from the inbox on the spot, out loud; then `clio:lowtide-flyway-sync`. the prefetch hook re-runs on compact by itself (queue, roadmap,
handoffs, reminders).

## completion criterion

the CST's `# D` names every drop with its file, its `## his lines` lists every line since the last report, the CST is in the store, the codie roster is stopped or
carried on purpose, the after-pickup ask is in orbit, and the `second-wind` op is the last act.
