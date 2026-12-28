# hotkeys — how keys are built, chosen and shown, in any app

read before a key is added, moved, shown or removed, in a web app, a herdr or cc mod, a tui or a native app. dima works by keys all day: «Tab and hotkeys are my main door for navigation». a mac-wide key also reads `~/frame/hotkeys/AGENTS.md`.

contents: one table · what each key does everywhere · focus and typing · showing keys · choosing a key · mac-wide keys · the check

## one table

- **a key is one row**: the key, when it is live, what it does, its words. the handler, the `?` list, the hint on a button and the settings page all read that row, so a key changes in one place
- **one listener for the page** hands a press to that table; a part says how it stands and what it can do, it never listens by itself. a field and a dialog keep their own keys
- **an app's first hotkey builds the table**, and its `AGENTS.md` says «a new key is a row in <file>»; inside a host (herdr, a browser, a terminal) the table knows the host's keys too
- a letter is read by its place on the board, so a key works in the Ukrainian layout too
- **a key acts once a press**: a repeat of a held key never flips a state. a hold is its own row and shows its progress
- the change shows at once, however fast he presses

## what each key does everywhere

- `esc` closes the topmost open thing, one layer a press, and never stops a running agent; a viewer hears it only while holding the keyboard; while recording a key it ends that alone
- a thing opened by a key closes by the same key, his selection kept; a click outside closes a popup or a list
- `⏎` does the light action (tick, save), `⌘⏎` the strong one (send now, wake), `⌥⏎` the other verdict (replay); the same in every text box, built once
- `tab` and `⇧tab` walk the real controls, nothing invisible; what he reaches by another key is no stop. in a dialog `tab` moves, `⏎` or `space` presses
- arrows move the focus the way the list is drawn: ↑ ↓ in a column, ← → fold and unfold; `⌥` with arrows moves the thing itself; in a number field arrows step it, a modifier makes the step finer or bigger
- a tool is one bare letter, does one thing, and stays on until `v` or `esc`
- `⌘1` … `⌘9` go to a tab or a thread, so that order never shuffles; `⌘W` on something that runs asks first
- where a thing can be picked: `⌘A`, `⌘C`, `⌘V`, `⌘X`, `⌘D` and `⌘Z` work on it as in any editor, and in a field on its words

## focus and typing

- in a field a bare letter types and never acts; `/` goes to the main field when nothing is being typed
- the box he types in has the focus after a switch, by any way of switching: tied to the event («opened»), never to one key
- nothing takes the focus from where he types; after a key's action it stays where he acts next
- a key acts on what he sees or points at, never on another thread or panel
- a key works in every state that offers it: settings open, a menu open, a field focused
- the ring shows for `tab`, never for a mouse press

## showing keys

- `?` lists every live key of that view; one that works and isn't listed is a wisp, one listed that does nothing too
- the list: groups with a short title, keys in one straight column, the four arrows in one row, one or two words a row, air between rows
- a control with a key shows it, on it or in its hover: the name and the key, no how-to. herdr's hovers carry no key
- every key can be changed in the app's settings, and a bulk action or a setting he changes often has a key beside its button; whatever a key does, a button does too

## choosing a key

- pick good ones yourself from what other apps taught hands (Figma, Linear, vim), then offer them, one a line, each with «free» or what it overlaps
- a web app: bare letters plus `⌘K`; `⌘` with a letter is mostly the browser's
- the best keys go to the most used actions; a rare action gets none. his right hand is on the mouse, so the left side of the board wins
- `ctrl` belongs to terminals and coding tools, `ctrl ⌥` to window moves
- a rebind says what the old key did, and what now has none. a key set for a test is no choice yet

## mac-wide keys

- raycast is the one router; an app keeps its own global key only when it must (speak's reading keys), and never takes another app's
- related actions nest under one app's key
- a key over selected text, in any app, is worth the most

## the check

every row pressed on the real page, in both layouts, with a field focused and without; the `?` list against the table, both ways; no `keydown` listener outside the table's own file: `rg "addEventListener\(\s*'keydown'|onKeyDown"`, each hit a field, a dialog or a wisp
