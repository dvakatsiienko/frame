# x-herdr-fleet-stats — which module owns what

- `main.js` — the block herdr loads: reads `stats.json` once, watches the events and sessions folders, polls each minute, draws the band
- `stats.json` — the one place a number, its label, unit, group or the window changes
- `fleet-stats.js` — pure: a row's value off `x fleet stats --json`, its words, the groups side by side, a run's answer read
- `runner.js` — when `x` runs again: at most once in 30 s, never while hidden, a failure logged once
- `usage-popup.js` — the ⛽ pill's press: opens x-herdr-status's usage popup, closes it on the next press
