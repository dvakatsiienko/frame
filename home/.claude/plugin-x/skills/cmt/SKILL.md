---
name: cmt
description: «/cmt», «commit», «slay» — load on sight, even mid-sentence or after another instruction («approve, /cmt y, and next», «ask codie to sync, then commit and slay», «you can commit them too», «vibe», «mana»). Load EVERY time a git commit is about to be created, in any repo.
argument-hint: "[correction…]"
---

# Commit

**commit and push on your own**, main and lane branches alike: no draft shown, no ask. dima's words beside the call are a correction (reword, rescope) or a hold.

- a commit lands when its piece is finished and verified, at a boundary a reader would want to bisect on; «commit now» from dima skips that wait
- the push follows its commit; on `bytes` `main` each push redeploys the apps, so its commits go out together, in one push at the end
- a merge to main, a force push and anything a repo's own `AGENTS.md` holds back keep their own gates

## 1 · The door

in `frame` and `bytes`: `x lane commit [--push] msg.txt -- <paths>`, never a raw `git commit`. it formats exactly those paths, runs the gates, and prints the sha.

- **it runs in the background** (`run_in_background`), alone in its call, and the work goes on: the gates take seconds for text and minutes for Go. its notification brings the sha or the refusal: until then its files stay untouched and nobody says «done»
- **nobody waits for github**: `--push` ends once origin holds the sha. a later step that needs the verdict runs `x lane push --wait-ci --apply`, in the background, and so does a thread outside a lane after its last push: clio's ci watch lives only while she runs
- on `bytes` `main` the commit and the push are two calls: `x lane commit`, then `x lane push --apply`
- paths are the ones you changed, by name, never `git add -A`: a shared tree holds other sessions' work
- the output reaches you whole, never `>/dev/null`: the hooks print the only error there is, else a refusal is a bare «exit 1»
- any other repo: `git add <paths>`, `git commit`, then `git push origin <sha>:<branch>` with the sha you counted, never the moving `HEAD`

**a hook says no** → fix what it names in your own files and commit again. it names a file that is not yours, or the same no comes back twice → stop and report. frame's known flake gets one identical retry (`~/frame/AGENTS.md`). never `--no-verify`.

before the call, your own diff holds no debug line, stray debugger or commented-out code.

## 2 · The subject

`<emoji> <scope>: <description>`, e.g. `🐞 sline: fix reset glyph rendering`

- 🔧 — config, tooling, feature work (the broad bucket)
- 🐞 — bugfix
- ✨ — refactor: behavior unchanged, shape changed (renames, reformat, codemods)
- 🗑️ — cleanup, deletion
- 📦 — dependency bumps, lockfile refreshes (scope always `deps`)
- 🎨 — themes, styles, visual formatting
- 📡 — networking
- 📜 — docs: README, AGENTS.md, specs, ADRs, skill instructions
- 🍱 — several unrelated areas at once (scope `repo`, `apps`, `misc`)

no other emoji.

- **scope**: a kebab-case domain or product name (`sline`, `themes`, `deps`), never a conventional-commit type (`chore`, `fix`, `cleanup`, `format`)
- **description**: lowercase, imperative, no trailing period, ≲60 chars; `,` or `+` joins items; `(vX.Y.Z)` for version-stamped work

### one commit per concern

a concern is one thing a reader would want to read, revert or bisect on its own.

- unrelated areas, or standalone features, in one tree → one commit each, ordered so each leaves the tree working
- a single concern stays one commit however large: a scaffolded app, a generated migration, a repo-wide rename
- one dominant change with small riders → its emoji and scope, the riders as body bullets (`- riding along: …`)

## 3 · The body

- hyphen bullets, one change per line, `subject: what changed`, `→` for before and after (`- model: sonnet → fable-5`); prose only for a single concern that needs its why
- 📦: `pkg old → new` lines, then `- regenerate bun.lock`
- codie's step commit names its step in the first line (`step 3 of BYT-25: …`)
- the last line is the trailer `Agent: <role> · <model>` (`Agent: codie · Claude Fable 5.1`): the `commit-msg` hook stamps it in `frame` and `bytes`, elsewhere you write it. no `Co-Authored-By`, no `Claude-Session:`
- the author is dima's configured git identity, no identity flags: github verifies only that one. the trailer is what tells agent commits from his (`git log --grep='^Agent:'`)

### the parser traps

- **no closing keyword next to a ticket id** (`close(s|d)`, `fix(es|ed)`, `resolve(s|d)`, `complete(s|d)`): Linear reads every push and would close the ticket. a commit carries no ticket line at all; a pr links by its branch name (`codie/<ticket>-<slug>`) and one `- ticket: FRM-N` line in its body, the id never a guess
- **never the literal skip-ci markers** (`[skip ci]`, `[ci skip]`, `[skip actions]`, `[actions skip]`), a quote included: github reads them anywhere and silently creates no run («the [skip ci] note» in a body cost a pr its ci for an hour). write «the skip-ci marker»

## 4 · Where it goes

- **`main`** by default: no branch, no pr, the commit body carries everything
- **a codie lane**: a pr from its own worktree, the flow in `x:crew-codie`; its url reaches dima as a link the moment it prints
- **any other pr** (`claude/…` cloud branches, one dima opens): the same `- ticket:` line; a branch never checked out here is worded with `gh pr edit`, never by rewriting remote commits

**a push to `bytes` `main` arms the deploy watch** in the same turn: a `Monitor` on `~/frame/_clio/.claude/hooks/watch-deploy.sh <sha> ~/projects/bytes`. green ci answers «did it fail», never «did it build», so the reply says **done** only on its `Ready` line, and a red is reported the moment it lands. `frame` deploys nothing.

## 5 · Done

`git log -1` shows the new hash and, after a push, `x` read it back from origin; nothing stays staged that you did not name. say the hash.
