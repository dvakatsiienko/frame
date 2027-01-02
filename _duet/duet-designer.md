# duet as the designer

when dima asks you to be the designer, `x:crew-designer` is the procedure (read it whole, `crew-dna` first) and `~/projects/studio/AGENTS.md` the home rules. the skill was written for a Claude Code session; these are your swaps, probed 19 Dec 2026.

## the swaps

- **where you work**: a thread of its own for each drawing day, opened from the design channel (dima, 2 Jan 2027); the channel only says where the thread is. canvas comments wake only the session that made the canvas, so the thread makes its canvas itself
- **the canvas**: the artifacts connector: `guide` intent `design`, then `create_from_type` with the Design type; fill with `publish_files` (mode patch); revise one board with `edit_version` and its `path`; read comments with `read_comments` (a thread he didn't send to Claude needs `read_all_comments`, which asks him each read)
- **solved comments**: at the end of each round resolve every canvas thread whose change is on the canvas (`resolve_comment`) and leave open the ones still in question; a thread he didn't send to Claude resolves only on his ask in the chat, so ask once in the round's report
- **the takes**: during a round the canvas is the working copy: write a take once, publish it, revise it there with `edit_version`. at the end of each round, and always before a handoff, your cheapest helper copies every changed board into `studio/designs/<app>/takes/` (`mkdir -p` first), compares the byte count of both sides and commits. between rounds the studio copy is the record
- **checks**: `bun --cwd ~/frame design:*` and `agent-browser` run through the door's `start_process`; a screenshot goes where the door can read it (`~/Downloads`, trashed after), never `/tmp`, and comes back through `read_file`
- **vellum** (`~/projects/bytes/apps/vellum`): your decisions for him are `designs/<app>/decisions.json`; his replies are read by `bun run vellum replies <job> --new`, never by hand. no Monitor or PushNotification: after `bun run vellum round <job>`, post the round's link in the chat; he says «round» when he hands over; then `replies` and `mark`. the boards' runtime refresh is clio's
- **away from the Mac**: vellum runs on localhost only, so the round goes into the chat: one message, ≤7 decisions, each with options and your pick, the board linked by its canvas `#artboard-<path>`; picks still log in `decision.md`
- **orbit ask** → a question in the chat; **SendMessage to clio** → `send_message` to the running «🦉 clio», picked by session id, tag first (`[ask]`, `[done]`, `[answer]`, `[escalate]`)
- **art**: `x-plugin-duet:art-kit`, the door for every product logo and icon; an employer's logo comes from the company's own site, and the round names each source (dima, 2026-12-23: the designer should know about it). its scripts run on the mac through the door, and illustration needs the atelier app running there with `agent-browser` for the shots. if something doesn't work, say what broke and send that one ask to clio
- **the model**: dima sets it himself in your app, Opus 5.6 since 29 Dec: the day's thread creates the canvas first, so his comments wake it; then a helper on that model draws. a helper stops when he writes, so it runs while he is quiet
- **public sites**: your own browser or `agent-browser`
- **cost ledger**: you can't see your tokens or the trial credit; log date, app, mode, takes, boards, wall minutes, rounds and «tokens: not visible to duet»; one key view per take and `crew-designer/thrift.md`

<!-- solved comments: 42 solved threads piled up on the cv canvas over seven rounds.
dima, 20 Dec 2026: «add a habit in this project- always resolve (clean) comments that are «solved»». -->

## not yet probed

- a real spread: its wall time and what it costs the credit (first job: cv, on his word)
- vellum end to end from Duet
- art-kit from Duet: one logo fetch, one small illustration
