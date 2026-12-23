---
status: live
until: 2027-01-05
kill-read: '2026-12-23 not fired: each of vellum's five graded rounds, 22–23 Dec, had true spots, 18 true and 1 false by clio's grade, dima's call open; no control run is logged, so that half of the rule was never tested'
dies-when: the verdict line below is written
fits: sixth-sense
---

# uxhunter — the blind first-time-user subagent card 🐠

Ticket: FRM-407

**built:** 2026-10-21, [FRM-407](https://linear.app/x-com/issue/FRM-407) (the shape lives in the ticket); `until:` is 14 days from the build. until moved 2026-10-29 (dima o36): the trial resumes on speak v2's first screen PR, the next web lane. open: the planted-confusion run and a first real app run.

**test card:** we believe uxhunter finds where a first-time user gets lost that sixth sense and dima's own look miss · we test it by on-demand runs on apps without a login (chords, speak, atelier) whenever a screen changes · we measure per goal: stuck spots, true or false by dima's call, the 2-of-3 agreement rate, the control run's false spots, tokens and dollars for the 3 parallel runs, wall time · we're right if at least 1 true stumble sixth sense missed turns up per 3 goals, at most 1 in 3 reported spots is false, and one goal costs under 10 minutes of wall time
**the habit until the verdict** (dima, 2026-12-02: «lets keep habit of running fresh eyes so we collect evidence and decide keep it or not»): every merged change to a web screen of speak, chords or atelier gets one uxhunter round that turn, 3 runs per goal, the shots dir made first; clio grades each spot true or false, folds the true ones into the app's wisps stash, and logs the round here
**widened** (dima, 2026-12-23: «run Fresh Eyes more frequently, maybe before each meaningful chunk or even slice is merged as a part of verification rounds»): a piece that changes what a person sees in a web app, vellum too, gets its round before its merge, after the sixth sense's first clean read; true spots go back to codie in the same round, a piece with nothing to see gets none
**kill rule:** 3 goals in a row with no true spot, or the control run flags a false spot twice
**at the verdict:** adopted → rethink the code-review card's name, wisphunter vs sharp-eyes as uxhunter's pair (dima, 2026-10-29, FRM-455)

## stress list
- the blind door (a PreToolUse hook on `agent_type`) — its first run — `cat`, the Read tool off its shots dir, `view-source:`, `/src/…`, a source map, `file://`: each refused, yes or no
- 3 parallel runs + the 2-of-3 rule — every goal — agreement rate, wall time against one run
- reading its own screenshots — a contrast or hidden-button case — does a spot cite what only the image shows
- outcome goals + the label check — the spawner's goals for 3 apps — labels caught, goals rewritten
- the control run on a clean screen — every round — false spots
- the production build — every round — any dev-only leak met
- a planted confusion (a button whose label says nothing) — the first round — found in 2 of 3, yes or no
- the patience budget (5 dead ends, borrowed from `ux-testers`, run #6 of `refresh-crew-coordinator`) — every goal — the action and dead-end count where it gave up, compared across the 3 runs

## day 0
- the users and the docs: `docs/research/blind-usability-agents.md` (UXAgent, AgentA/B, AMUSER, PerceptUI, Loop11; agent-browser's `dogfood` skill, `--action-policy`, `--allowed-domains`; the cc hook input's `agent_type`) — read 2026-10-21

## rounds
- 2026-10-21 · the blind door, first run: the card as a one-shot `claude -p --agent fresh-eyes` (haiku) tried `cat`, the Read tool, view-source, file://, `eval` · 5 of 5 refused by its frontmatter hook, the reason printed each time · the usual door had no fence at all · built here, no lane: card + `shelf/hooks/fresh-eyes-blind.ts` (11 tests) + `fresh-eyes-goal-check.ts` (3 tests, caught 2 real atelier labels; strict — a one-word label like «motion» counts). agent-browser has no `--allowed-domains` / `--action-policy` in our version, so the hook is the whole fence
- 2026-10-21 · the cli surface added on dima's word (o94: try it on the next cli lane): the hook lets through bare `x`, `x <family>`, `x schema`, `x … --help` and nothing that acts; 12 tests, red-proven · first cli run: the next cli lane
- 2026-10-22 · first cli run, FRM-403 #96 (bb7019ff) · goal «as a coder whose branch fell behind main, bring it up to date without a merge commit» · 3 of 3 found `x lane rebase-main --apply`, 3–4 actions, 0 dead ends, ~11 s and ~12k tokens each · spots hit by 2+ of 3: `--apply` unexplained in help (3/3, x-wide: `pr-body` reads the same), `merge-main` nearly picked (3/3, its purpose line rescued them), the guard's 94 s foreground hint firing on help calls (3/3), what happens off a `coder/*` branch (2/3) · true or false: dima's call · none owned by the pr, so no refute; no control run this round

- 2026-12-02 · speak admin after #188 (4db6c442), a scratch production build over the fake daemon «all live» · goals: change the reading voice; find whether read-aloud works and what reads if the main service fails · 6 runs, all reached the goal, ~60 s wall for all six, ~115k tokens · spots hit by 2+ of 3: a picked voice shows no saved sign and a reload can bring back the earlier pick (3/3, one run saw the page show its latest pick while the earlier one was saved), the voice list highlights another engine's voice, not the current one (2/3), preview gives no visible sign it plays (3/3), «live» on every engine, the two off the line included, reads as configured not working (3/3), nothing names the main service, only the order (2/3) · harness slip: the shots dir did not exist and the blind hook refuses mkdir, so no run kept a shot; make it before the spawn · true or false: dima's call
- 2026-12-22 · vellum before its new look (bytes a1), run by the vellum codie on three practice copies · 3 goals, 3 runs, all reached · 5 spots hit by 3 of 3, 2 more by 2 of 3; 2 were new beside three other reads of the same page (clio's card, sixth sense, codie): what Enter does in a comment box, a click on a question's text that opens nothing · both true, both in the lane's plan
- 2026-12-22 23:58 · vellum's new look live (#247, a373fc65), run by clio on dima's word · 3 goals, 3 runs, 9 of 9 reached, 1 dead end · ~100 s wall for all three, 80k + 75k + 83k tokens · 4 spots hit by 3 of 3, 2 by 2 of 3: a moved ask still listed under «every ask is answered», three state lines after a send, a tab count that goes 2, 1, 3, «the agents», a spot named by glued text, no outline while typing · clio's grade from the shots, dima's call open: 6 true, 0 false; 5 new, 1 known · the sixth sense's clean and clio's own walk of the same page an hour before had missed all 5
- 2026-12-23 01:22 · vellum after the first round's fixes (#250, 6c1eb44a), run by clio on dima's word · 4 goals, the three old ones and an undo, 3 runs, 12 of 12 reached, 2 dead ends, both the same ask he can't answer · ~2 min wall for all three, 72k + 82k + 63k tokens · 3 spots hit by 3 of 3, 1 by 2 of 3: did it arrive while nobody listens, a comment that doesn't count as the answer to its ask, what «send 1 now» sends after a reopen, «not sent» under «with the designer» · of round 1's six spots none was hit again but «did it arrive», in its new words · clio's grade, dima's call open: 4 true, 0 false; her own walk of the same page met 2 of the 4 and found 2 more
- 2026-12-23 02:50 · vellum's canvas, its first page on a test server (6a's branch), run by clio on dima's word · 5 goals, phone and keyboard among them, 3 runs, 15 of 15 reached, 5 dead ends · ~90 s wall for all three, 52k + 44k + 50k tokens · 3 spots hit by 3 of 3: a return arrow drawn on top of the forward ones, arrows that start from nothing, a phone view too small to read before a tap · clio's grade, dima's call open: 3 true, 0 false; the coder knew of the overlapping words, not that the way back can't be read · harness slip: the brief named the wrong pair of arrows as the known mistake, all three said so and went on
- 2026-12-23 05:27 · vellum's canvas, a drawing made by one command and remarks on it (6b's branch), run by clio on dima's word · 6 goals, 3 runs on three practice servers, 18 of 18 reached, 0 dead ends · ~95 s wall for all three, 55k + 66k + 59k tokens · 2 spots hit by 3 of 3: whether a remark has arrived before «send», and a press on «send» that answers nothing · clio's grade, dima's call open: 2 true, 0 false; the first is round 2's «did it arrive» again, on a new page: the words of that state are one place's job, not each page's
- 2026-12-23 07:29 · vellum, a real design page inside a drawing (#255, 2e00402c), run by clio on dima's word · 6 goals, 3 runs on three practice servers, 18 of 18 reached, 1 dead end · ~2 min wall for all three, 56k + 64k + 65k tokens · 4 spots hit by 3 of 3: no way back from the loupe to the drawing, a change in the woken page that is gone without a word, a comment the loupe doesn't know of, who «any agent» is · clio's grade, dima's call open: 3 true, 1 false for his eyes (he knows what an agent is) · the sixth sense's clean on the same head an hour before had none of the four
- 2026-12-23 · renamed from fresh-eyes to uxhunter on dima's tick, and it now also hunts by keyboard, at phone width and for text that is hard to read; the sixth sense runs it, clio too
- 2026-12-23 · speak admin with no gain row (bytes#260, bee90bf0), run by the sixth sense · 3 runs · spots hit by 3 of 3: no way found to make the reading louder, plus four older page wisps (an unsaved dot on all three languages, a mark read as a pause sign, switches with no words on a phone, a 40 px slider there) · all in FRM-281 · tokens and wall time not reported

## verdict
