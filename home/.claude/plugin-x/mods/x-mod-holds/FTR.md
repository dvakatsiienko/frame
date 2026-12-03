# x-mod-holds — features

- 🧭 asked, not built yet (a new ask, an experiment) · ⬜ built, not checked yet · 🐞 built, its check fails · ✅ passes in the app's verify recipe · 🔎 dima used it and it holds
- given/when/then lines are sixth sense's exit lines
- makes: lines name what a feature leaves behind — a file, a take, a clipboard item
- decision: lines record a choice and its reason

no two sessions write the same file git can commit: a session's first edit of a file holds it until the file is committed, the session ends or it sits idle 30 min; a file outside a repo, or one git ignores, reads clean and is never held (a commit is how a hold ends, and such a file has none). nothing draws the holds: the refusal names the holder (x-mod-stash's 🔒 chip left in FRM-354).

## edits

two sessions, A and B, in one checkout.

- ✅ holds run in a Code-tab session
  - given a Code-tab session
  - when holds checks a file's git state
  - then the check returns; if it cannot, the build stops before any other line
  - proven live by clio, 2026-10-04: a `--bg` session held `.holds-probe.txt`, a Code-tab Write of the same path was refused «held by session 75f531d4, which took it 2 min ago» — a deny means the git check through `$.process` returned, since fail-open would have let it through
- ✅ a first edit takes the hold
  - given A edited `x.ts`
  - when B edits `x.ts`
  - then B is refused, and the message names A and when A took the hold
  - decision: no override in v0 — the deny names who to ask; dima's tick is the one door since FRM-544 slice 2d (the pass, below)
  - decision: the holder is named by the first 8 characters of its session id; every session in one checkout shares the repo name
  - decision: the hold keeps the real path in its own case and git runs on it, so a symlinked leaf (`~/.claude/CLAUDE.md`) is held like its target
  - decision: the key is lowercased on every platform — APFS is case-insensitive and a mod cannot ask which os it runs on
  - proof: tests/holds.test.ts::a first edit takes the hold
- ✅ dima's tick passes a held file for the asking session (FRM-544 slice 2d)
  - makes: the pass in B's own `$.state`, and a `passed:<A>:<B>:<path>` line for the holder in this store, the one note that crosses sessions (FRM-703, the hunt's A5-4)
  - given A holds `x.ts` and B's refused edit raised an ask quoting `/repo/x.ts` in one backtick span (`~/…` and a linked folder resolve)
  - when dima ticks it, in orbit or on x-herdr-orbit, within 2 h
  - then B's edits of `x.ts` go through until B's next commit through Bash or its turn's end, and B takes no hold of its own
  - then A's next prompt carries one line naming B and the file; the hold stays A's for every other session
  - then the tick is spent: after the pass ends, B is refused again until a new tick; a tick quoting another file, or only prose, older than 2 h or stamped ahead of now opens nothing
  - decision: a pass, never a hand-over — the file stays A's, so A's commit still releases it and C still meets A's name
  - proof: tests/holds.test.ts::a tick quoting the held file lets the asking session write it; a pass keeps only the holder’s note in the shared store; a pass takes no hold: the file stays the holder’s for every other session; the holder hears of the pass once, at its next prompt; the pass ends with the asking session’s turn, and the spent tick opens no new one; the pass ends at the asking session’s commit through Bash; the hold refuses the asking session on …; a tick quoting the file through a linked folder passes it; a tick quoting the file from ~ passes it
- ✅ an edit refused beneath the holds, or one the tool errored on, leaves no hold (FRM-428, PK-264; FRM-472 07c)
  - given A's first edit of `x.ts` is refused by a hook beneath (x-mod-guard) or errors (cc's own refusal, an `old_string` not found)
  - when B edits `x.ts`
  - then the edit goes through; a hold A's earlier edit landed stays held
  - proof: tests/holds.test.ts::an edit refused beneath the holds leaves no hold; a refused edit keeps the hold an earlier edit landed; an edit that errored leaves no hold; an errored edit keeps the hold an earlier edit landed
- ✅ the holder keeps editing
  - given A holds `x.ts`
  - when A edits it again
  - then the edit goes through
- ✅ other files stay free
  - given A holds `x.ts`
  - when B edits `y.ts`
  - then the edit goes through
  - proof: tests/holds.test.ts::other files stay free
- ✅ a commit releases
  - given A committed `x.ts`
  - when B edits it
  - then the edit goes through and A's hold is gone
  - decision: clean releases only a hold whose edit landed — while A's permission prompt is open the file is clean and still A's
  - and a commit run through Bash releases at once, `git -C <dir>`, `git -c <k=v>` and `git --no-pager` ahead of `commit` included (H5)
  - proof: tests/holds.test.ts::a commit releases the holder's file; tests/holds.test.ts::a commit through Bash releases the clean holds before the turn ends; tests/holds.test.ts::a commit behind git's own options releases the clean holds too (H5)
- ✅ a commit through Bash releases at once
  - given A holds `x.ts` and commits it through Bash (`x lane commit …`, `git commit …`) mid-turn
  - then A's clean holds drop from A's holds file right after the command, so B's edit goes through; a command that commits nothing keeps them to the turn's end (FRM-337)
  - decision: before, a hold dropped only at A's turn end or on B's next try — a coordinator in one long turn kept its holds ~30 min past the commit and blocked FRM-336's codie
  - proof: tests/holds.test.ts::a commit through Bash releases the clean holds before the turn ends; tests/holds.test.ts::a commit behind git's own options releases the clean holds too (H5); tests/holds.test.ts::a Bash command that commits nothing keeps the holds until the turn ends
