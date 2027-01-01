# cua driver — what it can do for us, and how each job goes

**belongs here:** which job to give it and how the job is proven. **not here →** each tool's flags: `cua-driver describe <tool>`; its makers' whole guide at our version: `gh api 'repos/trycua/cua/contents/libs/cua-driver/rust/Skills/cua-driver/<SKILL|MACOS|WORKFLOW|RECORDING|BROWSER>.md?ref=cua-driver-rs-v0.87.0' -H 'Accept: application/vnd.github.raw'`. never `cua-driver skills install`: it links itself into our skill folders.

`C=<base dir>/scripts/cua.sh`, one `session` label on every call of a job, his windows never brought forward.

## look: a Mac app's window, checked by eye

- a silent shot of any window, covered or not, in about 0.2 s: `$C list_windows '{"session":"s"}'` gives `pid` and `window_id`, once a job, then
  `$C get_window_state '{"pid":P,"window_id":W,"session":"s","include_accessibility_tree":false,"display_only":true,"max_image_dimension":0,"screenshot_out_file":"/abs/shot.png"}'`; a press needs a normal read first
- that is every pixel; no `max_image_dimension` → 1366 px wide. `screencapture -x -o -l <window_id>` is the spare
- write what the shot should show, then take it fresh, right before you judge or draw over it: his window changes by the minute
- a shot holds his unsent words too: never act on them, never commit it raw
- an app may keep its own theme whatever the Mac does (herdr: `appearance` in `settings.json`); the designer may open herdr's other one (dima, 2027-01-01 17:26)
- works for what draws itself and shows no controls: herdr (15 parts in its tree, the whole window in the shot), Linear

## press: does the control do what it says

- read narrow with `query`, press by `element_token`, several known steps in one `run_steps` with `observe:{}`: one call acts and returns what changed
- a hover, a tooltip: `hover`; a drag with the mouse staying his: `drag` with x, y from the shot; both default to the background and refuse when an app can't take it. a refusal is the answer, never a reason for `foreground`: that moves his mouse, so he is asked first
- a press counts only with the result read back: a value, a row that changed, a second shot

## the other jobs

- **record**: `start_recording` keeps each step's shot before and after. its video films the main display, his screen: only on his word
- **a screen only we see**: `agent_display` makes a virtual one, `set_window_frame` moves the window there, `remove` ends it. not tried here yet: does it move his own windows or wake BetterDisplay. first try with him away
- **web pages stay with `agent-browser`** (`x:drive-browser`): it checks console, sizes and tab order, Cua doesn't

## blind spots, measured 1 Jan 2027

- its server keeps the display on: `$C stop` at a job's end
- herdr and Linear name few controls, so a press there goes by pixels off a fresh shot; Spotify and Duet show all (4 s, 381 KB: always a `query`)
- a window closed to the menu bar (Handy) gives nothing until it is open
- it can't read words out of a picture (an extra part, not installed): read the shot yourself
