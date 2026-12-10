---
status: live
until: 2026-12-31
kill-read: 2026-12-14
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
