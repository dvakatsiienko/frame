---
status: adopted
fits: clio
until: 2027-01-01
kill-read: 2027-01-01
dies-when: the verdict line below is written
---

# tilde — the lane coordinator that takes lane traffic off clio's thread

Ticket: [FRM-368](https://linear.app/x-com/issue/FRM-368)

**test card:** we believe a tilde beside every side or quick lane unloads clio's thread and keeps both contexts lean · we measure each run day: tilde's and clio's starting context (first request, net of the first message), the member pings that reached clio against tilde, and clio's compactions · we keep tilde when clio's lane traffic falls and neither context grows past today's

**kill rule:** clio still answers most of a lane's pings, or tilde's starting context passes clio's.

## the log — one round a run day

- 2026-12-15 · run 1, the herdr look lane (FRM-591), tilde from 12:23 · starting context: tilde ~69k (33.2k read + 35.6k written), clio ~127k · lane pings to clio after the switch: one member ask (codie's, routed back to tilde) and tilde's own lines; the full day's count at the halt
- 2026-12-15 · run 1, the whole day (raw: [day 1](tilde/2026-12-15-day1.md)) · member messages after 12:23: tilde received 47 (codie 29, sixth sense 18), clio 4 (codie 3, sixth sense 1), plus 9 from tilde · compactions: tilde 0, clio 2 · tilde's context 69k → 287k with no compaction, clio's last request 289k · verdict pending: lane traffic left clio's thread; tilde's context grew to clio's size in one day, a second run day decides
- 2026-12-17 to 22 · three more run days, first → last request of tilde's day: 17 Dec 88k → 347k, 21 Dec 68k → 374k, 22 Dec running; clio's own start is 119k · messages reaching clio: 20–32 on a one-lane day before tilde, 60–130 a busy November day, 19 on 21 Dec · instructions corrected 22 Dec, since six of them were stale (a dead log, a paused retro, a takeover command with no ids) · not a fair comparison yet: read again tonight, the kill-read is 24 Dec; the verdict also removes the old would-do reader in `x fleet stats`, which nothing writes to now
- 2026-12-22 into 23 · the longest run yet, for tilde and for clio, and still going (dima, PK-349:W3286: «an especially interesting evidence day»), read at 00:41 with the clock starting at each thread's first request and no gap over an hour · tilde 07:07 → 00:40, 17.6 h, 732 replies, 3 compactions, 69k → 467k at most; its longest before: 11.9 h on 21 Dec · clio 06:50 → 00:41, 17.8 h, 1,554 replies, 12 compactions, 119k → 588k at most; her longest before: 15.1 h on 14 Dec · tilde ran both lanes, frame and vellum, all day; the count of member messages reaching clio is read at the end of the run
- 2026-12-23 · the end of that run (dima asked for it twice, PK-349:W3286): tilde 22 Dec 07:04 → 23 Dec 13:18, 30.2 h, 2,219 requests, 4 compactions, 69k → 558k at most, stopped for a fresh start · clio 22 Dec 06:43 → 23 Dec 13:52 and still open, 31.2 h, 4,959 requests, 16 compactions, 119k → 588k at most · messages from other threads that started a turn: tilde 277, clio 71, so about four of five stayed out of clio's thread; pings held by quiet comms are not in either count · both lanes kept moving the whole time but for the night's wait for his go
- 2026-12-24 · the kill rule read at 07:15, not met: on the 30 hour run about four of five messages that started a turn went to tilde (277 against clio's 71), and tilde starts at 69k against clio's 119k · the open worry stays growth, not start: tilde reached 558k on that run · since the fresh start of 23 Dec both lanes run on; the verdict is dima's, by 31 Dec

**verdict, 2027-01-01: adopted** (dima): the lane traffic left clio's thread and the load is split as meant. no fresh start once a day, a full thread is natural in 24/7 mode; a better way would be for everyone, not for tilde alone.
