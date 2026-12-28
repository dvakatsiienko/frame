# x-herdr-fleet-stats — which module owns what

- `main.js` — the block herdr loads: reads `stats.json` once, watches the events and sessions folders, polls each minute, draws the band
- `stats.json` — the one place a number, its label, unit, group or the window changes
- `fleet-stats.js` — pure: a row's value off `x fleet stats --json`, its words, the groups side by side, a run's answer read
- `runner.js` — when `x` runs again: at most once in 30 s, never while hidden, a failure logged once
- `alive-watch.js` — whether any thread is alive, for every mod of ours: the one look that goes on at rest; `_shared/thread-alive.js` answers from it
- `idle-clock.js` — AFK by itself: his last touch off our key listener's file, and the press it asks for
- `mac-hold.js` — AFK keeps the Mac open: when a hold is due, and the short one each tick starts
- `dark-screens.js` — AFK darkens the screens: each one's light written down, then to nothing, and back; the way back when herdr is gone
- `usage-popup.js` — the ⛽ pill's press: opens x-herdr-status's usage popup, closes it on the next press
