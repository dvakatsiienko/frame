---
dies-when: dima reads the same weekly number on the desktop app's usage page, herdr and sline the same minute (FRM-720's want line), and this answer lives in x-mod-stash's FTR usage lines
---

# weekly meter — where each weekly number comes from

Ticket: FRM-720

the question: herdr and the cc band read 98 % when the desktop app's usage page read 99 % (29 Nov 19:06), and 92 against 93 on 20 Nov. which source and which rounding gives the page's number, and can a session read it with its own login?

## 1 · our pipeline, one reading end to end (cc 2.1.334, read 2 Dec; 2.1.336 re-read 4 Dec)

1. the API response carries `anthropic-ratelimit-unified-7d-utilization`, a fraction. cc's engine turns it into the mods' `percentUsed`: `Math.min(Math.round(u * 1000) / 10, 100)`, one decimal at most (the engine types: «0 to 100 with at most one decimal»). every reading seen, 2 to 4 Dec, is whole: the header carries the week **rounded to the nearest whole point** (§ 3: precise 92.4 → 92, 92.6 → 93)
2. the engine fires `session.measure` only when a window moved past a whole point (FRM-679)
3. x-mod-stash's `saveUsage` (`home/.claude/plugin-x/mods/x-mod-stash/hooks/usage.ts`) writes `percentUsed` unchanged into `~/.claude/shelf/cc-usage-window.json` as `seven_day.used_percentage`, with the ask's time as `read_at`; no rounding, no cast
4. herdr chat's week meter takes `rate_limits.seven_day.used_percentage` from that file through x-herdr-deck (`home/.config/herdr-app/mods/x-herdr-deck/main.js:375`) and draws `Math.round(pct)` (`home/.config/herdr-app/mods/x-herdr-chat/band-view.js:346`): nearest, a half up
5. sline never read the shelf file: cc's statusline payload hands it `rate_limits.seven_day.used_percentage`, the header figure, and it printed `%.0f` (`home/.claude/sline/usage.go`): Go's nearest, a half to even (98.5 → 98)
6. the cc band draws no weekly number: it carries the 5h and the context only

the lag: the file moved only when a response from some cc session landed; spend in the desktop app moved it only at the next cc response, and the mod had no stale age for the weekly reading.

## 2 · the usage endpoint, the page's own source

- cc's `/usage` and its `get_usage` control request read `GET /api/oauth/usage` with cc's own login (the debug log: `fetchUtilization: GET /api/oauth/usage`, 200). no token of the desktop app's is touched
- each window answers `utilization`, a whole number, and `utilization_precise`, one decimal (cc's own schema: «the same percentage to one decimal, for display … a blocked account can read just under 100 here»). in every sample `utilization` is `utilization_precise` **rounded up**: 92.3 → 93, 92.4 → 93, 92.6 → 93
- `/usage` prints `Math.floor(utilization)` (cc binary, `kKo`), so it prints `utilization` itself
- `get_usage` with `skip_behaviors: true` is cc's door «for callers that need only the plan rate limits, such as a usage meter»: `claude -p --safe-mode --no-session-persistence --input-format stream-json --output-format stream-json --verbose`, one control request on stdin, answers in 0.9 s, 0.5 cpu-s, no model call, no transcript left behind

## 3 · samples

### 2 Dec: dima's page shots beside `/usage` and the shelf

each row: the page (his shot), the sampler row nearest it: the shelf figure with its reading's age, then `/usage` (`~/.local/state/x/lanes/mods-frm-720/week-samples.tsv`, shots in `shots/` beside it)

- 14:45:54 page 50 · 14:44:48 shelf 50 (read 26 s before) · `/usage` 50
- 15:15:17 page 53 · 15:15:26 shelf 52 (read 107 s before) · `/usage` 53
- 15:45:45 page 54 · 15:46:02 shelf 54 (read 100 s before) · `/usage` 54
- 16:31:35 page 59 · 16:31:53 shelf 58 (read 10 s before) · `/usage` 59
- 17:02:23 page 61 · 17:02:26 shelf 60 (read 8 s before) · `/usage` 61

the page equals `/usage` in all five; the shelf trailed both by a whole point in three, twice with a reading under 11 s old, so staleness is not the gap. over the whole day's 57 rows the shelf trailed `/usage` by a point in 27 and equalled it in 30; it never led.

📌 the staleness pair (spend in a desktop chat with no cc prompt, then the page beside the shelf) was not taken: it needs dima's shots, and he takes none on request. what stands instead: the gap shows with shelf readings 8 and 10 s old, so it is the source, not the age; and the reader below asks the endpoint itself, so a desktop chat reaches the shelf within its 3 min cadence (inference, not seen on a desktop-only spend)

### 4 Dec: the endpoint's raw decimal beside the shelf

each row: the endpoint's `utilization` and `utilization_precise`, the shelf figure with its reading's age, `/usage` (`week-samples-2.tsv`, same dir); rows from 16:42 on read a shelf the new reader already writes

- 16:36:43 endpoint 93 (92.4) · shelf 92, the header's, read 92 s before · `/usage` 93
- 16:39:47 endpoint 93 (92.6) · shelf 93, the header's, read 26 s before · `/usage` 93
- 16:42:51 endpoint 93 (92.7) · shelf 93, the reader's, read 27 s before · `/usage` 93
- 16:45:55 endpoint 93 (92.8) · shelf 93, the reader's, read 30 s before · `/usage` 93
- 16:48:59 endpoint 93 (92.8) · shelf 93, the reader's, read 34 s before · `/usage` 93

the first two rows split the rules: at 92.4 the header said 92 and the endpoint 93; at 92.6 both said 93. so the header rounds to nearest and the endpoint rounds up; a fraction of .5 or more is the only case where they agree. `/usage` equals the endpoint's `utilization` in every row

## 4 · the answer

- the page draws the usage endpoint's `utilization`: the precise figure rounded up
- the response header, and so the shelf and sline before this fix, carries the precise figure rounded to nearest: a point low whenever the fraction is under .5
- no rounding rule of ours can fix it: the header has no decimal to round. a session reads the page's number with its own cc login through `get_usage`
- the fix (slice B): x-mod-stash asks the endpoint from one session of the fleet every 3 min, and 20 s after a response moved the week, and writes its whole number into the same shelf file; a response's figure a point under it leaves it standing. so the freshness bound is 3 min plus a poll tick for spend outside cc
- sline takes the shelf's reading of its week and rounds up (`weekPercent`, the one rule); herdr's meter rounds to nearest, which matches the page only on a whole figure: every endpoint reading is whole, so herdr reads right; a header reading with a fraction stays the herdr lane's rider (`band-view.js:346` → `Math.ceil`)

branch draw
