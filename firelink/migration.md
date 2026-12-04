# firelink migration: the «stuff» project moves into Claude Code

dima's plan, 4 Dec 2026, a plan only: nothing is built before a short shaping round (root invariant 3).

## the want

- his files stay in Claude Docs: one doc per game, the inbox, the scores; he reads and edits them there
- everything under the hood lives in Claude Code: the per-game mini databases, `corrections.md`, the journal, his taste and the queue, the verdicts, research and plans
- the claude.ai project «stuff» retires once the new setup is proven, never before

## how he plays (the target shape)

1. he starts a Claude Code session in firelink, in herdr or a plain terminal
2. he talks to it from the Claude desktop app
3. it prints the plain https link to the game's doc; the doc opens beside the chat as a split (probed 4 Dec 20:25: a claude.ai artifact link printed in chat opens as a split there)
4. the session reads and writes the doc through the Claude Docs connector (proven 4 Dec: read, comment, resolve and edit on dima-against-the-storm), and the data under the hood through its own files

## the source

`~/projects/cw/stuff/stuff-export-2026-12-04/`, its `README.md` is the map and holds the rebuild steps:

- `project/` — the project instructions and the 48-thread list
- `memory/` — 27 memory notes, `MEMORY.md` the index
- `project-files/` — 264 files: `games/` (the live per-game databases, `_finished/`, `_research/`), `plans/`, `tools/`, and `uploads/` (124 MB of his uploaded pictures)
- `docs/` — his 6 docs as markdown plus a manifest; they stay live in Claude Docs
- `skills-snapshot/` — the eight game skills as they ran, for a diff only; the masters live in `~/frame`

## open, for the shaping round

- where the games data lives: about 3 MB of text fits a repo
- `uploads/` (124 MB of his pictures) is not kept (dima, 4 Dec 22:31): `helper-lite` cards read them in batches for any useful data, that data folds into the game's files, then the pictures go to the trash
- frame is a public repo: his games data, taste and journal likely belong in a private home, not `firelink/` itself
- the project instructions fold into a firelink `AGENTS.md`, rewritten for a local shell (no `/mnt/project-files`, no desktop commander, sessions in place of threads)
- the 27 memory notes: which stay as files, which die now that the skills hold the rules
- the skills' paths repointed from `/mnt/project-files` to the local folder
- the day the cloud project retires, and what proves the new setup first (one full play session of a game, start to fold)

## the cloud side's answers (4 Dec 22:46)

`~/projects/cw/stuff/answers-for-clio.md` holds them whole; what they settle:

- the format matches: the docs stay as they are, only the files behind them move
- every thread is folded except ✦ 11 (against the storm), still open; its viceroy win and the memory note `transition-export.md` came after the export, so a refresh export runs once ✦ 11 folds
- no scheduled tasks, no other connector; his global preferences already live in frame
- the memory notes split three ways: 15 are pointers to rules now in the skills (they die), 3 carry rules of their own (working-style, firelink-skill, game-skills), 8 are his working set of data (journal, verdicts, taste, queue, candidates)
- the paths to rewrite live in 6 skills, the project instructions and `games/README.md`; plans and archives keep the old paths as history
- the 119 pictures were not read by the cloud side: the `helper-lite` batch read stays the check

## the questions asked of the cloud side

dima asks the cloud thread that made the export to confirm the doc format here matches the one the project used, and to answer:

- the README says 262 project files, the folder holds 264: which two are extra?
- is every live game thread folded, so no result sits only in a chat?
- anything the project used that the export missed: account-level preferences or styles, a connector, a scheduled task?
