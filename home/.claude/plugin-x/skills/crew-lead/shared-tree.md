# crew-lead — the shared working tree

## the shared working tree

**One agent per repo where possible; parallelism goes ACROSS repos.** When two share:

- **at boot, `ListAgents` for a peer clio in the same repo** — one found → one ownership message
  before the first edit (the files you will touch, pathspec commits). a hold on a peer is released
  by an explicit message, never an implied one (2026-09-26: a whole sweep ran beside `cclio-ef`,
  found through `git status` surprises; dima had to ask whether she was released).

- staging and pathspec commits follow `x:cmt` § 1. two codies
  live at once: the second brief names the first's files, or clio holds the first's merge until
  the second's pr is open (a merge mid-flight broke a rebase, 2026-09-11). **the split is stated at summon, both codies summoned in one turn, and the second brief carries «tree as of HH:MM, done: …»** — a brief written against a moved tree cost the second codie its first stretch (2026-09-24). a shared `<area>/LANES.md` (who owns what, last touch) replaces about half of the coordinator's relays; it is deleted in the same step that stops the codies.
- **a rename of a name a live session uses** (a label, a github app, a branch) is relayed to
  that session the same minute — codie cannot infer it from its own tool output; every review
  request failed for an hour after `x-coder-bot` → `x-coder-cc` (2026-09-11).
- **a cap is real only if something reads the counter before acting** — the actor never keeps
  the tally from memory; the brief names the api call and the moment (#76: codie tracked
  rounds by recall, i counted a workflow-wide list; both wrong, 2026-09-11).
- **known items go in ONE batched brief** — ten items dripped over a session re-shaped the same
  predicate four times; hold a pr ten minutes rather than drip.
- the merge monitor's «codie idle» guard reads the live session cwds against the worktree path,
  never a session name (a name-wired guard pruned under a live codie, 2026-09-11).
- `git status` before staging; anything modified that is not yours stays untouched.
- 🚨 **a worktree is pruned only when no live session sits in it** — `jq -r .cwd ~/.claude/sessions/*.json` lists every live cwd; a match means hands off, whatever `git status` says (two prunes under a live push, 2026-09-08; the merge monitor now waits for codie to be idle, this is the check for a hand-run `scout`).
- `index.lock` means a peer is committing — wait, retry, **never delete a lock**.
- 🚨 verify the hash after every commit: `x:cmt` § 5.
- 🚨 **bytes is ONE shared checkout: codie's `git switch` moves every session's tree** (measured 2026-09-07 — the prettify branch took the dev servers with it). the side lane makes every codie concurrent, so **a `codie/*` branch lives in its own worktree** under `<repo>/.claude/worktrees/`, the one location (dima, 2026-09-08), made and seeded as `x:crew-dna` § proof says; the main checkout stays on `main`.
- 🎯 **dima's «no worktree» means «on `main`, no branch, no pr»** (2026-09-18: codie read it as «branch in the shared checkout» and its `git switch` parked clio's tree for an hour). the brief says «default lane: commit on main, push your own head through `x lane push`» (dima, 2026-11-03); a branch appears only when he says «pr».
- 📌 **a quick-lane codie on main is summoned with `--settings '{"worktree":{"bgIsolation":"none"}}'`** (before the prompt, like `-n`) — without it the bg-isolation guard refuses `Edit`/`Write` in the shared checkout and the git-text guard rides along; the FRM-306 mods codie lost ~15 calls editing scratch copies. proven 2026-10-05: a haiku `--bg` probe with the flag wrote a file to frame main, cc 2.1.289. only the pr lanes (feature, app/redesign) get a worktree; with `"none"` main has no protection, so two codies on main still need disjoint files (wayfinder FRM-312). `bgIsolation` has no per-path exemption; a main-lane bg session that started without the flag edits a live mod through `x mods edit pull <paths>` → Edit/Write the printed copies → `x mods edit push` (lands only green, all files or none).
- a side-lane codie always gets a worktree; a quick-lane codie never does.
- dima or clio merges; a land order to codie names who merges each pr, after wishkeeper's read. 📌 before a frame pr-lane summon, push main first — codie's `x lane merge-main` merges origin, and a local main ahead of origin stalled the v1.1 codie 17 min (retro run 1, 2026-10-06).
