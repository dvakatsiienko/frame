# inventory — what dima's herdr runs today

read 10 Dec 2026 on herdr-app 0.1.21. sources: `herdr-app status`, `~/.config/herdr-app/installed.json` (what herdr ships and replaces on every start), each mod's `mod.json` (`cloned_from`), `layouts/itrout-light.json`. what each part does: [FTR.md](FTR.md)

## the layout

- `layouts/itrout-light.json` is the shown one; not in `installed.json`, so herdr never replaces it. themes: `itrout-light` by day, `egg-basket` in macOS's dark mode
- it places, top to bottom and left to right:
  - the tab bar — `x-herdr-tab-pills`
  - the sidebar — `x-herdr-antenna` over `x-herdr-glide`
  - the work area — the Chat view (`x-herdr-chat-header` over `x-herdr-chat`) or the Terminal view (herdr's panes, each under `x-herdr-chat-header`)
  - hidden at first — the side panel (herdr's `files` or `changes`) and the tray (`x-herdr-terminal-header`, placed twice)
  - the right column — `x-herdr-orbit` over `x-herdr-phases`
  - the bottom band — `x-herdr-status`, `x-herdr-fleet-stats`
- his other layouts: `aperture`, `itrout`, `itrout-deck`, `shepherdr`
- themes on disk: `atom-one-dark`, `egg-basket`, `egg-basket-light`, `itrout-light`, `salmon`, `win98`

## mods — ours (in frame, landed by `bun run herdr-mods:land`)

- `x-herdr-chat` — the Chat view, built new (FRM-638); it also draws the settings window and the picture viewer
- `x-herdr-chat-header` — a thread's top row, above the chat and on each Terminal pane
- `x-herdr-chat-settings` — how the chat reads, the popover the header's ⚙ opens
- `x-herdr-antenna` — the list of threads in the sidebar, a clone of herdr's `agents` 0.1.16
- `x-herdr-glide` — the lanes' cards under antenna (FRM-709)
- `x-herdr-orbit` — the threads' asks, the right column's top
- `x-herdr-phases` — a thread's next moves under orbit (FRM-709)
- `x-herdr-tab-pills` — the tab bar, a clone of `terminals-bar` 0.1.16
- `x-herdr-status` — the band's left end and the plan usage popup, a clone of `workspace-status` 0.1.10; it holds our keys' commands
- `x-herdr-fleet-stats` — the fleet's last 24 hours, the band's right end (FRM-705)
- `x-herdr-terminal-menu` — a terminal's right-click menu whose «Close pane» asks, a clone of `menu` 0.1.21; shown only by a layout that names it in `terminal_menu`
- `x-herdr-terminal-header` — the tray's head and its shells; its kept terminals carry the label `x-herdr-terminal`
- `x-herdr-playground` — every part herdr can draw, in a layout of its own, `playground` (FRM-685)

## mods — herdr's own (shipped, replaced on every start, never edited)

- mods: `agents`, `changes`, `confirm`, `files`, `help`, `machine-add`, `menu`, `new-menu`, `pane`, `peek`, `picker`, `prompt`, `sheet-pane`, `sheet-side`, `sheet-tabs`, `spaces`, `tabs`, `terminals-bar`, `terminals-pane`, `toast`, `win98`, `workspace-chrome`, `workspace-status`, `worktree`
- layouts: `main`, `terminals`, `win98`
- the ones he reaches from his layout: [ftr/herdr-own.md](ftr/herdr-own.md)

## mods — neither ours nor shipped with this version

- placed by none of his iTrout layouts; `shepherdr` and `aperture` place some, and our chat opens `chat-react` for «every emoji»: `accept-card`, `aperture`, `artifacts`, `chat`, `chat-call`, `chat-image`, `chat-models`, `chat-react`, `confirm-chat`, `coordinator`, `jump`, `keybinds`, `machine-add-chat`, `menu-tasks`, `new-menu-tasks`, `newspace`, `pane-chat`, `prompt-chat`, `shepherdr-settings`, `spaces-chat`, `tabs-tasks`, `task-artifacts`, `task-browser`, `task-pr`, `tasks`, `tasks-menu`, `toasts`, `workspace-chrome-shepherdr`, `workspace-status-chat`

## what an update overwrites

- a herdr update: only its shipped list above; our clones keep their base and take no upstream fix (each clone's `cloned_from` names the base to diff against)

## set aside

- `~/.config/herdr-app/data/backups/`: `layouts-before-itrout-20261118/` (egg-basket before it became iTrout), `layouts-before-deck-20261120/`
- zoo is gone from his system (dima, 2026-11-18: «clean all zoo's crap»): its mods sit in the macOS Trash and in git history
