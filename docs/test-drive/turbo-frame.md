---
status: adopted
until: 2027-01-03
kill-read: '2026-12-14 — read 14 Dec: 10 Dec 12:00 to 13 Dec, 215 commits, median 6.4 s (11 Dec 96 at 5.7 s, 13 Dec 58 at 5.1 s), waited 1.5 and 0.3 s each vs 6.1 on 8 Dec (123) and 1.7 on 9 Dec (61): under 10 s and fell, FRM-741 holds'
dies-when: the verdict line below is written
fits: codie
---

# frame's commits and pushes — the numbers before and after

Tickets: FRM-741 (commits), FRM-740 (pushes on turbo)

PK-483:W74 (2026-12-09 19:31, dima): let's move toward simpler commits, but carefully: probe and measure everything so we don't mess it up; I want our builds meaningful, no redundant work.

## commits (FRM-741)

**test card:** we believe one repo copy per commit and no wait behind a push bring frame's commits to seconds · we test it by every landed commit of the 3 days after the land · we measure the median and the seconds waited per commit with the query below · we're right if the median is under 10 s and the wait fell
**kill rule:** read 3 days after the land: the median commit, waiting included, is under 10 s and the seconds waited per commit fell, against earlier days with about as many commits, or FRM-741 reopens

the read, before and after: `FROM_DAY=<day> TO_DAY=<day> duckdb < docs/test-drive/turbo-frame/commits-read.sql`. it reads x's traces, since the gate queue's log names no repo.

### before, 26 Nov to 10 Dec 12:00, frame's landed commits

- all: 1,165 commits, median 13.1 s, p90 201.5 s, 45.0 s waited per commit, 14.55 h waited; the hook and the commit alone, median 7.2 s
- 26 Nov: 119 commits, median 75.7 s, 112.0 s waited each
- 30 Nov: 251, 50.4 s, 69.0 s
- 1 Dec: 165, 9.7 s, 45.0 s
- 2 Dec: 177, 15.0 s, 32.9 s
- 3 Dec: 124, 19.3 s, 45.2 s
- 8 Dec: 123, 10.1 s, 6.1 s
- 9 Dec: 61, 5.8 s, 1.7 s
- 10 Dec to noon: 52, 6.9 s, 0.4 s

the last two days were quiet already, so a fall against them alone proves nothing.

### one copy of the repo, 10 Dec 12:08, load 5.5

- today's copy script with nothing to run: 0.93 to 0.98 s; six at once, about what a commit starts: 1.92 s and 8.15 s of system cpu
- the file tree alone from git: 0.37 to 0.79 s
- a clone of a finished copy: 0.04 s and 0.02 s of system cpu; six at once 0.19 s; deleting one 0.15 s

### many at once and one beside a push, 10 Dec 13:00 to 13:34

one-file ts commits in separate worktrees of a throwaway clone, each beside a real `x lane push` that runs its suite; one run each, the load at the start in brackets. «old» is main at 149fa6ab, «new» is 2747bdbd, «new, own tests only» is a9a40db5.

- one commit alone, no push, five each: old median 6.6 s, new 5.3 s
- eight at once:
  - old: median 76.8 s, worst 105.3 s, none refused, push green (4.8)
  - new: 29.9 s, 30.2 s, one refused, push red (7.9)
  - new, own tests only: 24.3 s, 24.7 s, none refused, push green (21.1); with a file 17 test files read: 25.7 s, 26.2 s, none refused, push green (33.6)
- sixteen at once:
  - old: 157.4 s, 220.1 s, none refused, push green (33.9)
  - new: 66.0 s, 66.4 s, one refused, push red (11.4)
  - new, own tests only: 43.4 s, 44.6 s, none refused, push green (38.8); with a file 17 test files read: 44.6 s, 45.7 s, one refused, push green (59.3)
- one commit beside a push, ten rounds, the line is every one under 10 s: **not met**
  - new: 10.2 to 15.8 s, 9 of 10 at 10 s or more (27.6 to 91.0)
  - new, own tests only: 7.7 to 20.5 s, 4 of 10 at 10 s or more (11.1 to 46.2)

the loads carry over from the run before, so the rows are not of like load.

where a lone commit's seconds still go: the test step took 3 to 12 s in these ten rounds and ran no test at all, only to learn that none is related; the typecheck beside it 2 to 6 s.

### at the two fixes, 11 Dec 12:07 to 12:20

