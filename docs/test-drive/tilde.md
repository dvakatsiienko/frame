---
status: live
fits: clio
until: 2026-12-29
dies-when: the verdict line below is written
---

# tilde — the lane coordinator that takes lane traffic off clio's thread

Ticket: [FRM-368](https://linear.app/x-com/issue/FRM-368)

**test card:** we believe a tilde beside every side or quick lane unloads clio's thread and keeps both contexts lean · we measure each run day: tilde's and clio's starting context (first request, net of the first message), the member pings that reached clio against tilde, and clio's compactions · we keep tilde when clio's lane traffic falls and neither context grows past today's

**kill rule:** clio still answers most of a lane's pings, or tilde's starting context passes clio's.

## the log — one round a run day

- 2026-12-15 · run 1, the herdr look lane (FRM-591), tilde from 12:23 · starting context: tilde ~69k (33.2k read + 35.6k written), clio ~127k · lane pings to clio after the switch: one member ask (codie's, routed back to tilde) and tilde's own lines; the full day's count at the halt
