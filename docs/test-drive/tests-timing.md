---
status: live
until: 2027-01-06
kill-read: 2026-12-30 — read, neither half fired: no break on main stood over 21 min, a median commit takes 7 s against 6 to 8 before
dies-when: the verdict line below is written
fits: codie sixth-sense
---

# tests timing — heavy suites once per finished piece

Ticket: FRM-780 (dima's words: W11 to W14)

born 2026-12-22 on dima's word (W11: «let's also test drive this attempt to fix tests, once the solution is fully delivered and we have the new test running mode»; W12: a measure after 1 week and another after 2).

**test card:** we believe tests that stop at 10 s on a commit, run whole once per finished piece and never on a push cut the Mac's test cpu, and break main no more than twice a week · we test it by every frame commit, piece and push for 14 days · we measure with the same script as the «before» side · we're right if the cpu of test runs per commit falls by a third or more, no commit or push is slower at the median, and at most 2 breaks a week are first seen on main

**kill rule:** a break on main that stood over an hour, or a slower median commit → the part that caused it goes back.

## the setup

- the «before» side: `docs/knowledge/fleet-stories/useless-tests-roast-dimas-mac/measures/before-the-new-timing.md`; each read runs `scripts/measure-tests-window.py` beside it over its own week and prints the difference
- a piece's suites sit in the queue's cpu log beside the hand runs, where a push's never did: the read says how much of the total is pieces (`suites-in-clean-clone.sh` in the row), or the old side looks cheaper than it was
- compare per commit and per active day, never week against week: 16, 18 and 20 Dec were rest days, and the holidays sit inside this window
- a break first seen on main: a red `CI` run on main whose commit had no green piece, or had one that missed it; which of the two is what the log says
- for the 29 Dec read: count the pieces beside the whole runs, and say what twenty lanes would do to the commit turn (FRM-780:W2, never proven)
- dima's own question (W14): the cpu should fall, but does anything get faster?

## the break log — one line per break first seen on main

- date · commit · the test · had a green piece? · minutes main stood red · what would have caught it

- 2026-12-23 · c323d146 · a spawn with no timeout in a test file · «?» · 9 · the file's own check, which a commit past 10 s owes to the piece
- 2026-12-23 · 973a3c02 · «every name of the store is guarded», a store emoji typed by hand, red over three landings · «?» · 21 · the same test at the piece's end
- 2026-12-23 · b56d5c15 · no test: npm did not hold the renovate version asked for · not ours · 6 · nothing here
- 2026-12-23 · 3697330e · `TestSmnReachesTheThreadThroughTheRealShell` · «?» · 9 · «?»
- 2026-12-24 · 392adaf1 · `TestATreeWithAProcessInItStays`, green on the Mac, red on Linux · yes · 15 · a Linux run before the landing
- 2026-12-24 · e1264e06 · `TestALandingNamesATreeThatStayed`, Linux has no `trash` · yes · 15 · a Linux run before the landing
- 2026-12-24 · a7e11bec · «every binary a test execs is installed by the ci job», after the test machine's cache clean · «?» · 12 · the same test at the piece's end
- 2026-12-24 · df694472 · `gate-queue --long`, «the line's end reaches neither the batch's children nor the caller» · yes · 5 · nothing: a flake, green on its branch and on a rerun of the same commit. the red run took 2.4 s where a good one takes 0.2, and the queue's 2 s wait before a KILL is the only sleep of that length beside its 40 tries, so it may have ended the batch's own group once (an inference); a second sight → the queue's code is read, never the test's limit. the second sight, 24 Dec on a branch: a real bug of the queue, not the test. its 3 min watcher, killed the moment it was made, ran the queue's own cleanup and ended the batch's children; looped in the test machine under load, 92 of 2,383 runs before the fix, 0 of 2,610 after
- 2026-12-24 · 39636fe5 · «crew-codie fits its crew cap», and the sixth sense's · «?» · 7 · the same test at the piece's end
- 2026-12-24 · 63682062 · «a whole run keys the code it ran on», 14.9 s · «?» · 4 · «?»
- 2026-12-28 · c8dbbd14 · «two door writers at once lose no change» · «?» · 4 · «?», it reads like a race
- 2026-12-28 · 3e2f6e49 · «the sheet of what herdr can draw», two rows · «?» · 6 · the same test at the piece's end
- 2026-12-28 · fb47db9c · «?» · «?» · 6 · «?»
- 2026-12-29 · 82809e55 · «no command of ours starts node or npx, outside the kept list» · «?» · 9 · the same test at the piece's end
- 2026-12-29 · c962164f · «every tracked test gives each spawnSync and execFileSync a timeout» · «?» · 12 · the same test at the piece's end; the second break by this rule after 23 Dec

## rounds

- 2026-12-22 · day 0, the lane that built it · its last three pieces ran their suites in 174, 111 and 78 s, once each; the push after each took about 10 s and ran none; from push to green GitHub took 233 s before the split, then 194 and 265 s, the last one queued behind the run before it
- 2026-12-22 · day 0, the price of finishing each check · three pushes in 41 s: the first check took 370 s, one slow half of x's tests alone 5 min 44, and the last push heard its answer 539 s after it went out, 329 of them in the queue; watch how long a lane waits, not only how long a run takes
- 2026-12-24 · the done test read over 23 Dec, a busy day of two lanes and 294 commits · a commit's own tests: median 3 s, worst 11 s · 109 pushes, median 10 s, worst 25 s, none ran a suite · 38 whole runs at a piece's end, 101 min · main: 109 checks, two cancelled, both still waiting · push to green 196 s at the median, 286 s before · 📌 two sides for the 29 Dec read: test cpu per commit was 134 s against 95 s on 21 and 22 Dec, go alone 270 min that day (the cli lane), and main broke five times in two days by our own tests, past the card's two a week, each back to green within 21 min
- 2026-12-30 · the week 22 to 28 Dec against the two before, 15 to 21 and 8 to 14 Dec
  - a median commit, wait included: 7 s, 6 and 8 before; its own tests 4 s, 2 and 3 · a median push 11 s, 28 and 50 · push to green 229 s, 312 and 308
  - 🔴 main broke 12 times, 4 and 1 before; one was npm's, so 11 are ours against the card's 2 a week. none stood past 21 min; before, one stood 187 min and one 513
  - 🔴 test cpu per commit made: 109 s in the queue's log, 79 and 94 before. the go-test vm's cpu is not in that number (`script/test-cpu-budget.sh` says so): with it, 143 s, 96 and 138 before, an upper bound, since 22 cut runs may count twice. no third less, either way
  - which suites: in the queue's own rows `turbo:proof`, the go runs started by hand and the cc mods hold about 700 min each of 2,857; beside it the vm's 892 min, x's whole go suite, 173 runs
  - when: 2,544 of the 2,857 min fell on 22 to 24 Dec, two lanes and x's own work, all 173 go runs among them; per commit made in the queue's log: 129 to 141 s on those three days, 5 on 25 and 26 Dec, 65 on 28 Dec, 80 on 29 Dec
  - the 6 Jan read adds the vm's cpu for each week and compares days of x work with their like

## verdict
