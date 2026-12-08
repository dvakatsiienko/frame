# reminders — dima's standing hooks

Store contract: the `clio:remind` skill. Both tiers die only when Dima drops them; a 🦉 one of mine dies once its day passed and its check ran.
⏰ 🦉 `nurture-crew-comms` (the recipe that replaced `weekly-empty-wakes` on his 2026-11-23 tick: the week's messages and wakes graded by content), one run once FRM-686 (the messaging table) lands, to measure it, then it drops (dima's o2 tick, 2026-12-08); born from his o78 and his o58 «ok but do not forget!»; first round 11-16: 49 machine wakes, 7 did nothing; run 1 of the recipe 11-23, run 2 11-30 — due: when FRM-686 is Done

## legend

- ⏰ — ordinary, raised at a natural moment
- ⏰📌 — stuck, raised at every boot
- 🦉 — set by the agent for itself; no 🦉 = Dima's ask
  - 👁️ watching a metric
  - 📜 keeping a doc alive
  - 🔬 a probe to run





⏰ 🦉👁️ tart on brew 7 — `brew install cirruslabs/cli/tart` dies on brew 7 (`depends_on :macos` outside `on_macos`, tart.rb:22), [cirruslabs/homebrew-cli#21](https://github.com/cirruslabs/homebrew-cli/issues/21). until then the seed docs carry the checksum-checked 2.32.1 release binary, run from a job tmp. raise when the gh watch (boot digest) fires: `brew install cirruslabs/cli/tart`, and the release-binary line leaves the seed docs — set 2026-09-28

⏰ 🔬 model refresh re-run, 2026-12-24 (12 weeks) — fired 2026-10-07: haiku 5.5 shipped. the re-run rides the next `refresh-crew-coordinator` run; dima 10-07: «don't expect to find much about haiku 5.5 tmrw, because it was just released, and usually at least ~a week passes after a model release before sources are seeded with bench data. but general info about haiku 5.5 won't hurt, as initial info. very curious what haiku 5.5 can do now.» → the haiku 5.5 line below carries the bench-data passes. also re-run the skill router's haiku arm (arm 5, its numbers in FRM-305): haiku 4.5 lost to jev 27 % vs 75 % on 10-05, dima: «we may re-measure it as a potential classifier when it's released» — sonnet 5.5 was 3 days old at the 10-01 run, so its effort/helper-lane data was thin (no edit or research-quality test existed); run `recipes/refresh-crew-coordinator/recipe.md`, latest anthropic models + one generation back. dima 2026-10-01 (inbox): «if the research is very young … set a reminder to do another refresh in 12 weeks» — set 2026-10-01 · due: 2026-12-24











  (dima, 2026-11-04, o85: «keep opus for now»; ask again before a real start)

⏰ 🦉🔬 rename asks recount: did «a name says what the thing does» (landed 2026-11-05) cut dima's renames? baseline 2026-09-07 → 11-05, 60 days: about 45 asks, 13 of them an unclear name, 12 naming something new, 13 other, 6 family order, 1 collision, 11 ambiguous lines left out; a keyword floor, so unclear runs at least 0.22 a day. 📌 sorted from an older 124-hit scan; the script now prints 321 there, so the card re-sorts that window too. how: `/usr/bin/python3 ~/frame/_clio/script/count-rename-asks.py 2026-11-06 <out>`, also grep the pocket's dated W-lines for the same words, then a `helper` card sorts real asks into those five causes. one line to dima: unclear per day against 0.22, and all asks per day against 0.75. a name old enough to predate the rule counts apart. then ask him whether the script stays or goes to `trash` — set 2026-11-05 · due: 2026-12-07






⏰ FRM-551: the first halt with no go lane reads the vm half, then closes it — dima: «reminder?» — set 2026-11-11



⏰ re-run the lane size measure, decide the sizing (dima 19:11): `docs/research/lane-size-measure.md` — set 2026-11-12 · due: 2026-12-14




⏰ 🐬 wishkeeper, later (FRM-491:W1787, his o63, 2026-11-18: «we still have to keep an eye on it, sharpen it, and rethink the cadence with time, but not now. I'm currently overloaded»): when he is less loaded, offer one round: the sharpen and the cadence rethink, regression case 2 replayed (clio-revive not reading a thread's effort, docs/research/wishkeeper-cadence/remeasure.md), and the 4 of 10 skips with no reason — set 2026-11-18 · trigger: dima
⏰ 🦉 starry on Sonnet 5.5 high, a 2-week trial (dima's o3 steer, 2026-11-19 19:25: «let's try sonnet 5.5 high, and see the numbers (2weeks measure, check up numbers after 1st week)»): the week-1 numbers read 2026-11-30 with wing 1, fine (batches done, sixth sense rounds per batch, P1s found, wall time, in docs/test-drive/starry.md), the verdict with him on 2026-12-07 — due: 2026-12-07
⏰ cc code mode revisit, once cc drops «experimental» from it (dima, 2026-11-25 17:52): read [FRM-682](https://linear.app/x-com/issue/FRM-682)'s revisit list against his W4–W6 — set 2026-11-22
⏰ 🦉👁️ [herdr-app#942](https://github.com/herdrdev/herdr-app/issues/942) (a handler in a list row) ships → the per-message wrapper of FRM-699 is removed, `message-body.js` deleted, the native handler in; proposed to dima as a small herdr chunk (the x-changedetector watch fires) — set 2026-11-24
⏰ 🦉 n8n stays on the npm 2.x line, which gets only security fixes since 3.x ships as a Docker image alone (dima o11, 2 Dec): re-read its support window and whether a move now pays — due: 2027-01-02
⏰ 🦉👁️ mods over remote control — [claude-code#99217](https://github.com/anthropics/claude-code/issues/99217) (our 2.1.289 repro is a comment there): mods draw only on the host surface, never in the desktop/iOS view of a `--remote-control` session; also the desktop refuses a mod `Client` module (10 s, CSP). raise when the gh watch fires: re-test breather + stash in a terminal-born session viewed from the Code tab. — set 2026-10-04


⏰ 🦉 FRM-727 round alarm's done test (closed 3 Dec on his o3): at the 14 Dec weekly crew comms run, the share of pushes that needed no turn is under 10 % (was 24.5 %) and no needed line waited over 10 min; one 🟢/🔴 line to dima, a red reopens it — set 2026-12-03 · due: 2026-12-14


