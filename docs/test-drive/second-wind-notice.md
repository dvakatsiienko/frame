---
status: adopted
until: 2027-01-02
kill-read: 2026-12-29
dies-when: the verdict line below is written
---

# second wind notice — does the clearer first notice stop clio from starting new work

Ticket: FRM-505

**test card:** we believe a notice that says «start nothing new» makes a thread refresh sooner · we test it by every refresh of clio's thread for a week · we measure the tokens at the refresh, the minutes from the notice to it, and how many Claude Code forced · we're right if none is forced and at most 1 in 10 goes past 550k tokens (the 55 % line)
**kill rule:** two forced refreshes, or three in a row past 550k, before the kill-read: the words don't work, and the mod has to hold new work itself, dima's yes first.

## before, 23 to 25 Dec, the old words

- the notice at 45 %: «a second wind is coming … wind at a good point of your own, nothing is urgent»
- 18 refreshes: 7 past 550k, 2 forced by Claude Code, the largest 620k; the middle one came 23 min after the notice, the slowest 126 min
- 25 Dec: the notice at 12:37, clio kept starting new work, the refresh at 13:39
- dima, 13:29: «you seem to kind of ignore the auto second-wind suggestions on the boundaries»

## the fix, live 25 Dec 13:56, frame 9b8c65df

- the first notice now says: start nothing new, a new wish goes into the handoff, finish what is in hand to the nearest whole point, wind there; an open talk with dima is no reason to wait
- the second notice at 55 % is unchanged, and the lines stay where they were
- locked: `x-mod-stash/tests/wind.test.ts` goes red when these words leave

## how to read it

- `python3 -I docs/test-drive/second-wind-notice/measure.py <clio's transcript>`: a line a refresh, its time, manual or auto (forced), its tokens, then the notice's time and tokens

## rounds

- 2026-12-25 14:28 · round 1, the first refresh on the new words · notice at 447k, refresh at 457k, 2 min later, by hand, nothing forced · good, but an easy case: dima was waiting to cook and nothing was running
- 2026-12-25 15:09 · round 2 · notice at 446k, refresh at 487k, 4 min later, by hand, nothing forced · good: he was sending his last findings, they were folded first
- 2026-12-26 · rounds 3 to 6 · notice at 445k to 448k, refresh at 469k, 477k, 550k and 434k (before any notice), 3 to 16 min later, by hand, nothing forced
- 2026-12-28 · rounds 7 and 8 · notice at 448k and 447k, refresh at 493k and 501k, 4 and 8 min later, by hand, nothing forced

## verdict

**adopted**, 2026-12-28, a day before the kill-read on dima's word to solve what is dated: 8 refreshes on the new words, none forced, one past 550k by 0.3k (1 in 8, the bar said 1 in 10; the old words: 7 in 18, 2 forced). the middle one came 4 min after the notice, was 23.
