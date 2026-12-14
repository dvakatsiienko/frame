---
fed-by: recipe refresh-monorepo
when:
  - { kind: basename, value: turbo.jsonc }
  - { kind: basename, value: bunfig.toml }
  - { kind: command, value: turbo }
---

# monorepo — operating bytes with agents, bun + turborepo

📌 parked shape (dima, 2026-10-13): most work still happens in frame, so how much lives here gets refined as the fleet moves closer to bytes. the baseline every bytes codie needs sits in bytes' `AGENTS.md`; this file is the expanded reference.

## core

- **gate only what you touched**: `turbo query affected --tasks typecheck --tasks test --base origin/main --exit-code` answers which gates a change needs (0.3 s); one `--tasks` a name, since a comma list and a space list both match nothing and exit 0, a false green (2.11.14, read 14 Dec); `turbo run <task> --affected` runs them. a shallow clone makes everything affected, so the base needs its history.
- **a lockfile commit marks much, not all**: on 2.11.14 three commits touching only `bun.lock` marked 6, 12 and 12 of 17 packages; three that also touched the root `package.json` marked all 17 (10 Dec)
- **`turbo.jsonc` and `bunfig.toml` are global**: a commit touching one selects every task, so it redeploys all 8 buildable apps.
- **docs never deploy**: `affectedUsingTaskInputs` + `!.claude/**`, `!AGENTS.md`, `!CLAUDE.md`, `!**/README.md` in `build.inputs` keep a memory-only push from building anything.
- **worktrees share the local cache** (since 2.7.4): a pure gain for `typecheck`, `test` and `lint`, which have no outputs; a `build` hit can carry another checkout's absolute path ([turborepo#13651](https://github.com/vercel/turborepo/issues/13651)).
- **env outside the hash gives wrong hits**: a variable a task needs is named in `globalPassThroughEnv` (declaring that list strips every other one); no loose env mode.
- **scheduling is not turbo's**: `turbo watch` reacts to files only, `launchd` stays the clock.
- **read the turbo skill for the version we run**: `bytes/.agents/skills/turborepo`; from 2.11.5 turbo ships matched docs in `node_modules/turbo/docs`.

## what we have

- turbo 2.11.14 pinned, the latest stable (6 Dec)
- in use: `--affected` typecheck in ci (`bytes/.github/workflows/ci.yml:139`), the remote cache in ci via Vercel OIDC (free on every Vercel plan within fair use, hobby 100 GB a month), a pre-push `--filter='...[origin/main]'`, a `description` on all 9 tasks (2026-10-13).
- remote cache stays ci-only: from worktrees it costs (117k requests a day at under 1 % hits, [lit-ui-router#926](https://github.com/simshanith/lit-ui-router/pull/926)).
- a signed remote cache is integrity, not trust: `remoteCache.signature` with a 32-byte key (`futureFlags.longerSignatureKey`), and only trusted jobs write.

## since the 2.11 bump

- `agentGuidance`, the managed block in the root `AGENTS.md`, is off by default since 2.11.8 ([turborepo#14490](https://github.com/vercel/turborepo/pull/14490)); nothing to set
- 2.11 finds Go, Rust and uv workspaces by itself, marked experimental; a plain script task covers our Go suite without it
- still open: bytes' turborepo skill is a `2.11.3-canary.2` snapshot; it should route to `node_modules/turbo/docs`

## turbo in a scripts repo — frame, measured 10 Dec

- the gain is the cache behind a push gate: 252 of 290 full test runs at push repeated inputs already green for their slowest part; in a clone 37–41 s cold, 0.14 s cached, 8 of 9 hits from a second worktree with no setup
- no gain for checks of about a second, for anything that reads live state (linear, github, `~/.local/state`), or for a bundle that only needs parallelism
- a test task is cached only once its `inputs` are proven complete: run it in a tree holding nothing but those files

open wins live in [BYT-125](https://linear.app/x-com/issue/BYT-125).
