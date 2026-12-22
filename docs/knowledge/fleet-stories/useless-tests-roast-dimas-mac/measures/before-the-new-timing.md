# before the new timing: what tests cost, read 22 Dec 2026

the «before» side of the trial dima asked for (22 Dec 15:02). it starts the day FRM-780 lands, with a read after one week and after two; each read runs the same script over its own week and prints the difference.

`python3 scripts/measure-tests-window.py <from> <to, exclusive>`

## 2026-12-08 to 2026-12-15, exclusive

- a commit in frame, wait included: median 8 s, slowest tenth from 62 s, worst 353 s, 428 runs
- a push, wait included: median 50 s, slowest tenth from 56 s, worst 161 s, 342 runs
- a commit's own tests: median 3 s, slowest tenth from 11 s, worst 29 s, 287 runs
- test work on pushes: 15 min in all, 13 pushes with a record
- cpu of queued test runs, pushes not counted: 96 cpu-min a day over 7 active days, 94 cpu-s per commit made; cc mods are 56 % of it
- go tests: 45 cpu-min an active day, 13 runs
- checks started on a full mac (load 20 or more): 5 % of 5354, median load 9
- github, push to green: median 308 s, slowest tenth from 374 s, worst 42836 s, 144 runs
- github runs on main: 278, green 144, red 2, cancelled 132

## 2026-12-15 to 2026-12-22, exclusive

- a commit in frame, wait included: median 6 s, slowest tenth from 21 s, worst 454 s, 656 runs
- a push, wait included: median 28 s, slowest tenth from 82 s, worst 529 s, 283 runs
- a commit's own tests: median 2 s, slowest tenth from 9 s, worst 27 s, 292 runs
- test work on pushes: 184 min in all, 227 pushes with a record
- cpu of queued test runs, pushes not counted: 124 cpu-min a day over 7 active days, 79 cpu-s per commit made; cc mods are 42 % of it
- go tests: 26 cpu-min an active day, 7 runs
- checks started on a full mac (load 20 or more): 3 % of 4558, median load 8
- github, push to green: median 312 s, slowest tenth from 370 s, worst 503 s, 134 runs
- github runs on main: 275, green 134, red 16, cancelled 125

## 2026-12-21 to 2026-12-23, exclusive

- a commit in frame, wait included: median 9 s, slowest tenth from 55 s, worst 585 s, 454 runs
- a push, wait included: median 32 s, slowest tenth from 105 s, worst 774 s, 170 runs
- a commit's own tests: median 4 s, slowest tenth from 12 s, worst 27 s, 240 runs
- test work on pushes: 113 min in all, 116 pushes with a record
- cpu of queued test runs, pushes not counted: 361 cpu-min a day over 2 active days, 95 cpu-s per commit made; cc mods are 62 % of it
- go tests: 54 cpu-min an active day, 15 runs
- checks started on a full mac (load 20 or more): 6 % of 3438, median load 10
- github, push to green: median 286 s, slowest tenth from 360 s, worst 536 s, 70 runs
- github runs on main: 128, green 70, red 1, cancelled 57

## how to read it

- 16, 18 and 20 Dec were rest or near-rest days, so compare per commit and per active day, never week against week alone
- 21 and 22 Dec stand apart because they were the busiest: the nearest thing to «many lanes»
- the push's own test work has a record only since 14 Dec
- dima's question for the trial: the CPU should go down, but does anything get faster, since GitHub needs longer than the Mac for the same tests?
