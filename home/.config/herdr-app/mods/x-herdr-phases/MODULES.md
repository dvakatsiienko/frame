# x-herdr-phases — which module owns what

read this before a change: find the one module that owns the state you touch, and change it there.

- `main.js` — the class herdr loads: reads the threads and their plans on its own timer and folder watch, keeps each plan's steer box and its Tab stop, sizes its block, and carries his plan drafts over once from the deck's saved store (`_shared/legacy.js`)
- `phases-view.js` — the phases as drawn: a group per thread, the header with «tick» and the steer box
- `plan-press.js` — his press on a plan: its one record, its line in the thread's ticks file, and the words it carried, kept until the thread reads them
- `phases-shown.js` — which plans show: the thread he reads, focused or in the chat on screen, or every plan in his order
- `phases-size.js` — the block's height under orbit

shared, in `../_shared/`, landed beside the mod by `mod.json`'s `shared`: the shelf readers, the ticks file and its one-at-a-time writes, the steer kit, the Tab loop, the look, and `legacy.js`, the one file that spells the deck's old name
