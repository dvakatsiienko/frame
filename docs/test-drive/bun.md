---
status: live
until: 2026-12-12
kill-read: 2026-12-05
dies-when: the verdict line below is written
---

# bun — the package manager and script runtime that replaces pnpm and node in frame and bytes

Ticket: FRM-148

**test card:** we believe bun makes installs and script starts faster and the toolchain simpler, with no lost feature · we test it by the bytes probe, then the moves of bytes and frame, then frame's scripts on the bun runtime, and every install, script and evergreen run after · we measure install time (cold, warm, nothing changed) and script start time against pnpm and node on the same clone, CI install minutes, every breakage and its fix time · we're right if installs and script starts are at least as fast as pnpm and node, CI stays green, and no feature we used is lost

**kill rule:** the bytes probe misses one pass line (install, ci, `turbo build` twice with the second a full cache hit and its task hashes matching pnpm's, a vercel preview), or two breakages in one week each cost more than an hour → pnpm and node stay, by the tag

## the log — what happened in the move, dated

- 2026-11-26 · shaped with dima (wing 1): package manager first, frame's scripts on the bun runtime second, next.js stays on node, research rounds 1 and 2 in the wing 1 tree's `.scratch/bun/`
- 2026-11-30 11:35–11:53 · the bytes probe on clones at b6164611 and a frame clone at a58bcda9, bun 1.4.5 against pnpm 12.23.0 · every pass line green, the global store aside · scripts, tools and the raw notes: `~/.local/state/x/lanes/bun/probe/`
  - install: `bun install` exit 0 in 8.6 s, migrated `pnpm-lock.yaml` and copied the workspace list into package.json; resolved versions 1488 against 1488, the diff empty (`tools/lock-diff.ts`); frame 472 against 471, pnpm's lock also kept `@types/node@26.6.5` as a resolved peer of `@inquirer/*`, bun folds it into the pinned 26.6.6 (types only)
  - `trustedDependencies` = pnpm's 11 `allowBuilds: true` names; `bun pm untrusted` then lists only `@vgpu/adapter-node` and `webgpu`, the two pnpm `false` ones: blocked is bun's default, so `false` needs no twin
  - `minimumReleaseAgeExclude`: all 17 pinned versions were published over 2 months ago, so the list is dead and dropped; `autoDedupe`, `.npmrc save-exact` → `install.exact`, `includeResolutionSettings`: no twin needed
  - build, CI's filter (6 tasks; financial needs a db, x-com-chat convex): pnpm and bun both exit 0, the second run 6/6 cached, FULL TURBO
  - turbo task hashes: `hashOfExternalDependencies` differs on all 34 tasks once turbo reads `bun.lock`, as it must for a different lockfile; turbo#15145's bad lookup reads workspace-scoped keys first, and `bun.lock` holds none (`tools/ws-scoped.ts`): inference, no failing case exists to show
  - ⚠️ global store on, bytes: cv's `next build` red, 55 «Module not found» (`@swc/helpers`, `@floating-ui/utils`): next sits project-local (it peers on `@types/react`) while its deps link into `~/.bun/install/cache/links`, outside the root Turbopack resolves in; not bun#40243 (the two hookform apps, financial and space-explorer-ui, not four, built). the ticket's fallback: `globalStore = false` in bytes' `bunfig.toml`, proven green with it off. found 11:46, fallback proven 11:48. evidence: `probe/global-store-cv-build-red.log`
  - global store on, frame: 359 of 372 entries linked, typecheck and a vitest file green: stays on
  - ⚠️ filtered install: `bun install --filter 'cv'` skips the root manifest's devDependencies (322 packages, root `node_modules` empty), where pnpm's `-F 'cv...'` took them; `--filter 'cv' --filter bytes` → 443. `'<app>'` and `'<app>...'` install the same set. the vercel line from the app dir, `bunx bun@1.4.5 install --frozen-lockfile --filter '<app>' --filter bytes`, then the app's build: cv and trophy-sys exit 0. found 11:50, fixed 11:52
  - 3a, the way back: the move commit reverted on a clone, `pnpm install --frozen-lockfile` exit 0 in 36.2 s, build exit 0, then FULL TURBO
  - release-age gate: `"3d"` reads as 259200 s; `bun add turbo@2.11.14-canary.4` (published 29 Nov) refused, «blocked by minimum-release-age: 259200 seconds»; `turbo@canary` fell back to canary.3, written exact
  - frame clone: install 2.5 s, `bun run typecheck` exit 0, a pre-commit with lefthook on bun (`pnpm exec` → `bun x`, `index-run.sh` and `runner-twin.sh` reading package.json `workspaces`) all jobs green, `x gate run -- bun run typecheck` exit 0
  - 11:59 the first vercel preview of the bytes move (pr #181, 788d90c4): 5 of 6 apps READY on bun, x-com-chat's `convex deploy` included; vercel skipped its build cache by itself («Package Manager changed from pnpm to bun»). cv red before install: its project env `ENABLE_EXPERIMENTAL_COREPACK=1` makes vercel run `corepack enable bun`, which corepack refuses. a dashboard value, not bun: clio removes it. found 12:01
  - the local reviews found the sweep had rewritten dated history (a 2026-09-05 incident, BYT-84 notes) and four pnpm-only process lines in skills into bun: reverted by hand, the skill lines listed for clio. found 11:59, fixed 12:00
  - 12:05 the re-run preview after cv's env change: all six apps READY on c18384a7 and 88042a2f; sixth sense clean on 88042a2f, round 2
  - a near miss in the bytes worktree: `bun install` with `pnpm-lock.yaml` already deleted re-resolves from scratch (1245 packages, not 1255); restoring the pnpm lockfile, migrating, then deleting it gave 1488 = 1488. found and fixed 11:55 (3 min)
  - turbo answers `--affected --dry=json` from `bun.lock` on a PATH with no bun (deploy-main's runner): a one-app commit listed cv alone
  - exit A4, a stray pnpm in a moved repo: refused, «ERR_PNPM_OTHER_PM_EXPECTED: This project is configured to use bun»; the reverse runs, bun runs a pnpm repo's scripts and `bun x lefthook`. so x must spawn bun before bytes lands (frame #188), and the shelf worktree-seed hook picks the manager by lockfile. found 12:09
  - `package-json-shape`, the exact-pin gate, read workspaces only from `pnpm-workspace.yaml`: on bytes after the move it checked 1 manifest of 18. fixed in frame #188 to read package.json `workspaces` first. found 12:03, fixed 12:04
  - 12:34 the evergreen gate moved to `bun outdated -r` and `bun pm view`: bun prints no json, only a table, with `(dev)` after a name and `*` after a latest the release age holds; a held row repeats current as its latest (7 rows in bytes), so the gate drops those. on the real trees: 12 behind, the same packages a table read shows. found 12:33, fixed 12:34
- 2026-11-30 16:12 · slice B: 72 moved entrypoints bundle for bun with every import resolved (`bun build --target bun`, nothing run); 22 read-only ones run once on node and once on bun, the same exit each. one broke quietly: `toolchain-sync --check` read node's version from `process.version`, which under bun is the node release bun mimics (26.3.0, the mac's node 26.13.1), so it proposed pinning `engines` down. it now asks `node --version`. found 16:12, fixed 16:13. no other frame script reads `process.version`; three spawn `process.execPath`, which under bun is bun, running frame `.ts` files bun runs
- 2026-11-30 · slice B: the three launchd jobs (`x-cc-otel` and its pm2 file, `x-cpu-roast-culprit-log`, `x-monitor-hotkey-live`) name `/opt/homebrew/bin/bun`, brew's stable link, in place of fnm's node alias; a `bun = false` in bunfig stays, so vitest and next, started through their own `node` shebang, stay on node
- 2026-11-30 17:27 · slice C, step 10a: frame's whole vitest suite at 98b68a3a, once on node and once on the bun runtime (`bun --bun x vitest run`), each in the gate queue · bun green but for 4 reds node did not have, all in the tests, none in a script: two lists read with `readdirSync` and compared in order (bun does not sort a dir read; one `.sort()` each, in the mods' `stash-owners.test.ts` and herdr's `quill.test.ts`, on clio's word), `fs.access` resolving `null` where node resolves `undefined` (`manifest.test.ts`), and `stdout.destroy()` on a child leaving the parent's pipe end open, so a ready line meant to die on SIGPIPE went through (`gate-queue.test.ts`, now a `| true` reader). found 17:27, fixed 17:40. every vitest door now says `bun --bun`: the `test` and `test:watch` scripts, lefthook's three vitest jobs, `test-commit.sh`, `runner-twin.sh`; `x verify red`'s own vitest harness picks its runtime from the nearest package.json with a `test` script: bun when its `test` script starts `bun --bun` (frame, from b302da14 on), node otherwise (bytes)
- 2026-11-30 17:43 · slice C, step 10b: 14 scripts spawn through `Bun.spawnSync`, `Bun.spawn` and `Bun.$` in place of `node:child_process` (bno, the commit-msg, fleet-hazards and git-crypt hooks, both herdr-mods scripts, toolchain-sync, ctx-init-trace, evergreen-gate, hotkeys scan, stamp and top, design's runner, the cpu-roast job); their 196 tests green on bun, and 11 real runs exit as before with the same output, live counts and a timestamp aside. two shapes differ from node and were kept by hand: `execFileSync` threw on a non-zero exit where `Bun.spawnSync` returns, so each such call checks `success`; a tool off the PATH makes bun throw where node's `spawnSync` returned an error, so each fallback stays a catch. two tests started their script with `node` by name and now use `process.execPath`
- 2026-11-30 17:44 · slice C, step 10a on ci: bun's `readdirSync` hands back names unsorted on linux, where the mac's APFS hands them back sorted, so three clio tests went red only on the runner; every dir read that prints or asserts an order now sorts at the read (`prompt-groom.ts`'s day grooms, `clio-lanes-radar.ts`'s trees, on clio's word). found 17:43, fixed 17:45
- 2026-11-30 18:10 · slice C, step 10c: 10 more scripts on bun's built-ins (hotkeys live, memory-lint, crow's lib, decision and stop, helga's stop, herdr's layout-part-move and probe-window, art-kit's logo), 504 tests green on bun; crow's lib and herdr's probe window have no spawn test, so HEAD's copy and the edit ran side by side, a fake `claude` standing in for the paid one-shot. what broke: `Bun.$`'s `.text()` and `.json()` swallow a tool's stderr, and its `ShellError` message carries only the exit code, so a failed `gh pr view` or a git run outside a repo lost its reason; those calls went back to `Bun.spawnSync` with stderr inherited or read into the thrown error. `x`'s own go test of the commit gate kept a copy of the hook starting memory-lint with `node`, red once the lint called `Bun.*`. found 18:04–18:11, fixed by 18:12. herdr's `thread-tab.ts` stays node-safe: dima's aliases start it with `node`
- 2026-11-30 18:40 · slice C, step 10d: 18 more scripts on bun's built-ins, most with no test, so each ran beside HEAD's copy, fake `gh`, `security`, `pbcopy`, `swift`, `npx` and `backlog` standing in for anything live: the same output, exit and tool calls each time. clio's halt hook now starts the clio-mode snapshot with `bun`. 15 files keep `child_process`, each with its reason in `bun/child-process-skip.txt` and `bun/child-process-grep.sh` printing nothing: dated records, the cloud-chat mcp server and raycast's x-ray (both run on node), herdr's `thread-tab.ts` (dima's aliases), and the three test kits whose node return shape 30 test files read (clio's call, no rewrite). nothing new broke
- vercel: the preview runs by the `🚀 deploy:preview` label on a pr only, so it moved to the bytes move pr, a gate before its land; cv carries `ENABLE_EXPERIMENTAL_COREPACK` in its project env and x-com-chat a dashboard build command naming pnpm, both outside the repo

## stress list

- `bun install` migrating `pnpm-lock.yaml` — the bytes probe — versions diffed against pnpm, seconds
- install speed — the bytes and frame clones — cold, warm, nothing changed, by `hyperfine`
- the global virtual store — dima's mac — disk before and after, warm install seconds
- `bun ci` in github actions — both repos' CI — install minutes, cold and cached
- turborepo on `bun.lock` — bytes — `turbo build` twice, the second a full cache hit, task hashes diffed against pnpm (bytes runs no `turbo prune`)
- vercel with bun — one bytes preview — the detected install line, build minutes
- `trustedDependencies` (was pnpm's allowBuilds) — both repos — every needed build script ran
- `minimumReleaseAge` — evergreen — a too-young version held back
- `install.exact` — a `bun add` — no `^` written
- `bun outdated -r` and `bun update -i -r` — evergreen — the sweep's output and minutes
- globals through `bun outdated --cwd ~/.bun/install/global` — evergreen — a global's outdated shown
- vitest under the bun runtime — frame's suite — green, cpu-seconds against node
- `bun script.ts` for frame's scripts — the scripts move — start ms against node, 30 runs
- `bun pm diff` — the next evergreen bump — what it showed

## rounds

- 2026-11-26 · local probe by the researcher card · a tiny `.ts` file: bun 9.6–15 ms, node 121–176 ms; 0.35 cpu-s against 4.4 over 30 runs · bun ahead
- 2026-11-30 · the bytes probe, install seconds, same clone base · warm (cache warm, no `node_modules`, 3 runs): pnpm 38.2 / 33.8 / 34.1, bun 4.3 / 2.7 / 2.5, bun with the global store 2.3 / 2.0 / 2.4; cold (empty cache): pnpm 45.2, bun 7.3; nothing changed (`hyperfine -N`, 10 runs): pnpm 0.124 ± 0.002, bun 0.485 ± 0.008 · bun about 13× faster warm and 6× cold, about 0.36 s slower when there is nothing to do
- 2026-11-30 16:17 · slice B, a small frame script (`script/fleet-hazards-check.ts`, `hyperfine -N -w 3 -r 30`) · wall median node 132.1 ms, bun 16.4 ms; cpu median 135.7 ms against 13.8 ms; peak memory 70.5 MB against 20.0 MB · bun about 8× faster to start, a tenth of the cpu
- 2026-11-30 17:27 · slice C, frame's whole vitest suite at 98b68a3a, 298 files and 5,544 tests, in the gate queue, `/usr/bin/time -l` · node 65.7 s wall, 358 cpu-s (236 user, 123 sys); bun 37.6 s wall, 185 cpu-s (91 user, 94 sys); peak memory 727 MB against 730 MB · bun about 40 % faster and half the cpu

## before and after, at the close (1 Dec, FRM-148:W74)

each pair measured the same way in a detached tree of each ref, one after another on 1 Dec 12:10–12:26: `pnpm-last-frame` (1f570c8c, the last pnpm commit), `node-last-frame` (f5fb39e3, scripts on node), `bun-runtime-last-frame` (98b68a3a, vitest still on node) and main (6380fb96). one sample per ref unless named; the load average beside a suite run is the gate's own cpu-log row.

- **a cold install** (empty package cache, no `node_modules`, `/usr/bin/time -p`): pnpm 14.5 s at `pnpm-last-frame` (`CI=1 pnpm install --frozen-lockfile --store-dir <empty>`); bun 1.6 s, 1.6 s and 1.5 s at the next three (`CI=1 BUN_INSTALL_CACHE_DIR=<empty> bun install --frozen-lockfile`) · about 9× faster
- **a small script's start** (`design/contrast.ts design/fixtures/tokens.json` with the runner its `package.json` line names, `hyperfine -N -w 3 -r 30`): node 156 ms wall, 180 ms cpu at `node-last-frame`; bun 27 ms wall, 59 ms cpu at `bun-runtime-last-frame`, 27 ms and 60 ms at main · about 6× faster, a third of the cpu
- **the whole frame vitest suite** (`script/gate-queue.sh --long bun run test`, each ref's own `test` script): `node-last-frame` 96 s wall, 343 cpu-s (294 files, 5,535 tests, load 3.5); `bun-runtime-last-frame` 72 s, 396 cpu-s (298 files, load 12.6); main 57 s, 208 cpu-s (298 files, 5,542 tests, load 17.6) · vitest on the bun runtime costs about 40 % less cpu than on node and runs about 40 % faster, even under the heaviest load of the three
- **a commit's gate wall time** (`gate-steps.log`, per frame commit the pre-commit phase plus the commit-msg phase, p50; `zsh docs/test-drive/bun/gate-wall.sh '<from>' '<to>'`): 24.8 s over 814 commits the week before the move (23–30 Nov, to `pnpm-last-frame`), 9.6 s over 26 commits since slice C landed (30 Nov 19:02 to 1 Dec 12:20); p90 46.5 s against 22.5 s · about 2.5× faster; the after side is under a day of commits, so it reads again in a week
- **a week of gate test runs, the cpu that is left** (the bun codie's re-measure, 1 Dec, relayed; its home is FRM-652's park line): about 51.2k cpu-seconds for vitest on the mac, about 47.9k for the go suite on the vm · lighter per run, not gone: the vitest cpu chunk (FRM-710) is next

## verdict
