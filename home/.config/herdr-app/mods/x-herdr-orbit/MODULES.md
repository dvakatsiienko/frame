# x-herdr-orbit — which module owns what

read this before a change: find the one module that owns the state you touch, and change it there. a view module is a factory that owns its state; `orbit-view.js` takes the rest as getters and named setters in one `deps` object, each read at use; no module imports `main.js`, types included, and the shared typedefs live in `deck-types.js`.

## main.js — the view herdr loads

- `main.js` — the class herdr loads: reads and watches the shelf (`init`, `reload`, `read`), holds orbit's state (the rows, the steer boxes and their keys, the Tab stops, 🔥 and ⌘⇧K among them), publishes the threads, builds orbit's view with its deps and draws it in `render`; carries his drafts and the rounds over once from the deck's saved store (`_shared/legacy.js`) before its first read

- `presses.js` — his presses on the asks: a record per ask, its write in the ticks file, «tick all», the take-back, and a push's send that wakes the asker

## views — each owns its state

- `orbit-view.js` — orbit as drawn: an ask's card in its three parts, its id pill, its link line, the pinned cards, a section per thread; owns the hold on a tick or replay, the drawn widths, the id copied last and the sizes of the two looks
- `card-files.js` — an orbit card's pictures and file rows
- `copy-press.js` — the copy presses under an ask's words, one per code span and fenced block

## rules — pure steps, each with its test

- `orbit.js` — orbit's own: the keys it carries over, the cards' paint, the pin setting, the serial reads, ⌘⇧K's tick-all, the steer box's keys, 🔥, the rounds kept
- `ask-card.js` — an ask's title, its body as small markdown, the ➡️ line, the room beside the id pill
- `pictures.js` — the files an ask names
- `span-files.js` — what a code span of an ask may name on disk: a path, or a bare file name in the thread's repo

## shared — in `../_shared/`, landed beside the mod by `mod.json`'s `shared`

what orbit, x-herdr-phases and x-herdr-glide each read since the split into three mods (FRM-709):

- `session-state.js` — a session's asks and their origin, whether an ask has really left, its state file by pid, the running threads
- `thread-facts.js` — the facts each thread publishes and the one key antenna, tab-pills and the chat read them by (`THREADS_KEY`), the 🔥 ask key (`HOT_ASK`), its activity, its waiting-on line
- `legacy.js` — the one file that spells the deck's old name: its saved store and its pasted folder
- `ticks-file.js` — the ticks file's lines: an ask's and the plan's press, pending, saved, dropped, written one at a time
- `phase-rules.js` — the phases a state holds, one line as drawn
- `orbit-order.js` — the pinned cards, the sections in agents-list order, the Tab stops, the focused thread, the read's own order
- `press.js` — an ask's press, one record per ask, moved by named events; its button's label
- `pitcher.js`, `pitcher-button.js`, `pitcher-send.js` — the states, the hold and the send with its queue, which the quill and orbit share
- `typing-into.js` — the terminals the chat types a pick into, which a push waits for
- `thread.js` — where a thread's transcript lives
- `ticket-link.js` — an ask's link as drawn, a ticket's linear page
- `kept-store.js` — a value kept in herdr's localStorage across a reload, read and written without a throw
- `steer-kit.js`, `steer-files.js` — the steer boxes orbit and phases draw, with their drafts, focus and keys, and the files a box carries
- `look.js` — the font, the type scale, a meter bar, a one-line row, selectable prose
- `meter-fill.js` — the gloss every meter paints on its track
- `panel-header.js` — a panel's head: its emoji, name and what stands at its right end
- `shelf-paths.js` — where each shelf file lies
- `folder-change.js` — the one watch loop: a folder's change, read again
- `picture-copy.js` — a picture's copies: their names, sizes and cuts
- `shelf.js` — the json reader, the watch of a shelf file, the live sessions as rows
- `deck-commands.js`, `deck-types.js` — the key commands, the shared typedefs
- and the older ones (`tab-loop.js`, `thread-keys.js`, …): `mod.json`'s `shared` is the whole list
