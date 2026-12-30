---
fed-by: incidents
when:
  - { kind: basename, value: lefthook.yaml }
  - { kind: basename, value: index-run.sh }
---

# ⛩️ gates catalog — every gate in the fleet, in plain words

Ticket: FRM-530. A ⛩️ gate is a check that refuses: it stops a commit, a push, a merge, a summon or a turn. A check that only warns is a nudge, not a gate. This page is the one list: a new gate gets its line here in the same commit that adds it, a renamed gate is renamed here first, and a gate removed everywhere leaves this page too.

## core

- a commit waits for its slowest gate, since they run side by side: a 0.27 s lint-memory red still waits for a 32 s test run
- the costly gates are the tests: a commit's stop at 10 s, a finished piece runs its suites once, a push runs none (FRM-780); before that they took about 1 h 33 min a day of wall time on this mac (11-07 → 11-09); every other gate takes a few seconds
- frame's gates read what the commit holds, never the live tree: one checkout per commit, a clone of it for each gate (`script/index-run.sh`, FRM-741)
- the commit's test step walks the imports itself to pick the tests the change reaches, about 0.1 s (`script/lib/test-files.ts`, FRM-763)
- a frame commit waits only for another commit in its own checkout; its go suite waits for the machine's one gate turn; a push starts no suite and waits for nobody (`script/gate-queue.sh`, FRM-741)
- times below: p50 seconds from `~/.local/state/x/gate-steps.log`, 11-06 → 11-09, where measured

## frame — when you commit, the files

- **format**: the staged code is tidy (`oxc-polish`), 2 s; **lint**: it breaks no code rule (`oxlint`), 1 s
- **typecheck**: the code's types fit together, 2 s
- **test**: the tests for what changed still pass; none for a pocket-only commit. it stops at 10 s: the commit lands and is owed to the piece's end, `bun run test:piece` (FRM-780)
- **cited-docs**: a doc a memory or skill file newly cites is one the review tiers read as memory; no added cite, no run, else about 4 s
- **mods**: a changed mod's types fit our cc version, 13 s
- **mods-test**: a green read a changed mod's bytes, on the commit only; it runs no test (FRM-678)
- **turbo-proof**: a cached push task still passes with nothing but its declared inputs; on a staged `turbo.json` or `package.json` for each task the edit can leave short, all where that can't be told, or on an added test (FRM-740); every task once a night on GitHub, `turbo-proof-night.yml`
- **surface-mirror**: the herdr and desktop surface leaves keep one heading list in one order
- **crew-contract**: a crew skill or rule names only the message tags the mods know, and asks no member for receipts or step lines
- **fleet-hazards**: a new hazard note names what guards it
- **lint-memory**: memory files stay within their size, 2 s
- **repo-rules**: the small tests that hold one rule over the whole repo pass, 0.6 s for all: a spawn has its timeout, node starts only where it is kept, no code file grows past 1,200 lines without a `size:` line or past its giant's cap (on a month's trial, `docs/test-drive/size-cap.md`), no x-mod-stash hooks file holds a module variable a quit does not give back; the list stands in `lefthook.yaml`, a commit of only pocket notes runs none
- **shelf-ledger**: a new loose file or folder on the shelf's root, frame's root or `docs/` with no row in `shelf-ledger/table.ts`, or a commit that takes a row's reader away; it judges only what the commit changes
- **mods-boots**: a mods test file starts no more hosts than its row in `boots.tsv`, a raised row stands on a logged tick of dima's (`home/.claude/plugin-x/mods/boots.ts`)
- **git-crypt-rename**: a moved secret file stays encrypted, 2 s
- **speak-daemon-test** (bytes): speak's swift tests, the normalizer's golden cases and the argv parser, run on the mac where `swiftc` exists

## frame — when you commit, the message

- **commit-msg-lint**: the message has our format
- **lane-gate**: a product change comes with its docs (`x lane gate`)
- **no-ci-skip-marker**: the message can't turn ci off by accident
- **session-trailer**, **agent-trailer**: not gates, listed so the siesta's gates drift check finds every hook; they strip the session trailer and stamp the `Agent:` one, never refusing
- **commit-ledger**: not a gate, it marks a commit's tree before git makes it and runs once git has made or moved it: which session made it goes into `~/.local/state/x/commit-ledger.tsv`, and that it is owed when its tests were cut, so `bun run test:piece` finds a finished piece's own commits (FRM-780)

## frame — when you push

- **mods-boots-raises**: every raised row of the mods' host-start table prints at the push, so a raise is read; it prints, it never refuses (FRM-678)
- **test-pushed**: no suite runs here; pushed code in no green piece gets one printed line, never a refusal. a cc mod no green read runs alone, since GitHub can't run it, and a red stops the push (FRM-780)
- **mirror**: the dotfile links still work; it waits out a commit in the main checkout, and `x lane push` runs it first

## frame — on github

- **check + typecheck + test**: the same checks, on ci; required. on main it shows only when red
- **Test x**: the cli's go tests, on ci; required. they run only when something they read changed since main's last green check (`script/lib/ci-go-reach.ts`), else the name is green with no run; on main it shows only when red. the three that read the whole repo (a leaked key, a retired command, a doc cited as memory) run at every check, in a test shard, so a red there reds the name above
- **x go night**: the whole go suite on main once a night, whatever changed; not green, every landing runs the go tests until it is
- **review-round**: the ci reviewer read the pr

## bytes — when you commit

- **oxc-polish**: the staged code is tidy (oxfmt), plus dima's look
- **oxlint**: the code rules hold; an error stops the commit, a warning passes
- **package-json-shape**: a manifest keeps our shape
- **apps-essentials**: an app keeps its required parts

## bytes — the message and the push

- **lane-gate**, **no-ci-skip-marker**: as in frame
- **typecheck-changed**: the changed apps' types fit, at push
- **cv-content**: the words on the cv site match dima's private cv source, at a push that touches it, on this mac only
- **cv-paper**: the pdf on the cv site holds today's words and years, read back at the same push

## bytes — on github

- **lint + typecheck + test + build**: the checks and the build, on ci; required
- **apps essentials**: every app keeps its required parts; required
- **skip-marker**: no commit turned ci off; required
- **financial**: the money app's own checks
- **vercel-install**: the deploy's install still works
- **review-round**: the ci reviewer read the pr
- **deploy**, **preview**: the app deploys, and a pr gets its preview

## every pr, both repos

- **sixth sense**: our verifier says the work is clean
- **land-on-main**: all of the above hold, then it merges (`x lane land-on-main`)
- **landed**: the after-merge chores are done (`x lane landed`)

## run by hand

- **x-go:gate**: all the cli's checks at once
- **x verify red**: a new test really can fail
- **brief check**, **brief summon**, **brief preflight**: a brief and a spec are right before a lane starts
- **lane dispatch**: a chunk carries a sign
- **pocket-check**, **wish-cover**, **prompt-groom**: none of dima's words got lost

## in a session

- **x-mod-guard**: risky commands are refused
- **x-mod-holds**: one writer per file
- **x-mod-stash**: a message to a cold thread comes back unsent
- **siesta-gate**: a 🌤️ siesta that's due gets done
