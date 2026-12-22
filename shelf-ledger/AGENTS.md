# AGENTS.md: shelf-ledger — what collects on this mac, and who cleans it

**belongs here:** the table of places our work fills, its check, the cleaner. **not here →** the daily job's plist: `schedule/jobs/`; a done lane's checkout: `x lane landed`.

- **a new thing on the shelf's root, frame's root or `docs/` gets its row in `table.ts` first**, in the commit that adds it. a new shelf file goes into one of its folders, never the root
- **only a row that says `age` or `lane` is ever cleaned**; any other place, unknown too, is kept, and so is anything the cleaner can't read, a folder with a git repo or a patch in it, and one that live work or a file in git points at
- a program that cleans its own place (`owner`) stays its one cleaner
- a shelf row holds two homes: `at` today, `next` after the move; the map file on the shelf's root says which counts
- `bun shelf-ledger/check.ts --staged` runs at each commit, on the commit's own files, and judges only its changes; bare, it reads the disk at clio's boot, caps as the daily clean last sized them
- `bun shelf-ledger/clean.ts` lists; `--apply` moves to the Trash, and stays off until dima has read the first list
- a test's programs (`trash`, `x`, `lsof`) are fakes first on its PATH, its disk a temp home by `SHELF_LEDGER_HOME` and `SHELF_LEDGER_FRAME`
