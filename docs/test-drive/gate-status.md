---
status: live
until: 2027-01-13
kill-read: 2027-01-12
dies-when: the verdict line below is written
---

# gate-status — one read of the test queue against looking by hand

Ticket: FRM-812

dima, 29 Dec 2026: «the test queue view: let's try to build it and measure whether it is useful; if not, delete it.»

`x gate status` says who holds each turn of the queue, who waits and how the last runs ended. it takes no turn and frees none.

**test card:** we believe a session that wants to know «is my commit waiting, or did it fail?» asks this verb and no longer digs in the queue's files · we test it by leaving both ways open for two weeks · we measure the hand looks at the queue a week (a `ps`, a `cat` or a `tail` of its files), about 95 before, and the calls of the verb in `x stats` · we're right if the hand looks fall under half and nobody is told «queued» of a run that had failed
**kill rule:** on the kill-read date the hand looks stand at half or more of 95 a week → the verb goes, `--status` in `script/gate-queue.sh` with it; the rows a killed run leaves in the log stay

## start

- 29 Dec 2026, live with FRM-812's landing; the count before: `.scratch/cli-drift-check/2026-12-29.md`

## verdict

open; clio reads it on 12 Jan
