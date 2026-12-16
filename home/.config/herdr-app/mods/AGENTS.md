# AGENTS.md: our herdr mods

our own mods for herdr, the fleet's cockpit. this dir mirrors `~/.config/herdr-app/mods/`; herdr's other mods there are not ours.

read first, in order:
- `~/frame/herdr/PRODUCT.md` whole: what herdr is for dima, his values, the facts every thread must know
- `~/frame/AGENTS.md` § the boundary: what is built here, what is a cc mod's, what is an `x` verb
- `~/.config/herdr-app/AGENTS.md`: herdr's own guide, whole once; its `.d.ts` files are the api's truth
- the skills `x:herdr-customize` and `x:herdr`, then `x:guide-code` and `x:guide-ui-ux` before the first edit
- herdr mods are the frontend, the cc mods (`~/frame/home/.claude/plugin-x/mods/`) the backend, the shelf files between them the contract: a chunk that draws or presses what a cc mod writes reads that mod's `FTR.md` and its source first, and its herdr FTR line names the cc mod line it draws (dima, 2026-12-16)

## what he wants in every chunk

dima's values are standing rules here (PRODUCT.md § the values quotes them). a chunk that breaks one is not done:

- pretty and sharp, never clunky: a shot of every visible change goes to him, its path in the reply
- ux first: every state, input and edge he meets; hotkeys welcome
- Tab and hotkeys are core: a change near them proves the Tab loop and every hotkey live; no regression lands (FRM-673)
- a choice gets its settings row, the essential knobs only; a preference never hides in code. chat settings (`x-herdr-chat-settings`, the header's gear) hold only how the chat reads; every other row goes to settings (`x-herdr-settings`, the band's 🎛️ or ⌘⇧,) (dima, 16:58)
- slipstream first wherever he talks to a thread, with visible feedback that it worked
- cheap to change stays cheap: one mod per block, placed by the layout json alone, plain JS, colours from `theme()`
- a new concern is its own module from line 1; a file near 1,000 splits before it grows; 1,200 reds `code-size.test.ts`; see deck, status `MODULES.md`
- his word wins over every guard: none locks him out of any action, a merge and a delete just work; his tick and his override switch work from a guard's first commit
- hot reload is smooth or not done: at once, no flicker, no shifted tabs, no lost text
- he lives in the Chat view: a thing he must see or click is drawn there, never only in Terminal view
- a ux fix he wants herdr-wide lands its rule in `herdr/PRODUCT.md` § the values the same turn; later builds follow it
- state: `x:guide-code` § state

## for a sixth sense

- grade the look by taste, from the shot: a UI you would not want to use fails, with what is off in one line
- check each rule above beside the exit lines
- a rendered claim is proven only on a shot of his real window in his live theme, never a plain ground or a mock; a relayed shot goes by its file path, every mark on it named; the probe kit clicks only tabs it opened

<!-- 15 Dec: nine misses dima caught himself, all checked off his real window (a caret arrow lost in a relay, dark theme shot on a plain ground, the probe clicking his live tab); his o9 tick, 16 Dec. -->

## the loop after every change

- `pnpm herdr-mods:land <mod> --dry` (a staged check: a bare `herdr-app check` writes herdr's types in), `herdr-app status`, `herdr-app shot`, read it
- edit in frame; `pnpm herdr-mods:land --watch` lands each save whose staged check passes, live; a link never does
- a change he can see lands live under `--watch` while he watches (dima 2026-11-17: «the cost of doing the wrong thing is higher»); one that only fixes code lands once at its job's end; «landing now» in the ping
- a landing restarts the mod and stalls his chats: land yourself, then one look ask once live: what he sees, where, a shot; a land is never an ask (dima, 19 Nov 19:55); a chat land waits for afk or an empty quill, at most a minute (one already live is never asked), then an orbit ask for his quill through your coordinator, and you take the next step, never parked (dima, 2026-11-25)
- a herdr restart is his hand alone: it may lose his prompt
- a change he would otherwise click is driven by automated clicks in a probe window first (x:herdr's probe kit); his look or test card only for what a script cannot judge; real-pointer clicks need his hands off: AFK on is his yes (the probe kit prints it), else your orbit ask; his window status is read before and after a launch (dima, 2026-11-30: «before look cards or even test cards, ask the herdr codie to do automated testing this way as much as possible»)
- a layout experiment: `x:herdr` § recipes «move a part»; one to try is a copy at `layouts/<name>.json`, moved with `--layout <name>`, picked in the picker, left by picking the old; a save to his shown layout asks him
- commit through `x lane commit` in the background; a new mod's `landedByCopy` line (`script/lib/manifest.ts`) rides its first commit
- a speed change (scrolling, a redraw) is measured on Apple's Metal HUD over herdr: `defaults write dev.herdr.app MetalForceHudEnabled -bool YES` shows it (`NO` hides it), proven 2026-11-12; herdr's own `show_fps_monitor()` is refused in his window

## never

- read a cc mod's private store: draw from its file in `~/.claude/shelf/`
- key an unlocking button (sign, merge, delete): any shell reaches a key
- restart or kill a live thread for a proof: a throwaway one, killed after
- start a second Herdr window on his home as he works (his draft dies); the probe kit's opens on his side screen and shares herdr-core: its tabs are his, so a close goes via the kit's `do`/`key --expect` a tab it made
- close with a bare close: it kills dima's focused thread
- trim a cc mod's band, board or orbit for a herdr twin: they are his fallback

## hazards

- `init`'s own awaits can run under another mod's store: start async work from `cx.timer.after(0)`
- vim normal mode has no screen marker: empty Claude's prompt via `clearKeys` (chatter `queued.js`)
- a helper green in vitest can lack a herdr global (`TextEncoder`); `check` renders one frame: shoot a view that ran it
- a land never removes a file the build dropped: trash it from the live mod by hand
- a `_shared` file goes in mod.json `shared` with its imports, imported `./x.js`: `../_shared/` fails
- `keys.json` changes only through the door, `home/.claude/plugin-x/skills/herdr/scripts/keys-change.ts`: a plain save drops every mod's `cx.bind_keys`
