# AGENTS.md: places — what collects on this mac, and who cleans it

**belongs here:** the table of every place our work fills, the check that reads it, the cleaner. **not here →** a scheduled job's plist: `schedule/jobs/`; a done lane's checkout: `x lane landed`.

- **a new thing on the shelf's root, frame's root or `docs/` gets its row in `table.ts` first**, in the commit that adds it: what it is, what reads it, how it gets cleaned, its cap. a new shelf file goes into one of the shelf's folders, never its root
- **only a row that says `age` or `lane` is ever cleaned**; every other place, an unknown one too, is kept, and so is anything the cleaner can't read
- one owner a place: a program that already cleans its own (`owner`) stays the only one
- a shelf row holds two homes: `at` today, `next` after the move; the map file on the shelf's root says which counts
- `bun places/check.ts --staged` runs at each commit and judges only what the commit changes; bare, it reads the disk (about 45 s, so in the background), clio's boot runs it
- `bun places/clean.ts` lists; `--apply` moves to the Trash, and stays off until dima has read the first list
- a test's programs (`trash`, `x`, `lsof`) are fakes first on its PATH, its disk a temp home by `PLACES_HOME` and `PLACES_FRAME`
