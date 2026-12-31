---
status: dropped
until: 2027-01-04
kill-read: 2026-12-31 met, three handoffs in a row saved no lookup
dies-when: the verdict line below is written
---

# handoff-details — a script copies the exact details into clio's handoffs

Ticket: none

**test card:** we believe a thread that wakes from its handoff looks fewer things up again when the exact strings are copied by a script · we test it by running `bun ~/frame/_clio/script/handoff-details.ts <transcript>` at every handoff of main clio for a week · we measure the details the handoff itself lacked, how many of those the next stretch used, and the bytes it adds or saves · we're right if, over 5 handoffs, at least 5 details the handoff lacked were used after the pickup, and no handoff grew.
**kill rule:** three handoffs in a row where nothing the block added was used, or one secret printed.

where it comes from: a model's summary keeps at most 16 % of recurring details, mechanical extraction 79 % ([Compact-Bench, Oct 2026](https://arxiv.org/abs/2610.31710), abstract only); dima's tick, 28 Dec: «let's try.»

## stress list
- commits — a day with a quick lane and clio committing in one tree — hers only, none missed
- live tasks — a watch started two handoffs ago — still listed, a finished one gone
- files — a day of 30+ files — whether anyone used the list
- numbers — a measuring day (fl's runs) — copied right, still clear without their sentence
- a wing's handoff — its commits sign as clio too — none of main's in it

## rounds
- 2026-12-28 · replayed on the stretch before the 18:40 handoff, already written by hand · 2.5 KB, under 1 s; 6 of 6 commits, 3 of 3 sockets, 2 of 2 live watches, 5 numbers · the handoff lacked 1 of 6 commits, 9 of 25 ids and all 33 files; of those, the next 35 minutes used 4 files, all four common ones it would have opened anyway · even with the usual door: the hand-written one was already good on what mattered
- 2026-12-28 · the 19:39 handoff, read at 21:32 after two hours of work · 3 KB of the 23 · used: tilde's socket (12 sends), the two watch ids (seen alive, never stopped), the review-round file's path; the shas, the 28 other files, the urls and the numbers never · of the used ones only the file path was missing in the hand-written part, and it stands in the siesta skill too · no lookup saved that i can name
- 2026-12-28 · the 21:31 handoff, read at 23:05 after an hour and a half of work · 1 KB of the 20 · used: tilde's socket (17 sends) and the round file's path; both stand in the hand-written part or a skill too · the shas, urls and the number never; the wrong rows were in the way of nothing · no lookup saved, the second time in a row
- 2026-12-29 · the 00:35 handoff, read at 02:40 after two hours of night work · 1.5 KB of the 28 · used: tilde's and fl's sockets, the two watch ids (seen alive), one spec path · all of them stand in the hand-written part too; the shas, urls, 50 ids and numbers never · no lookup saved, the third time in a row; wrong in one row: a task id and a port of a practice server that no longer ran
- 2026-12-31 · the kill rule read · met: three handoffs in a row, nothing the block added saved a lookup

## verdict

dropped, 2026-12-31: three handoffs in a row the script's block saved no lookup; what the next stretch used already stood in the hand-written part.
