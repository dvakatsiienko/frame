# x-herdr-chat — which module owns what

read this before a change: find the one module that owns the state you touch, and change it there. a view module is a factory, `create<View>(deps)`, that owns its state and takes the rest as getters in one `deps` object; no module imports `main.js`, and the shared typedefs live in `chat-types.js`.

## main.js — the view herdr loads

- `main.js` — the class herdr loads: builds each module below with its deps, starts them in `init`, composes them in `render`, and keeps only what no single view owns: his look, the note under the quill, the settings rows, `clearShown()` on a thread switch
- `heard-asks.js` — what other mods ask of the chat, each heard once (⌘K, ⌘F, ⌘⇧E, Esc, F6, a picture, a dropped file), and where the keyboard goes as a thread opens
- `chat-frame.js` — the frame's plain parts: its head as a popup, the lines that say why nothing shows, the note over the quill, the layer that takes a drop

## views — each owns its state and binds its own keys in `start`

- `thread-feed.js` — which thread shows (the focused tab's Claude), its transcript read and watched, its state file, both telling the notes, earlier pages, his place brought back after a reload
- `message-list.js` — the list on screen, his reading place in it (scroll, sizes, width, the column), the text views near the view
- `message-list-measurer.js` — the rows drawn out of sight at the list's width, so each one's real height reaches the height book
- `message-list-menu.js` — the right-click menu over a message, drawn
- `message-body.js` — a nested view for each message and row of pictures near the screen, the one place herdr takes a selection, link or press handler in a list (until herdr-app#942)
- `kept-place.js` — where he was in a box, written as it changes, so a reload of the mod gives it back: the quill's cursors, the open note box
- `quill-mini.js` — the box he writes a note in, over the list: which note is open, where it sits, its keys
- `quill-mini-grade.js` — that box's grade row: 👍🏼 👎🏼 and «whole message», and the box's own Tab order
- `mini-motion.js` — how that box comes and goes: its fade and slide, the shut box drawn as it goes
- `note-links.js` — a note's words drawn as a link that opens it, and every offset moved between the markdown as written and as drawn
- `message-row.js` — each row as drawn (his bubble, a reply and its fold; the parts below for the rest), the rows shown of the model's, which replies and tool calls he opened
- `message-row-texts.js` — a message's text views and code blocks, with his notes' words as links and find's matches painted
- `relay-names.js` — the name of a thread a message went to by its address, read once from its session file and kept with the message
- `message-row-relay.js`, `message-row-note.js`, `message-row-tool.js` — a message between threads, a note's card, tool calls, each drawn from what it is handed
- `message-row-files.js` — a message's pictures and files as rows draw them, a file row, and the dim line under a bubble
- `drawn-stamp.js` — `drawn.json`, written once a start when a thread is first drawn, so the land knows the new chat stands
- `opening-view.js` — the opening screen while no thread shows (T10): the salmon run, the start card in the quill's place, «+ new thread» and «start 🦉 clio», its Enter
- `quill-view.js` — the quill: the text box, each thread's draft, the files over it, the + picker, the / menu
- `send-path.js` — a send: a note's own, the magic send's marks, what the bell's tap and hold do, a send that did not go coming back
- `kept-sends.js` — the messages on their way, kept until each is answered, so a reload loses none
- `handed-back-view.js` — the words an ended thread never read: when they are looked for, and the card of a thread whose tab is gone; `handed-back.js` takes them out of the stash's file into a quill, `way-back.js` says which quill, `row-ends.js` keeps the ids he has back so none comes twice, and the marked words a turn only took the row of
- `waiting-words.js` — his words that left the quill for the chat, each a row in the join file and a record in the store until a turn has it or the quill has it back
- `rested.js` — an edit under a mark or a waiting note, written once his keys rest or as he leaves
- `send-landed.js` — whether a send herdr stopped at 30 s reached the thread, read off its transcript
- `band-view.js` — the band over the quill and the bar under it: meters, 🍃 auto wind, the deck button, Stop
- `pickers.js` — the model, effort and permission pickers under the quill
- `model-catalog.js` — the models it lists, read from Claude Code's own catalog
- `picture-viewer.js` — the full-window picture viewer
- `find-bar.js` — the ⌘F bar
- `blocked-panel.js` — a blocked thread's ask, one button per answer; `blocked-state.js` holds what was read and his one press
- `settings-window.js` — x-herdr-settings, which the band's 🎛️ and ⌘⇧, open; `settings-page.js` keeps its page through the reload a Keys save starts; `settings-tab.js` is its keyboard: Tab by row, Space and the arrows on a row; it is drawn by `settings-window-view.js` (the card, its pages, a row), `settings-window-control.js` (a row's control, a note's box), `settings-window-keys.js` (the Keys page) and `settings-window-look.js` (their sizes and ink)

## rules — pure steps, each with its test, no herdr

- reading: `reader.js` (new lines of a file), `pages.js` (older pages), `lost-reads.js` (a read herdr never answers: its wait, its log), `row-model.js` (lines in, rows out), `thread.js`, `shown.js`, `key-asks.js` (a press another mod heard, acted on once)
- the list: `place.js` (his reading place), `follow.js`, `heights.js`, `fold.js`, `tool-folds.js`, `files.js`, `disk.js` (is a path there, asked of the shell), `path-links.js` (the paths a reply names, links once found on disk), `details.js`, `blocks.js`, `drawn.js` (the markdown each row draws, which find reads too), `_shared/markdown-rules.js` (what opens a fence and a list item, for every reader), `row-id.js` (every row's id and its tail, made and read here alone), `open-rows.js` (the rows he opened, through a rename), `relay.js`
- the quill and sending: `quill.js`, `send.js`, `magic.js`, `joins.js`, `shelf-lock.js` (a file edited under the lock the stash takes too), `attach.js`, `attachments.js`, `shots.js`, `sent-pictures.js`, `paste.js`, `lists.js` (a paste reads plain, its lists keep their markers), `typed.js`, `slash.js`, `commands.js`, `skills.js`
- reactions: `reactions.js` (the agent's, read from the stash's record), `his-reactions.js` (his rows in the join file, a pick's add or remove, his own bubble's list), `react-picks.js` (the picker on a bubble's react icon, where his pick is kept)
- side notes: `side-notes.js` (cc's «You should know» notes from the stash's record, each placed under the reply it followed, by time), `side-row.js` (a note's bubble and its fold)
- notes: `join-rows.js` (one row in a thread's join file, the quill's mark's and a note's alike: added, reworded, taken back, one step at a time), `notes.js` (every note and its record), `note-states.js` (a note's states, what each event makes of it), `join-io.js` (the join files' doors in herdr), `note-marks.js` (where a note's words stand in its message as drawn now, and the hue of where it stands), `note-rows.js` (the row a message has for each), `note-text.js` (the one line a thread gets of a note: the quote cut short, the message's id, the note; a reply-grade's line), `grades.js` (a reply-grade's raw line in the grades file)
- the rest: `band.js`, `blocked.js` (claude code's permission frame, read off the screen into its parts and answers), `picker.js`, `effort.js`, `find.js`, `menu.js`, `selection.js` (the words he selected and when, read at a right press and at F6), `viewer.js`, `hotkeys.js`, `settings-model.js`, `settings-store.js`, `settings-io.js`, `icons.js`, `contrast.js` (a background he can read on, whatever the theme), `theme-stamp.js` (the theme as one string, for what redraws on it), `chat-types.js`
- the pitcher, shared with orbit (`../_shared/`): `pitcher.js` (a message's five states with their emoji and words, `pitchOf` the one answer to which it is in, the press that tells a tap from a hold), `pitcher-button.js` (a button that can be held, its fill), `pitcher-send.js` (a message sent as the thread's next prompt, each terminal's one at a time), over `queued.js` (Claude Code's queue and box) and `send-retry.js` (a send herdr stopped at 30 s: landed, typed in Claude's box, or lost and sent again)
- shared with the other mods: each file in `mod.json`'s `shared` (`shelf-paths.js`, every shared file's path; `folder-change.js`, the one watch loop; `jsonl.js`, files of one json a line; `file-edits.js`, edits of one file landing in his order; `picture-copy.js`, a picture's copies; `chat-look.js`, his look; `press-button.js`, the solid and outlined buttons, tab-pills' close dialog aside; `meter-fill.js`, a meter's gloss; …) lives in `../_shared/` and lands beside the mod; a test resolves the same import through `herdrShared` (`script/lib/test-files.ts`)
