# x-herdr-deck — which module owns what

read this before a change: find the one module that owns the state you touch, and change it there. a view module is a factory that owns its state; `orbit-view.js` and `phases-view.js` take the rest as getters and named setters in one `deps` object, each read at use; no module imports `main.js`, types included, and the shared typedefs live in `deck-types.js`.

## main.js — the view herdr loads

- `main.js` — the class herdr loads: reads and watches the shelf (`init`, `reload`, `read`), holds what two views share (the rows, the steer boxes and their keys, the Tab stops, the presses and their writes, 🔥 and ⌘⇧K among them), publishes the threads, builds each view with its deps and composes them in `render`

## views — each owns its state

- `orbit-view.js` — orbit as drawn: an ask's card in its three parts, its id pill, its link line, the pinned cards, a section per thread; owns the drawn widths, the id copied last and the sizes of the two looks
- `phases-view.js` — the phases pinned at the deck's bottom, their header with «tick», the press that ticks a plan; owns the lines' widths and the presses being written
- `glide-view.js` — glide, a `view: 'glide'` copy of the deck: each running lane's card, its block sized to them
- `card-files.js` — an orbit card's pictures and file rows

## rules — pure steps, each with its test

- `orbit.js` — the deck's own: the cards' paint, the pin setting, the serial reads, ⌘⇧K's tick-all, the steer box's keys, 🔥, the rounds kept
- `ask-card.js` — an ask's title, its body as small markdown, the ➡️ line, the room beside the id pill
- `lanes.js`, `glide-size.js`, `glide-order.js` — the lanes shown, glide's block height, his order of the cards
- `deck-parts.js` — what the deck draws
- `pictures.js` — the files an ask names

## shared — in `../_shared/`, landed beside the mod by `mod.json`'s `shared`

what orbit, phases and glide each read, ahead of the split into three mods (FRM-709):

- `session-state.js` — a session's asks and their origin, its state file by pid, the running threads
- `thread-facts.js` — the facts each thread publishes (`THREADS_KEY`), its activity, its waiting-on line
- `ticks-file.js` — the ticks file's lines: an ask's and the plan's press, pending, saved, dropped
- `phase-rules.js` — the phases a state holds, one line as drawn
- `orbit-order.js` — the pinned cards, the sections in agents-list order, the Tab stops
- `press.js` — an ask's press, one record per ask, moved by named events; its button's label
- `ticket-link.js` — an ask's link as drawn, a ticket's linear page
- `kept-store.js` — a value kept in herdr's localStorage across a reload, read and written without a throw
- `steer-kit.js`, `steer-files.js` — the steer box every card draws and the files it carries
- `look.js` — the font, the type scale, a meter bar, a one-line row, selectable prose
- `shelf.js` — the shelf's paths, the json reader, the watch of a shelf file, the live sessions as rows
- `deck-commands.js`, `deck-types.js` — the key commands, the shared typedefs
- and the older ones (`tab-loop.js`, `thread-keys.js`, …): `mod.json`'s `shared` is the whole list
