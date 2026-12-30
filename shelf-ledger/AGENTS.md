# AGENTS.md: shelf-ledger — what collects on this mac, and who cleans it

**belongs here:** the table of places our work fills, what reads it. **not here →** the daily job's plist: `schedule/jobs/`; a done lane's checkout: `x lane landed`.

- **a new thing on the shelf's root, frame's root or `docs/` gets its row in `table.ts` first**, in the commit that adds it. a new shelf file goes into one of its folders, never the root
- **only a row that says `age`, `lane` or `scratch` is ever cleaned**; any other place is kept, and so is what the cleaner can't read, what live work or git points at, a folder with a git repo or a patch (a `scratch` one: only a dirty or unsaved repo); a lane's old data copies go unless held
- an `owner` alone cleans its place
- a shelf row holds two homes: `at` today, `next` after the move; `MAP.md` there says which
- `bun shelf-ledger/check.ts --staged` judges a commit's own changes; bare, at clio's boot, the disk, by the last clean’s sizes
- `bun shelf-ledger/clean.ts` lists; `--apply` trashes, and the daily job runs with it
- `bun shelf-ledger/move.ts` lists the shelf's move; `switch.ts`, typed in Rex, does all of it, `--undo` back
- a test's disk is a temp home by `SHELF_LEDGER_HOME` and `SHELF_LEDGER_FRAME`; `clean.ts` takes fakes from the PATH
- the move and switch start programs only by `program-at.ts`: off the real home a stand-in or a refusal
