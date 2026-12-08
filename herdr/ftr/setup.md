# herdr — the setup — x-herdr

wish: PK-363 · legend and the other areas: [FTR.md](../FTR.md)

- 🧭 the setup is `x-herdr`, and «zoo» appears nowhere he looks
  - given the takeover of zoo's parts is done
  - then the layout is `layouts/itrout.json` (iTrout, FRM-633), and a grep for «zoo» in his layout, the mod names, the shared keys and every label he sees prints nothing
  - decision: the name is his pick, «it is plain but clean» (17:17); each mod keeps its own name (x-herdr-deck, x-herdr-chat, x-herdr-antenna)
  - decision: the right column is `x-herdr-deck` (his tick, 17:46), renamed on every layer: the herdr mod, its folder, data dir and press path, the layout, the manifest and the docs; the cc board pane is `x-cc-deck`. `fleet-board` stays only in dated history, the stash's `OLD_BOARD` that closes a pane opened under the old id, and a trigger word in `x:herdr-customize`
  - decision: the layout rename lands last, as its own ⚠️ ask, after a throwaway herdr home shows what a rename restarts (W416)
- ⬜ Tab walks one loop across our mods, each joining by itself
  - given the quill and orbit's steer boxes in his window
  - when dima presses Tab in the quill, then in each steer box
  - then focus walks quill → each steer box → quill, shift-Tab back, the mods in the layout's order, never one of herdr's own hidden stops
  - and a mod moved out of the layout, or renamed, drops out of the loop with no error
  - and a keys reload (`keys-change.ts`) leaves the keyboard in the stop that held it and a half-typed steer as it was; every hotkey a mod binds has its handler and is reloaded
  - decision: a mod joins by its own Tab member, no list of mods to edit (FRM-673:W2, W3: antenna threads join next)
- ⬜ the bottom band shows the fleet's last 24 hours (FRM-705, FRM-639:W56 W74)
  - given herdr's bottom band in his layout
  - then at its right end, beside the status bar and in its look: the ⛽ 5h pill first (the pace -N% red or +N% green, ⏳ to the reset; a click opens the usage popup, the next one closes it), a thin rule, then one pill a group with no word said twice (FRM-735): 🐦‍🔥 second winds «N auto · N by hand», the messages «🍕 slipstreamed 📣 pushed 🪐 orbit asks 🫟 reactions», 🅿️ parked «total · now» (the bar says neither word), 🫥 empty wakes; a hover on a pill names its area, then a line a number in words, empty wakes having none (dima, 8 Dec 16:53); a number the answer lacks is left out of its pill, never drawn as 0; a line wider than the block shrinks its pills with «…», never the ⛽ pill
  - when a turn ends or a thread parks, then the numbers redraw within 30 s, x asked at most once in 20 s (`gapSeconds`, his o20) and always folding fresh (`--hours`, never its 30 s cache); with no change they are read again each minute; while the band is hidden nothing runs
  - and an absent or failing `x` leaves the numbers as they were
  - decision: the rows, their words, units and groups and the window live in `x-herdr-fleet-stats/stats.json` alone, so a new number is one row there (FRM-639:W75 W78)
  - decision: the block sits at the band's right end in `itrout.json`, saved on his o19 (3 Dec 14:29)
  - not checked: a push redrawing the pair within 30 s since the fresh fold (the sixth sense saw 41 s before it, x's cache ~25 s of that), his look after the land
- ⬜ the status bar reads left to right in his order (dima's o19, 3 Dec)
  - given the bottom band
  - then its left end reads «This computer», the branch, Folder, VS Code, «⌘ Shift P commands», packed left; a PR link follows them, the plan usage stays at the right before the fleet stats
- ⬜ threads that wait by design stay out of parked (dima's o2, 3 Dec)
  - given his «leave out of parked» row in herdr's settings (⚙️ general, fleet stats), crow when empty
  - then a live thread whose name holds one of its words adds nothing to the band's 🅿️ parked and ⏳ parked now; every other number counts it
  - when he edits the row, then the next run of x reads it, no lane
  - not checked: his edit through the settings window, by his hand