- ✅ the old main's holds follow the main seat (FRM-596)
  - given A was main and edited `x.ts`, and `x thread rename --role` then made B main, when B edits `x.ts`, then the edit goes through and B holds it; a third session is still refused, naming the holder; an edit of B's that errors or is refused beneath leaves A's hold as it was
  - given A took the hold or edited the file again after the switch, or holds it in a worktree, where a wing goes on editing, or B's record in `threads.json` is missing, torn, no coordinator's or with no time, then A's hold stands
  - given the seat moved A to B to C, then C's record names B alone, so A's holds stay closed to C until they age out
  - 📌 an Edit or Write alone follows the seat: `x lane commit` of A's file (x's own reader) is refused until B has edited it once
  - 📌 an x older than the two fields drops them at its refresh, which keeps A's holds
  - decision: x writes `seatTakenFrom` and `seatTakenAt` on the new main's record and holds reads them, never x writing this mod's files (the store boundary)
  - decision: A's hold stays in A's holds file, since a session writes only its own; once B's edit of the file lands, B's hold stands in for A's for every other session (FRM-571)
  - proof: tests/holds.test.ts::the new main takes the old main's hold / a third session is still refused the old main's file after the switch / a hold the old main took after the switch stays its own / a hold in a worktree stays the old main’s after the switch / a file the old main edited again after the switch stays its own / a new main's edit that … leaves the old main's hold to every other session / a seat moved twice opens only the last main’s holds / a new main whose record is … takes no hold over
- ✅ a new file stays held until committed
  - given A created a new file and left it uncommitted
  - when B edits it
  - then B is refused
  - proof: tests/holds.test.ts::a new file stays held until committed
- ✅ a dead holder releases
  - given A's process was killed
  - when B edits A's file
  - then the edit goes through
  - decision: the pid is the `$PPID` a mod's child sees (measured: the `claude` process), kept with its start time, so a reused pid reads as dead
  - proof: tests/holds.test.ts::a dead holder releases
- ✅ an idle holder releases
  - given A's last turn ended over 30 minutes ago
  - when B edits A's file
  - then the edit goes through
  - decision: 30 min — prior art ranged 5–120, and 5 min dropped long turns
  - proof: tests/holds.test.ts::a holder idle for 30 min releases; tests/holds.test.ts::a holder idle under 30 min keeps the hold
- ✅ a holder back from its idle release takes back only free files
  - given A's holds released at 30 idle minutes, and B took one of A's files since
  - when A's next prompt comes
  - then A keeps only the files no live session holds, so neither is refused its own edit; a hold carries A's pid even when taken before A's session start (a hot reload)
  - proof: tests/holds.test.ts::a holder back from its idle release keeps only the files no session took since
- ✅ one winner in a race
  - given A and B edit the same new file in the same second
  - then never both of them hold it
  - decision: no compare-and-set, so after its write a claim that sees any rival yields; a true tie refuses both and the next try settles it — earliest `at` let both win when one session's write landed late (sixth sense round 1)
  - proof: tests/holds.test.ts::one winner when two sessions take a new file in the same second; tests/holds.test.ts::one winner when a rival writes while the claim is in flight
- ✅ a broken store or holds file never blocks work
  - given the store file is unreadable
  - when B edits
  - then the edit goes through and B's hold is taken: holds live in the holds files (FRM-571)
  - given A's holds file is torn, then it holds nothing and B's edit goes through
  - proof: tests/holds.test.ts::a broken store never blocks an edit, and the hold is taken; a torn holds file holds nothing and never blocks an edit
- decision: a whole-tree `git stash` over a held file runs, as a Bash write to one does since FRM-581: x-mod-guard's refusal of it was deleted (FRM-703 H3, dima's o22)

## the holds file

- ⬜ each session's holds live in its own holds file (FRM-571)
  - makes: `~/.claude/shelf/holds/<session id>.json`, the session's holder (`pid`, `start`, `idleSince`) and its holds (`file`, `at`, `landed`, `top`): their one home, which x reads
  - given A's first edit of a tracked file
  - when the edit lands
  - then A's holds file names the file, its time, `landed: true` and A's holder; A's commit takes the hold out, a turn that ends idle stamps `idleSince`, and A's end, a `/clear` or a `/resume` removes the file
  - then a peer's released hold stays in the peer's file: a session writes only its own
  - then a file whose holder is dead or idle 30 min is removed at another session's start, with its keys in this store
  - given a temp file `.<sid>.json.<pid>.tmp` beside it whose writer pid is dead, then a session's start removes it; a live writer's stays (FRM-729)
  - given this mod's store is cleared, then every hold stands: the store keeps only passes, refusals and spent ticks
  - given a session that started on the old mod with holds in this store, then its next start (a reload) moves them to its holds file and out of the store
  - decision: one file a session, written whole (a temp file, then `mv -f`) and one change at a time inside a session, since subagents fire the hooks under its id
  - proof: tests/holds.test.ts::a landed edit names the file, its time and the holder in the holds file; a commit takes the hold out of the holds file; a turn that ends idle with a hold left stamps the holder idle; a session's end removes its holds file; a /clear removes the holds file; a /resume removes the holds file; a peer's released hold stays in the peer's file; a dead holder's file is gone after another session's start; a dead writer's temp is gone after a session's start, a live writer's stays; two edits of one session at once both keep their hold in the file; every write of a holds file goes to a temp name, then one move into place; a session's hold outlives a cleared store; a session's holds in the store move to its holds file at its start
