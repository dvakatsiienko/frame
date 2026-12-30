# x-herdr-glide — which module owns what

read this before a change: find the one module that owns the state you touch, and change it there.

- `main.js` — the class herdr loads: builds glide with its block's name, and carries his order over once from the deck's saved store (`_shared/legacy.js`)
- `glide-view.js` — each running lane's card, its block sized to them, the drag that sets his order
- `glide-order.js` — his order of the cards, kept in herdr's storage
- `glide-size.js` — glide's block height under antenna
- `app-links.js` — the apps the lanes' members serve, from x's thread store, each asked for its port every 10 s
- `lanes.js` — the lanes shown, read from `~/.claude/shelf/fleet/lanes.json`

shared, in `../_shared/`, landed beside the mod by `mod.json`'s `shared`: the shelf readers, the look, `cut-line.js` (a cut line's full words on hover), the drag, the ticket link, and `legacy.js`, the one file that spells the deck's old name
