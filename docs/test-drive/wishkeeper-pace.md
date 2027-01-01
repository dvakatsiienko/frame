---
status: live
until: 2027-01-08
kill-read: '2027-01-05'
dies-when: the verdict line below is written
fits: clio
---

# wishkeeper-pace — a full wishkeeper read after each topic, about hourly by day

Ticket: none

**test card:** we believe reading my work about hourly while dima is here, and every 2 hours of work while he is away, catches a wrong claim or a lost wish of his before it reaches him · we test it on every siesta from 24 Dec 13:20, main clio and any wing · we measure per read: the hours it covered, tokens, highs real or not, and who saw each high first, wishkeeper or dima · we're right if no stretch over 2 hours of work goes unread, 4 in 5 highs are real, and at most 1 fault a week reaches dima before wishkeeper
**the second week, 1 to 8 Jan, a test of clio's habit** (dima, 2027-01-01 16:24: «put a wishkeeper on test drive again for one week … if numbers are off, then it needs to be fixed»): we believe her read as the last step of each piece holds without a timer · we test it on every piece of work, Monday's lanes too · we measure by `bun _clio/script/wishkeeper-reads.ts 7`, the day's work hours, reads, longest unread work, longest due siesta; and ten finished pieces picked at random, read before their «done» or not · we're right if no day passes 2 hours unread, no due siesta waits over 1 hour of work, 9 of the 10 pieces were read first, and dima reminds me 0 times
**off on any day → fixed that day**, by changing how I work, never by a timer; off at the end → the cause and a new fix go to him with the numbers
**kill rule:** 6 full reads in a row with nothing worse than a low → the pace goes back to him, not back by itself
**before it:** 14–35 runs a day in late November; the cheap pass alone from 3 Dec (FRM-680), then 0–5 a day, with no trial and no date to notice it; 17 of 41 hours unread in the 24/7 days (`.scratch/retro-247/page.md`)

## stress list
- a day of short asks in many areas — hourly reads — highs per read, tokens per day
- a 24/7 night — a read each 2 hours of work — hours left unread
- a checkpoint or a one-chunk read — must not count as a full read (`siesta-gate.ts`) — the `last full read` stamp stays

## rounds
- 2026-12-24 13:20 · main, the retro, the CV links and the seals, 09:30 to 13:20 · 3.8 h covered, ~224k tokens · 2 high, 6 medium, both highs real, found before dima
- 2026-12-24 14:10 · main, 13:13 to 14:10, the research ticks and the favicon · 1 h covered, ~292k tokens · 2 high, 9 medium, both highs real, found before dima
- 2026-12-24 16:02 · main, 14:02 to 16:02, two seals, the CLI's second read, the updates list · 2 h covered, ~317k tokens · 2 high, 7 medium, 4 low, both highs real, found before dima
- 2026-12-24 17:59, main, 2 h since the last read, medium on the plan · ~174k tokens · 2 high, 3 medium, 2 low · both highs real, in claims made to dima (a freeze said to come only under AFK, a wrong «since») · all acted within the hour
- 2026-12-26 18:32 · main, 15:35 to 18:30, the plan, the vellum lane, the achievements log · 3 h covered, ~165k tokens · 0 high, 3 medium, 2 low, all three real and fixed
- 2026-12-28 13:03 · main, 11:27 to 13:00, the vellum looks, the touch test, three signs · 1.6 h covered, ~295k tokens · 0 high, 8 medium, 2 low; six fixed the same turn, two under `rules/` asked
- 2026-12-28 14:26 · main, 13:03 to 14:26, the Cua trial, the CV places, the rules · 1.4 h covered, ~287k tokens · 0 high, 7 medium, 2 low, all real and acted on; one was a possible security gap told to dima late
- 2026-12-29 02:41 · main, 00:18 to 02:37, the night's landings and news · 2.3 h covered, ~330k tokens · 0 high, 6 medium, 5 low, all six acted on, before dima woke
- 2026-12-29 08:25 · main, 02:37 to 08:25, vellum's parts, the last spec, the handoff · 5.8 h by the clock, about 2.5 h of work, ~216k tokens · 0 high, 8 medium, 3 low, all eight acted on before dima woke
- 2027-01-01 15:45 · main, 31 Dec 18:25 to 15:42, the CV, trophies' planning, Monday's plan · 21 h by the clock, a night in it, ~90k tokens in 1.7 min · 1 high, 3 medium, 1 low; the high real (the small fixes had no spec for Monday), found before dima, all acted on within the turn. the pace itself slipped: no read all day until he asked for a tail-free thread
- 2027-01-01 16:05 · two at once, on dima's ask: 13:00 to 16:02 (~153k tokens), and the night with every memory edit (~107k) · 1 high, 9 medium, 6 low · the high real and his: the web-lookup review he was promised for the first boot had slipped; all ten acted on or asked
- 2027-01-01 16:18 · targeted, three commits of rules · ~128k tokens, 2 min · 0 high, 5 medium, 3 low, all five fixed the same turn
- 2027-01-01 16:23 · targeted, the piece those fixes became, its first run as the review step · ~92k tokens, 1.7 min · 1 high, 5 medium, 2 low · the high real: Speak's exit line still asked for the old headphones behaviour; all fixed, then read again
- 2027-01-01 16:40 · targeted, Monday's whole plan, the second round on the last high · ~191k tokens, 2.8 min · 1 high, 5 medium, 2 low · the high real: a Sunday reminder nobody would deliver; all fixed or answered by him
- 2027-01-01 17:31 · targeted, iTrout's nest and the CV's theme switch · ~103k tokens, 1.8 min · 2 high, 4 medium, 2 low · both highs real: a fourth note lost before the nest sees it, arrow keys doing two things on the CV's cover; all fixed, the second read waits for Monday's fresh week

## verdict

- 2027-01-01 · **adopted** (dima's o4 tick, 15:53: «always use it whenever applicable … I don't want to lower wishkeeper usage too much … forgotten is not allowed») · 47 reads in nine days, 20 with a serious find. the pace: after each big topic, and never over 2 hours of work unread; his every prompt now says it when a read is overdue
- 2027-01-01 16:20 · dima turned down a self-start («random points … often useless»): she is clio's code review, the last step of each piece of work, two rounds at most, started by clio; the passport says it now
- 2027-01-01 16:24 · **reopened for a week** on dima's word, the card above; the week before it: 4 of 9 days past a limit, 23 and 29 Dec by minutes, 31 Dec with 3.0 h of work unread, 1 Jan with a due siesta waiting 1.3 h
