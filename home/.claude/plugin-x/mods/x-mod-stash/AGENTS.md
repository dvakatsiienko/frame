# x-mod-stash — the module map

dima's board, band and orbit in one cc mod; `FTR.md` lists what each feature does. To change one, find its file below and read it.

## the rules a move or a change keeps

- an owner reaches the view only through the `view: ViewDoors` its caller passes; the draws alone may import `view.ts`
- a module imports only modules below it; `hooks-cycles.test.ts` reds a cycle
- a shelf file is named in code by its owner alone; `stash-owners.test.ts` holds the map
- a `$.state` key is a literal or a const of the file calling `$.state`: one per file, the same string
- a `$`-using helper past an import is a `function` declaration: validate refuses an arrow
- a module-level `let` changes only inside its own module; another module calls its setter (`reshowLanes`, `patchBand`)
- a module variable is given back at a quit, in its module's `reset…`, which `session-reset.ts` calls: a `let` by its own init, an empty Map or Set by `.clear()`, a lock by `.reset()`, an object as `const state = loaded()` by `resetObject(state, loaded())`; any other top-level value is `as const` or Readonly (`~/frame/script/lib/stash-resets.test.ts`)
- a sibling module reruns with the entry on a hot reload, so its lets reset as register.tsx's did (`../engine.md`)

## each file's one concern, by layer, top down

a file per line, under its layer; an owner holds one store or shelf file and the only code that writes it. `../stash-map.test.ts` holds it

### the wiring
- `register.tsx` — each `on(...)` calls the modules in order; a hook body past a few calls is a function in its feature's module
- `session-reset.ts` — a quit gives every module variable its load value

### the draws — one draw over the view each
- `band.tsx` — the row above the prompt
- `board.tsx` — the fleet board pane, `/board`, its cards in order
- `board-glide.tsx` — the glide cards
- `board-kit.tsx` — the shared kit every card draws with
- `board-orbit.tsx` — the orbit card
- `board-phases.tsx` — the phases card
- `settings-pane.tsx` — the 🎛️ pane's rows and hover cards

### the view
- `view.ts` — `load` re-reads the store, `publish` writes `$.state` view when it changed

### the hook features
- `prompt-notes.ts` — what a prompt carries
- `session-end.ts` — what a conversation leaves behind
- `session-start.ts` — a start or a reload, the poll
- `step-notes.ts` — what a tool step carries back

### the features over the owners
- `band-presses.ts` — a press from another surface's band
- `lanes.ts` — 🛼 the glide op: who may write a card, the op on the locked file
- `lanes-follow.ts` — 🛼 a codie's step, a plan file or a dispatch moving a card
- `herdr-settings.ts` — a row changed in herdr's 🎛️ file, written through the owners' writers
- `fields.ts` — the steer boxes: drafts, saves, flushes, a thread switch's leave and return
- `orbit-presses.ts` — a 🛎️/↩️/steer press, its marks, a stranded line
- `orbit-tool.ts` — the orbit tool's schema and ops, the fleet's ask counter
- `crow-relay.ts` — crow's wake line from `relay.json`, sent from clio's thread
- `dialog-wake.ts` — a member or a wing on a cc dialog, due to the clio it wakes
- `parked-wake.ts` — a parked lane's wake: its members' silence, said once to the clio running it
- `quiet-commands.ts` — `/quiet on | off` and `/quiet-delivery-test`
- `quiet-ledger.ts` — the books poll: the ledger once a minute, its alarms
- `quiet-receive.ts` — a member's ping reaching clio, judged held, logged or passed; the answer slot
- `quiet-release.ts` — the held pings' share of the held store, released at the quiet wait or by a riding line's push
- `quiet-send.ts` — a SendMessage to clio: the answer it spends, the line its sender reads
- `reply-fix.ts` — a reply's 🔭 waits and tasks, the wrap_up stop, its fixes
- `rows.ts` — the board's session rows (`members`), each clio's waiting asks
- `seat.ts` — the main seat moved by `x thread rename --role`
- `slipstream.ts` — the one door dima's channels join a turn through
- `turn-notes.ts` — the orbit notes a prompt carries, told once until they change
- `wind-run.ts` — second wind's asks, op and compact

### the owners
- `board-state.ts` — the board's folds and mobile mode
- `boot.ts` — clio's `boot:` key
- `held.ts` — `held:<sid>`, every message held for a later turn
- `joins.ts` — dima's herdr rows joined into a turn; shelf locks
- `keep-warm.ts` — 💨 afk, ⏰ waker, 🔥 keep-hot, 🍃 auto wind's read, the pace poll
- `lanes-reads.ts` — 🛼 x's read of a plan's steps and a lane record, cached
- `lanes-store.ts` — 🛼 `lanes.json` and its lock, the lane steers, the held moves
- `orbit-store.ts` — `$.state` orbit and ticks, dima's herdr marks
- `override.ts` — the operator override file
- `quiet-books.ts` — `quiet-log/<day>.jsonl`, the ledger, the alarms, a silent member
- `reaction-record.ts` — `reactions/<sid>.jsonl`, the react tools
- `roster.ts` — the registry rows, `memberOf`, `isOpen`, `openBoard`
- `rounds.ts` — the round count and `lane-rounds.json`
- `session-identity.ts` — who this session is, its thread record
- `session-record.ts` — `herdr-state/<sid>.json` and `fleet.json`
- `settings-store.ts` — every 🎛️ switch and number, `partsShown`, `readSwitch`, herdr's rows; a leaf
- `speak.ts` — x-speak's play state
- `store-keys.ts` — the keys more than one layer writes, each saying why
- `tick-reads.ts` — one read a tick, a write forgets it
- `turn-log.ts` — the turn log's rows (`shelf/events`)
- `turn.ts` — the running turn, `startTurn`, `selfSubmit`, `isTurnBusy`
- `usage.ts` — the 5h usage mirror, the context fill, the word count
- `wind-store.ts` — `second-wind.json`, its paths and parse
- `wind.ts` — `wind:`, its one transition and writer

### the pure rules — no `$`
- `fields-rules.ts` — ✍️ a steer box's target, what a typed field draws, what an ask's box mounts with
- `his-messages.ts` — dima's messages a reaction may land on
- `lanes-rules.ts` — 🛼 the lane ops, a plan's steps on a card, a card's window
- `look.ts` — the board's one palette
- `orbit-ask-fields.ts` — an ask's title, body and text
- `orbit-ask-kind.ts` — an ask's kind, a look or a test
- `orbit-ask-origin.ts` — an ask's area, why and starter
- `orbit.ts` — orbit's rules over one session's orbit
- `pace.ts` — the 5h ladder's numbers and words
- `parse.ts` — a reply's text rules
- `quiet.ts` — quiet comms' words and the message kinds table
- `reactions.ts` — dima's reactions' weight and joined lines
- `tree.ts` — `cleanTree`, a tree the engine takes
- `util.ts` — small shared helpers, `serial()`

### the x door
- `ticket-chunk.ts` — a lane's next chunk as its linear ticket says, cached
- `x-cli.ts` — `xRead`, every `x … --json` read

## checking a change

- a hooks file stays under 1,200 lines or carries a `size:` line (`script/lib/code-size.test.ts`)
