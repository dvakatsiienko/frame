# reminders — dima's standing hooks

Store contract: the `clio:remind` skill. Both tiers die only when Dima drops them; a 🦉 one of mine dies once its day passed and its check ran.
⏰ 🦉 `nurture-crew-comms` (the recipe that replaced `weekly-empty-wakes` on his 2026-11-23 tick: the week's messages and wakes graded by content), from the Monday boot beside `weekly-wish-loss-audit` (`clio:boot` § 4, dima 2026-11-16); born from his o78 and his o58 «ok but do not forget!»; first round 11-16: 49 machine wakes, 7 did nothing; run 1 of the recipe 11-23, run 2 11-30 — due: 2026-12-07

## legend

- ⏰ — ordinary, raised at a natural moment
- ⏰📌 — stuck, raised at every boot
- 🦉 — set by the agent for itself; no 🦉 = Dima's ask
  - 👁️ watching a metric
  - 📜 keeping a doc alive
  - 🔬 a probe to run




⏰ 🦉👁️ pr auto-fix default — the desktop Code tab's «Auto-fix pull requests» setting does not persist (checkboxes reset per pr), [claude-code#90751](https://github.com/anthropics/claude-code/issues/90751). raise when the gh watch (boot digest) fires: re-test the default on a cloud pr, then decide it for pr-lane codies — today it stays off there, because auto-fix answering review comments would fight the sixth sense loop. dima 2026-09-28: «monitor it» — set 2026-09-28

⏰ 🦉👁️ tart on brew 7 — `brew install cirruslabs/cli/tart` dies on brew 7 (`depends_on :macos` outside `on_macos`, tart.rb:22), [cirruslabs/homebrew-cli#21](https://github.com/cirruslabs/homebrew-cli/issues/21). until then the seed docs carry the checksum-checked 2.32.1 release binary, run from a job tmp. raise when the gh watch (boot digest) fires: `brew install cirruslabs/cli/tart`, and the release-binary line leaves the seed docs — set 2026-09-28

⏰ 🔬 model refresh re-run, 2026-12-24 (12 weeks) — fired 2026-10-07: haiku 5.5 shipped. the re-run rides the next `refresh-crew-coordinator` run; dima 10-07: «don't expect to find much about haiku 5.5 tmrw, because it was just released, and usually at least ~a week passes after a model release before sources are seeded with bench data. but general info about haiku 5.5 won't hurt, as initial info. very curious what haiku 5.5 can do now.» → the haiku 5.5 line below carries the bench-data passes. also re-run the skill router's haiku arm (arm 5, its numbers in FRM-305): haiku 4.5 lost to jev 27 % vs 75 % on 10-05, dima: «we may re-measure it as a potential classifier when it's released» — sonnet 5.5 was 3 days old at the 10-01 run, so its effort/helper-lane data was thin (no edit or research-quality test existed); run `recipes/refresh-crew-coordinator/recipe.md`, latest anthropic models + one generation back. dima 2026-10-01 (inbox): «if the research is very young … set a reminder to do another refresh in 12 weeks» — set 2026-10-01 · due: 2026-12-24

⏰ 🎬 b-roll, when dima next makes a video — the test drive is done (dima 2026-10-02: «save it until the next time I decide to do some video and sharpen this flow too»). the engine is decided: HyperFrames (local, cloned at `~/Movies/motion-broll/hyperframes-src`, `pnpm exec`, no account; telemetry off via `HYPERFRAMES_NO_TELEMETRY=1` + `DO_NOT_TRACK=1`) with motion-broll's scenes ported in as templates — the one-scene port proved it (`~/Movies/motion-broll/hf/videos/speak-port/output.mp4`: select → F4 → pill morph, head-to-corner, 66 s render, lint clean; limits: one hosted scene per page until stage ids are namespaced, no motion blur yet). per-segment treatment picked by dima at the plan step: face only · overlay · head-to-corner · full cutaway. evidence: `docs/test-drive/motion-broll.md`. on that day:
  - first, before any plan: peek into [whatships.com](https://whatships.com/) for inspiration (2.3k launch videos with an agent index) and print dima 3–5 moves worth borrowing (dima, 2026-10-02: «a reminder to peek into it before i ask for the next b-roll/hyperframe video»)
  - build a thin global user-only skill (`home/.claude/skills/<name>`, `disable-model-invocation`) + `recipes/refresh-broll/` (per `clio:shape-recipe`)
  - sharpen the flow with his asks as they come during the try (dima: «I have a lot of requests to sharpen, but that's not now»)
  - find a better home for takes — `~/Movies/motion-broll` «is far away and hard for me to open»
  - the want: «product demos for our apps, sometimes a readme clip, or just a random fun clip i could send to someone via telegram or slack, for example describing what i achieved during the week» · face cam now, a speak voice-over later (the weekly recap needs no footage) · look from each app's `DESIGN.md` · a finished video, no editor — «the editor turned out useless for me, so it'd probably just be a maintenance burden» · rarely, the recipe runs on use — set 2026-10-02

⏰ 🦉👁️ mods over remote control — [claude-code#99217](https://github.com/anthropics/claude-code/issues/99217) (our 2.1.289 repro is a comment there): mods draw only on the host surface, never in the desktop/iOS view of a `--remote-control` session; also the desktop refuses a mod `Client` module (10 s, CSP). raise when the gh watch fires: re-test breather + stash in a terminal-born session viewed from the Code tab. — set 2026-10-04



⏰ 🦡 before every halt: dima runs his own retro in this thread, and in crow's window he types «read /Users/dima/.claude/plugins/cache/mattpocock/mattpocock-skills/<version>/skills/engineering/retro/SKILL.md and run it over clio's session from your packets; focus: <his steer>» (`ls ~/.claude/plugins/cache/mattpocock/mattpocock-skills/` names the version). clio reminds him, then runs its own retro beside it, one flush. dima 2026-10-07: «yes remind me» · «i want to gather the retro from ccrow myself next time» — set 2026-10-07, moved from the pocket 2026-10-09





⏰ 🦉👁️ due: 2026-12-07 — M3, `weekly-wish-loss-audit` (run 6, 11-30 18:36: 54 checked, 48 green, 0 red, 2 false reds repointed to FRM-712; run 5, 11-24: 86 checked, 1 red), main's since wing 3 halted (11-09; the audit now reads every chunk section: run 3, 11-09 20:44, 98 checked, 88 green, 1 red) (run 2, 11-09, beside PK-364's comms run: 45 checked, 36 green, 3 red, 6 `wish: none`, every loss from a clio thread; blur read 22 of 25 kept; the run: `node script/wish-cover.ts --audit-week` (PK-367's sibling fold, dima's o39 and o42), the gaps [FRM-542](https://linear.app/x-com/issue/FRM-542) and [FRM-543](https://linear.app/x-com/issue/FRM-543)) (run 1: «frame/cclio → frame/_clio») (dima's pick, PK-103 o17): first run on its due date, a Monday, weekly after, a clio skill that reads the week's first uses (grills, briefs, specs) against their pocket W-lines with `wish-cover.ts` and names every dropped or blurred point; the first run decides the skill's shape — set 2026-10-22, pushed +5 days 2026-10-28 (dima)
⏰ when speak v2 resumes: test the new lane-init flow on it — the PRODUCT.md creation phase and the designer's part — and look for a simpler shape: today's plan summons a designer during shape-idea just to shape the idea (dima, lane-init grill 3, o78) — set 2026-10-23
⏰ the ticket flow, a week on: on 24 Nov we changed the signing mechanism (dima no longer signs tickets, clio grooms and signs them) to stop lanes parking behind a forgotten seal; open `docs/test-drive/ticket-flow.md` with him, it holds the day's thread, the counts to read and the decision (the sign as a script, or not) — set 2026-11-24 · due: 2026-12-03

⏰ the M-chunk trial: the first chunk sized M that reaches clio:shape-lane → tell dima it is the chance, shape it, dispatch it and measure it (codie turns, sixth sense rounds, re-signs) against S chunks; cli lane 2 (FRM-383, FRM-384) is the likely first (dima, o87: «let's test drive a mid-sized chunk, and let me know when we will have an opportunity») — set 2026-10-23 · first data: FRM-423 (3 prs, a usage-limit pause, a second wind); dima 22:24: M chunks stay — useful when he goes afk and wants something useful running; keep observing, he says himself when they turn out bad
⏰ 🦉🔑 the old x-reviewer-cc key — once the first review round goes green on a bytes pr AND a frame pr, both reading the new key from 1password `github-x-reviewer-cc-golden` (FRM-411), ask dima to delete the older private key in https://github.com/settings/apps/x-reviewer-cc so only one key stays valid. dima 2026-10-25: «remind me when i can delete» — set 2026-10-25
⏰ 🦉🎨 when the desktop Code tab draws `$.prompt.paint` (Claude.app advertises `ui_prompt_paint`, its bundled cc ≥ 2.1.311): the ticket-id glow rides the mods lane — ids light up as dima types, the title as a dim note; the note: `_clio/.scratch/boot-2026-10-27/prompt-paint.md` (dima, 2026-10-27: «I want it in a desktop app») — set 2026-10-27
⏰ 🦉 when the fresh-eyes test drive closes adopted (docs/test-drive/fresh-eyes.md verdict): rethink the code-review card's name — 🐆 wisphunter (pairs with wishkeeper) vs sharp-eyes (pairs with fresh-eyes); dima 2026-10-29 18:03 likes both — set 2026-10-29
  (dima, 2026-11-04, o85: «keep opus for now»; ask again before a real start)
⏰ 🦉 optional, on his word, back on the $100 plan: pace watch on: `bun --cwd ~/frame mods:set part stash.pace-watch on`, lift the ⏸️ lines in `habit-ctx-load-balancing` and `clio:shift` — set 2026-11-05 · due: 2026-12-05
⏰ 🦉 read the Console balance, the gifted $200 expires 12-08: spend it on useful mechanical batch work, never on crow, helga or jev's measure (PK-304); 12-01: the spend is planned with him for Thu 12-03, the balance read and one costed proposal before it — set 2026-11-07 · due: 2026-12-03
⏰ 🦉 when [FRM-501](https://linear.app/x-com/issue/FRM-501) and [FRM-505](https://linear.app/x-com/issue/FRM-505) land: sync the habits with the fresh mods, the shift skill with quiet, clio's coordination with self-running second wind, so nothing planned stays unwired (W250, W179–W181, dima 2026-11-04) — set 2026-11-05

⏰ 🦉🔬 rename asks recount: did «a name says what the thing does» (landed 2026-11-05) cut dima's renames? baseline 2026-09-07 → 11-05, 60 days: about 45 asks, 13 of them an unclear name, 12 naming something new, 13 other, 6 family order, 1 collision, 11 ambiguous lines left out; a keyword floor, so unclear runs at least 0.22 a day. 📌 sorted from an older 124-hit scan; the script now prints 321 there, so the card re-sorts that window too. how: `/usr/bin/python3 ~/frame/_clio/script/count-rename-asks.py 2026-11-06 <out>`, also grep the pocket's dated W-lines for the same words, then a `helper` card sorts real asks into those five causes. one line to dima: unclear per day against 0.22, and all asks per day against 0.75. a name old enough to predate the rule counts apart. then ask him whether the script stays or goes to `trash` — set 2026-11-05 · due: 2026-12-07



⏰ 🦉 flip the raw `gh pr merge` refusal from warn-only to enforcing, a mods lane slice before FRM-505 and before BYT-94's required-check flip (his o48, moving his o10); its count reads through `bun mods:replay`, since the hint records no warned event — set 2026-11-06

⏰ 🔬 the fable reset test — dima 2026-11-10 16:18 (PK-363): he runs main clio as Fable 5.2 medium until the fable part of the weekly usage reaches 100, then clicks one of his 3 resets (expire 2027-03-08, wing 1) and we see what it resets. three outcomes he named: the whole week resets (wanted); only the share fable took out of the weekly bar is given back, the other models' share stays (wing 1's reading, «kind of fine»); only the fable meter resets and the weekly bar is untouched (the worst case, unwanted). before his click: copy `~/.claude/shelf/cc-usage-window.json` and note both meters; after: read them again and write the outcome to `docs/test-drive/` or the model cards. baseline at 16:18: weekly 47 % (41 % at the 14:52 boot), fable 9 % by his read — set 2026-11-10


⏰ FRM-551: the first halt with no go lane reads the vm half, then closes it — dima: «reminder?» — set 2026-11-11



⏰ re-run the lane size measure, decide the sizing (dima 19:11): `docs/research/lane-size-measure.md` — set 2026-11-12 · due: 2026-12-14



⏰ Monday's plan, to spend the last fable reset (dima 2026-11-24 15:58): clio and the wings on Fable 5.2, everyone else stays as they are; «main clio - i set fable 5.2 medium myself. you - summon your wing via fable 5.2 medium.» the press (his o45): «on next monday i run clio's on fable → reach 100% fable weekly usage → reset → then we use shared weekly leftover»; in force since 11-30, dropped when he says the last fable reset is used (his o17, 12-01) — set 2026-11-24

⏰ 🐬 wishkeeper, later (FRM-491:W1787, his o63, 2026-11-18: «we still have to keep an eye on it, sharpen it, and rethink the cadence with time, but not now. I'm currently overloaded»): when he is less loaded, offer one round: the sharpen and the cadence rethink, regression case 2 replayed (clio-revive not reading a thread's effort, docs/research/wishkeeper-cadence/remeasure.md), and the 4 of 10 skips with no reason — set 2026-11-18
⏰ 🦉 fish.audio free tier: `s2.1-pro-free` may end 2026-11-30 (fish's blog also says 08-31); one `POST api.fish.audio/v1/tts` with that `model` header and `FISH_API_KEY` via `script/op-run.sh` answers 200 while it lives (200 on 2026-11-19 18:12 and on 2026-11-30 15:00, 10.8 KB of audio, on dima's ask); a 402/429 logs `⚠️ FISH REFUSED` once the daemon is rebuilt — due: 2026-12-07
⏰ 🦉 starry on Sonnet 5.5 high, a 2-week trial (dima's o3 steer, 2026-11-19 19:25: «let's try sonnet 5.5 high, and see the numbers (2weeks measure, check up numbers after 1st week)»): the week-1 numbers read 2026-11-30 with wing 1, fine (batches done, sixth sense rounds per batch, P1s found, wall time, in docs/test-drive/starry.md), the verdict with him on 2026-12-07 — due: 2026-12-07
⏰ cc code mode revisit, once cc drops «experimental» from it (dima, 2026-11-25 17:52): read [FRM-682](https://linear.app/x-com/issue/FRM-682)'s revisit list against his W4–W6 — set 2026-11-22
⏰ 🦉👁️ herdr-app#942 (a handler in a list row) ships → the per-message wrapper of FRM-699 is removed, `message-body.js` deleted, the native handler in; proposed to dima as a small herdr chunk (the x-changedetector watch fires) — set 2026-11-24
⏰ A/B test kiri against colima, Wednesday 2 Dec if there is time (dima, 2026-11-30 11:18: «remind to ab test kiri vs colima somewhere wednesday if we will have time»): kiri v0.3.0 shipped, #310 and #288 closed; the trial opens through `clio:shape-test-drive` — set 2026-11-30 · due: 2026-12-02
