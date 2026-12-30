# x-herdr-status — which module owns what

read this before a change: find the one module that owns the state you touch, and change it there. a view module is a factory, `create<View>(deps)`, that owns its state and takes the rest as getters and named setters in one `deps` object, each read at use; no module imports `main.js`, types included, and the shared typedefs live in `status-types.js`.

## main.js — the view herdr loads

- `main.js` — the class herdr loads, the bar itself or one of its popups by its props: reads the bar's folder and its PR (`readGit`, `lookup`), syncs a repo (`sync`), holds what the bar and a popup both use (the PRs, the last usage read) and, for the repo page, the folders being synced and the name box made in `init`, opens a folder, and draws the bar in `render`

## views — each owns its state

- `usage.js` — plan usage: the shelf's usage file x-mod-stash writes, each limit's words, the popup; owns the last drawn numbers, so a redraw waits for a change
- `crow-line.js` — crow's newest tip as one line in the bar's free stretch: its room, its one fade, the watch of her file and the minute timer
- `crow-card.js` — the card over the line, today's tips whole; holds no state, the line hands it the tips

## rules and reads, no view

- `crow-tip.js` — which tip stands and whether it is new or settled; keeps the settled one's id over a reload
- `git.js` — a repo's status, its sync, its branches, its forge and the PR of a branch; keeps each folder's origin, read once
- `commands.js` — the x-herdr keys that land here
- `azure-prs.ps1` — Azure's PRs
