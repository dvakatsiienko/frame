# AGENTS.md: places — what collects on this mac, and who cleans it

**belongs here:** the table of places our work fills, what reads it. **not here →** the daily job's plist: `schedule/jobs/`; a done lane's checkout: `x lane landed`.

- **a new thing on the shelf's root, frame's root or `docs/` gets its row in `table.ts` first**, in the commit that adds it. a new shelf file goes into one of its folders, never the root
- **only a row that says `age` or `lane` is ever cleaned**; any other place is kept, and so is what the cleaner can't read, a folder with a git repo or a patch, one that live work or git points at
- a program that cleans its own place (`owner`) stays its one cleaner
- a shelf row holds two homes: `at` today, `next` after the move; `MAP.md` there says which
- `bun places/check.ts --staged` judges a commit's own changes; bare, it reads the disk at clio's boot, caps as the daily clean last sized them
- `bun places/clean.ts` lists; `--apply` moves to the Trash, and stays off until dima has read the first list
- `bun places/move.ts` lists the shelf's move; `--apply` runs after a halt, in a plain terminal; `--undo` goes back
- a test's programs (`trash`, `x`, `ps`) are fakes first on its PATH, its disk a temp home by `PLACES_HOME` and `PLACES_FRAME`
