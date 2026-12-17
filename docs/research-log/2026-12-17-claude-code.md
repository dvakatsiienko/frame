---
date: 2026-12-17
query: duet-brief-2026-12-17-extras.md
wish: PK-483 (W23, W24, W32, W35–W37, W43, W44, W47, W53)
topics: claude-code, multi-repo, turbo, home-repo
verdict: keep the memory-load hook (the env flag never loads AGENTS.md); meta stays the multi-repo pick with a post-create install; turbo is already live, so run its test drive to the 31 Dec kill read and split the two low-hit tasks
look-again-when: a cc changelog adds AGENTS.md to --add-dir loading, or the turbo test drive's kill read on 31 Dec 2026, or meta ships a PR-create verb
follows: 2026-12-17-home-repo.md
---

PK-483 extra branches 4–6, run by 🕊️ Duet. Lanes: exa, parallel and `source-extras.md` in `~/.local/share/research-lanes/home-repo/2026-12-17-extras/` (copy in `.scratch/home-repo/2026-12-17/`). Read 17 Dec 2026; dima runs Claude Code 2.1.351.

## 4. the AGENTS.md env flag vs our hook (W23, W37, W44)

- `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD` exists since **2.1.20**; with it an `--add-dir` dir loads `CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md` and `.claude/rules/*.md` ([CHANGELOG](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md), [memory](https://code.claude.com/docs/en/memory)).
- 😮 **its `AGENTS.md` «doesn't load», even with the flag** (memory docs, table «Where AGENTS.md differs»). Native AGENTS.md reading arrived in **2.1.277**, only for the project itself; mode set by `cc-plugin-agents-md@builtin`'s `instructionFiles` (2.1.285).
- The flag also does nothing for dirs in the `additionalDirectories` setting ([large codebases](https://code.claude.com/docs/en/large-codebases)), and ours is set that way: `["~"]` (`home/.claude/settings.json:47`). The flag is not set anywhere today.
- frame tracks 22 `AGENTS.md` and no project `CLAUDE.md`; bytes 18 and none. So the flag would load **nothing** from either repo's memory; only `frame/.claude/rules/scripts.md`.
- An `--add-dir` dir does load skills, commands and agents, and of its settings only `enabledPlugins` and `extraKnownMarketplaces`; never hooks or `.mcp.json` ([permissions](https://code.claude.com/docs/en/permissions)).
- The hook `shelf/hooks/memory-load-agents-md.py` loads what nothing native does: the AGENTS.md chain of any foreign path on first touch, Bash path arguments included, `@imports` expanded, 8 kB cap. Its early exit costs 0.06–0.09 s per call (3 runs).
- Verdict: **keep the hook**. Setting the flag as well is optional and buys one rules file.

## 5. multi-repo tools (W24, W32, W47)

- meta = [gitkb/meta](https://github.com/gitkb/meta) (the old `mateodelnorte/meta` redirects): 2,558★, v0.4.1 on 3 Dec, last commit 16 Dec. ivar ([mnzsss/ivar](https://github.com/mnzsss/ivar)): 5★, v0.25.0, one author, very active. wsp ([jganoff/wsp](https://github.com/jganoff/wsp)): 16★, clones on purpose, runs `lefthook install` per repo via `setup_commands`. spawnpoint stalled since 29 Sep. Google `repo` stays Gerrit-shaped.
- Does meta cover the gaps (W47)? Commit gates **yes**: real worktrees share `frame/.git/hooks` (checked on a frame worktree), and lefthook's hook falls back to the main checkout's binary. Format-on-save **only with** a `post-create: bun install` hook, since `biome-format.sh` stands down with no `node_modules`. cc hooks and config from the second repo **no**: that is cc's loading rule; our user-level hooks and the AGENTS.md hook cover it. PR create: still no verb; `x` keeps it.
- 🧰 borrow: [draftcode/mwt](https://github.com/draftcode/mwt) (0★, new) has `mwt start`, which launches claude with every repo `--add-dir`'d, the launcher shape the 9 Dec entry named; ivar's per-worktree setup receipt.
- Verdict: meta stays the pick, as grill-1 had it.

## 6. turbo in frame (W35, W36, W43, W53)

- 😮 **already live**: turbo 2.11.14 since 14 Dec (#235–#238), 9 root tasks, test drive `docs/test-drive/turbo-frame.md` until 31 Dec. W53's «start it sooner» is done.
- 127 pushes, 14–17 Dec (`turbo:report`): cache hits gate-tools 91 %, sline 91 %, x-go 82 %, mods 69 %, clio 41 %, herdr 17 %, rest 4 %. The kill rule's «gate tools ≥ 70 %» is met. `bun run typecheck` takes 1.29 s.
- frame is a workspace only for `logos` and x-ray, so `--filter` and `--affected` select almost nothing; input hashing does the work, and go is cached through package.json wrappers.
- Remote cache is free on Vercel ([remote caching](https://turborepo.dev/docs/core-concepts/remote-caching)) but the `X_TURBO_*` tool-version keys likely miss on CI «?». `turbo watch` caching, Go workspaces ([Go guide](https://turborepo.dev/docs/guides/tools/go)) and managed toolchains are experimental.
- turbo 2.11.17 shipped 17 Dec with Bun `--affected` and `trace` fixes ([releases](https://github.com/vercel/turborepo/releases)); the test drive's own rule allows one trace rerun on a later release.
- Verdict: bump once, rerun the trace line, read the kill line on 31 Dec. The next seconds come from splitting `test-rest` and `test-herdr`, whose inputs are every tracked file.

## where the lanes split

- exa said use the native flag, drop a duplicating hook; parallel and the source lane read the docs table: the flag never loads AGENTS.md, and the source lane read our hook. Keep it.
- exa and parallel pointed at ivar first; the source lane's star counts and gate check keep meta. exa also mixed up «meta» with Facebook's Sapling stack.
- exa and parallel treated turbo as a pilot to start; it has run since 14 Dec.

## ➡️ what it moves for PK-483

- W37/W44: the hook stays; the flag is optional, never a replacement.
- W47: meta covers commit gates; add `post-create: bun install && x lane seed`; PRs stay `x`'s.
- W32: a launcher that `--add-dir`s each repo gets their skills for free (mwt's shape).
- W43/W53: the turbo test drive is running; its 31 Dec kill read decides, then split `test-rest` and `test-herdr`.
