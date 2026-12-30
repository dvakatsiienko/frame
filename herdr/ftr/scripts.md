# herdr — scripts

wish: PK-363 · legend and the other areas: [FTR.md](../FTR.md)

- ✅ `bun run herdr-mods:land <mod>` lands a mod from frame into herdr
  - makes: the mod's changed files in `~/.config/herdr-app/mods/<mod>`, a real folder
  - given a mod in `home/.config/herdr-app/mods/<mod>`
  - when the command runs
  - then herdr reloads that mod live, with no restart (proven on fleet-board, 16:20:39)
  - and it first runs `herdr-app check` on a staged copy: a failed check lands nothing and says why; `--dry` checks and copies nothing
  - decision: a real folder, not a link: herdr reloads a real folder on save and never a link
  - decision: the check never runs on the frame folder: it writes herdr's `gpui-kit.d.ts` and a `jsconfig.json` into the folder it checks (FRM-659)
- ✅ `bun run herdr-mods:land x-herdr-chat` waits for him a minute at most, then looks that the chat drew (FRM-784:W10, W11)
  - given he dictates (a microphone is open; macOS's screen recorder alone, as while he watches the Mac from his iPad, is none) or the Mac's load is over 15, then the copy waits, and after a minute the run exits 3 with an orbit ask's text and nothing landed; under 💨, his press or the Mac's clock, it waits for nothing
  - given his tick, then `--now` skips the wait; `--watch` never waits, since he watches
  - given the new chat drew no thread within 4.5 s of the copy while one is shown, then it is reloaded once, never twice, and a line says which
  - given any land that restarts his chat, `--watch` and `--now` too, then his unsent words (quill, notes, words on their way) are first copied from the chat's own store to `~/.local/state/x/herdr-land/chat-words/`; no copy, no land; after it the last line says how many no longer stand unsent in their own place, and nothing is written back (tilde, 30 Dec)
- ✅ `bun run herdr-mods:land --layout playground` lands frame's one layout
  - given no `playground.json` in herdr's layouts, then it is copied there; the same file there already writes nothing
  - and one there with other content, or any other layout's name, is refused and left as it is
- ✅ `bun run herdr-mods:land --watch` lands every save in frame
  - given the watcher runs (it prints its pid; stop it by that pid)
  - when a mod file in frame is saved and `herdr-app check` passes on it
  - then its changed files land in one write once the check passes (~7 s: `herdr-app check` runs through the window), and herdr reloads it live
  - and a save the file watch misses still lands: a sweep by mtime each second catches it
  - and when the check fails, nothing lands and the watcher prints why (live: a half-built fleet-board save held, 16:30:09)
- ✅ `bun run herdr-mods:typecheck` type-checks every herdr mod that turns strict null checks on
  - given a mod whose `jsconfig.json` sets `strictNullChecks` to true (today: `x-herdr-chat`, `x-herdr-chat-settings`, `x-herdr-orbit`)
  - when the command runs, alone or inside `bun run typecheck` (the commit gate and ci run that)
  - then every `.js` file of the mod is checked against herdr's own type files, and one line says how many mods and files were clean; a type error exits 1 and names its file (proven: a planted error refused a commit's dry run, 2026-11-16)
  - and where herdr is not installed (ci), each file that imports herdr, or imports such a file at any depth, is left out and named in the line, and the rest are checked; a run that checked no file is red (FRM-659: ci went green again, 2026-11-19)
  - and a mod folder holding its own `gpui-kit.d.ts` or `herdr.d.ts` turns it red, naming the file; the land refuses that mod too

