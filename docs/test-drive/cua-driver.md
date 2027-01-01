---
status: live
until: 2027-01-18
kill-read: 2026-12-31 not met, the tool took no focus, raised no question, lost nothing
dies-when: the verdict line below is written
fits: any member that reads or drives a mac app
---

# cua-driver — the driver of mac apps, beside agent-desktop

Ticket: FRM-667

**test card:** we believe Cua Driver replaces agent-desktop whole: faster, no focus taken, nothing asked of dima · we test it by every mac-app job of the week, Duet messages first · we measure per job: worked or not, ms, bytes read, focus moved, any macOS question · we're right if it does every job agent-desktop does, never takes his focus, never asks him, and at most 1 job in 20 needs the old tool
**kill rule:** it takes his focus or raises a macOS question once, or 2 messages are lost or doubled

- the version is pinned, 0.87.0 (`brew pin --cask cuadriver`); telemetry off; it is free, MIT
- the first tests, by 🔥 fl and clio: FRM-667's comments of 28 Dec

## stress list
- a Duet message — clio's replies to Duet — sent whole, ms
- System Settings — a permission page read — bytes, right or wrong
- a locked screen — a night job — works or not
- a whole day of one server — its memory and cpu at the evening
- a background cmd chord — select all, then type — worked or not
- a game's menu, a held key — known gap: no key hold (trycua/cua#9938)
- its own browser window — one page read — against agent-browser, ms and bytes

## rounds
- 2026-12-28 14:15 · clio, a message to Duet, two Duet windows open · 980 ms, read back whole, focus stayed · ✅; `duet-send.sh` addresses the app by name and agent-desktop refuses that with two windows open
- 2026-12-28 14:2x · clio, the same through the new `duet-send-cua.py` · sent, exit 0 · ✅
- 2026-12-28 · clio, Duet's window read whole · 20 KB against agent-desktop's 29 KB, 0.2 s each; the default stops at 250 elements and says `truncated`, `max_elements` 2000 reads all · 🟢 a third less to read
- 2026-12-28 14:15 · clio, the answer to that first message · Duet asked for his Allow, the second test message a minute later closed the card, the pong was lost; asked again, it came 14:27 · 🟢 the round trip works, my slip not the tool: no new message to Duet while a card waits
- 2026-12-29 12:23 · clio, Windscribe's settings while dima used it · a Qt window with no tree, clicks by pixel; he switched back to the main screen between two of my clicks and one landed on the firewall switch, his internet was off 12:25 to 12:28 · 🔴 my slip: a pixel click needs a fresh shot checked before each one, and his hands off that window
- 2026-12-31 · the kill rule read · not met: no macOS question, no message lost or doubled by the tool, his focus kept; the 29 Dec wrong click was a slip of clio's · the trial runs to its end
- 2026-12-31 17:26 · clio, a games job to Duet · the server was dead and its leftover socket stopped a new one; `cua.sh` clears it now, then sent whole, exit 0 · 🟡 one retry
- 2027-01-01 15:54 · clio, a job into Duet's design channel, Duet closed · opened it in the background, read the channel, sent whole, exit 0, Duet answered in the same minute; dima's window kept the focus by the window list, not by his word · 🟢
- 2027-01-01 15:56 · clio, four apps read, no screenshot · Herdr 0.03 s, 15 parts, 8 with a name: its own drawing stays unseen · Handy 0.07 s, its window closed, nothing to read · Linear 4.0 s, 13 parts: almost blind · Spotify 4.2 s, 790 parts, 381 KB: whole · 🟡 good for apps with real controls, blind in Herdr and Linear's first read
- 2027-01-01 · extended to 18 Jan on dima's o4; next, his «how to make them test-driven»: a job with a pass line before each run: a demo clip of our own app (`start_recording`), Speak's settings checked while he works, an app moved to a screen only I see (`agent_display`)

- 2027-01-01 16:10 · clio, a silent shot of Herdr's whole window as dima worked in it · 0.22 s, 1366 px wide, every word readable · ✅ the door for looking at native UI; the skill has its leaf now, `drive-desktop/references/cua.md`
- 2027-01-01 16:25 · clio, a job into the designer's own thread in Duet, its «Reply to task» field, dima at the window · sent whole, read back, his focus kept · ✅
- 2027-01-01 · wired on dima's word: every member (`crew-dna/SKILL.md`), clio's look stage (`craft-fleet-flow` stage 9), uxhunter (its card and its fence, one named window only). a «no» at the verdict takes all three back
- 2027-01-01 17:25 · 🎨 the designer, about twenty looks at herdr's window while he drew · none failed, no focus taken, no question; full size in 0.07 to 0.17 s, 1.3 KB answered instead of 668 KB · ✅ keep it for looking; no press, hover or recording tried. his recipe run again by clio, 3840 × 2100, and folded into `cua.md`. his helper script is not built: the look is one call now · the whole report: studio's `designs/herdr/takes/crow-nest/cua-report.md`

## verdict