the same rounds at a2b0819b («fixes»: a commit's copy keeps its own vitest cache, the related-test ask runs warm), dima off the mac. every push beside them went red at about 41 s on one test the branch broke (`git-fixture.test.ts` flagging `index-run.test.ts:622`, fixed after), so each ran its suite to that red and was still running when the commits ended.

- one commit beside a push, ten rounds: 4.1 to 4.9 s, 0 of 10 at 10 s or more, the load at the start 2.2 to 18.5: **met** (exit 9)
- eight at once: median 18.5 s, worst 18.8 s, none refused (11.4); with a file 17 test files read: 20.6 s, 20.8 s (29.4)
- sixteen at once: median 39.9 s, worst 41.1 s, none refused (12.0); with a file 17 test files read: 37.5 s, 37.9 s (43.9)
- against old main (8: 76.8 s, 105.3 s; 16: 157.4 s, 220.1 s): both lower, **met** (exit 7); the median about four times faster at 8 and at 16, the worst five to six times

a lone commit beside a push went from 10.2 to 15.8 s at 2747bdbd to 4.1 to 4.9 s, the two fixes together; which one gave how much was not timed apart.

## pushes (FRM-740)

**test card:** we believe turbo's cache lets a push replay every suite whose files did not move, so the go suite and the mods' vitest can leave the commit at no cost · we test it by every frame push for 14 days after the land · we measure each push's tasks, hits and seconds from turbo's run summaries · we're right if the median push that carries code is at or under 30 s, the gate tools' tests hit the cache at 70 % or more, and ci went red at most once on a test that was a local hit
**kill rule:** read on day 14 after the land: any of the three missed, and turbo goes away

the read after: `bun run turbo:report` prints per task its runs, its hits and its seconds; `bun run turbo:report --sha <sha>` which tasks of that commit's pushes were hits. the push twin keeps each run summary in `~/.local/state/x/turbo-runs/`, and its gate log row in `gate-steps.log` as before, all cache or not.

### before, 30 Nov to 14 Dec 17:20, 12 days with a row

the read: `duckdb -no-agent -c ".read docs/test-drive/turbo-frame/pushes-before.sql"`.

- code pushes alone: 355 ran the twin, median 40.0 s, mean 47.5 s, p90 80.6 s; 292 skipped it (a branch, or only pocket, memory or `.md`)
- the go suite at commit (`x-go-reads`): 138 runs past 5 s, median 61.0 s; its 1,282 rows, most of them a skip, 10,798 s in all
- the mods' vitest at commit (`mods-vitest`): 234 runs, median 10.0 s, 2,473 s in all
- the before number: 47.5 s a code push, plus the moved suites' 13,271 s spread over those 355 pushes, 37.4 s more: **about 85 s a code push**
- not in it: x's go suite run by `x lane commit`'s ci step on main and by hand, 82 more runs in x's cpu log, which keeps no wall seconds

### the commit's typecheck and tests through turbo, 14 Dec (slice 07)

the commit's two whole-tree gates are turbo tasks in the index copy: `typecheck` keyed on every tracked file but prose and the pocket, plus herdr's types; `test:commit` on every tracked file, the staged list and the branch. a tree an earlier green read replays: a `--dry` then its commit, a commit retried after a red message, a prose or pocket commit's typecheck.

- before, 30 Nov to 14 Dec, frame's green commits in `gate-steps.log`: typecheck 1,487 runs, median 3 s, p90 5 s; the related tests 1,472 runs, median 4 s, p90 10 s
- a replay, 14 Dec 19:00, load 20: typecheck 1.2 to 2.0 s, the related tests 1.3 s, the index copy included
- a miss costs turbo's hashing on top, under 1 s at that load

**trace-based test picking (turbo 2.11.14, experimental): dropped for now.** one run, 14 Dec 18:54: `TURBO_EXPERIMENTAL_TRACE=1 turbo trace affected --changed script/lib/turbo-tasks.ts --json` took 1.0 s and picked 590 tests (435 vitest files, 346 of them only because a name matched, 97 it could not read; 146 go tests by file), where `vitest related` picks one file in 0.5 s. it reads none of frame's `bun`-run test tasks (6 uncovered, the commit's own among them). the related pick stays; a later turbo release earns one rerun of the same line. rerun on 2.11.17, 21 Dec: 0.75 s, 600 picks (354 by a name match, 97 unread), the same shape: still dropped.

### the want line, 14 Dec 19:06 (slice 08)

one sha pushed six times through `x lane push` in a throwaway clone with its own bare remote, the remote's main set back before each push; the clone's own cache starts cold; the mirror check sits out, as it reads ~'s links into the main checkout. the proof: `~/.local/state/x/lanes/turbo-frame/proof-08.sh`.

- the warm push: 111 s, all 7 tasks run, x's go suite 110 s of it, load 16.8
- five repeats, the test step (the twin's row, copy included) and the whole push: 1 s and 2 s, 1 s and 1 s, 1 s and 1 s, 0 s and 2 s, 1 s and 1 s; load 13.6 to 15.4; all 7 tasks hits each time: **met, every one under 5 s** (exit 11)
- one go source file changed: 58 s, x's go suite (58 s) and the rest (19 s) ran, the other five replayed

## verdict

- 2026-12-30 · adopted, on dima's tick · 14 to 22 Dec, 317 pushes: the test step's median 22 s against 40 s, gate tools replayed 85 %; main went red on 4 commits after a local hit, all one Mac against Linux test, not the cache's doing, so the kill rule's letter fired and he kept it · pushes run no tests since 22 Dec (FRM-780), it saves at the commit: typecheck 1 s, tests 2 s at the median
