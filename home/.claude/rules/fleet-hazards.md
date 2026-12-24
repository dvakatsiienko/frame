# fleet-hazards — well-known pitfalls, fleet-wide

**belongs here:** a trap any surface can hit, with its guard. **not here →** a trap of one repo or one subject: the files named below.

one section per subject; add a section only for a hazard
that bites 2+ repos or every session.
every hazard names its guard — `guard: <hook | x verb>` or `guard: none · FRM-N`; a line dies when its guard
makes the failure impossible, a partial guard is named beside the line, so the file shrinks as the `x` cli grows.
📌 **a hazard stays a line here, or a hint; `x-mod-guard` refuses only destroyed work, the floor** (dima's o163, 2026-11-12, after the guard grew from this line into a lockout: `docs/knowledge/fleet-stories/guard-locks-out-the-fleet/story.md`).

📌 hazards that bite one subject live beside it: frame `AGENTS.md` (git-crypt), `schedule/AGENTS.md` (launchd + tcc), frame
`.claude/rules/scripts.md` (lefthook, the toolchain), bytes `AGENTS.md` (vercel), `import/raycast/extensions/AGENTS.md`, `x:github-contrib`
(github api reads), `x:notes` (the obsidian vault), `docs/knowledge/macos-apps.md` (brew casks, desktop apps).

<!-- the file-touch hazards (.gitignore, ci workflows, pnpm manifests) live in fleet-hazards-files.md, a paths: rule that loads with its file (2026-10-11 sweep) -->

## git hooks

- `rebase.updateRefs` is on since the git overhaul (2026-09-03): a safety BRANCH made before a
  rebase is dragged forward with the rewrite and stops being a recovery point — a tag or the
  reflog is the net. guard: none · FRM-220

## the shared working tree

- **a parallel agent in a repo with a repo-wide commit gate writes to scratch until it compiles, then moves in** — per-path ownership does not hold against a per-repo typecheck hook. guard: `script/index-run.sh` in frame (the gates run on a private copy that sees only the commit, so a peer's staged file never reds yours — FRM-367, PK-97) and `x lane commit` waits out a peer's index lock; bytes checks staged files only at commit, a push type-checks the changed packages as they sit in the tree
- **a practice repo loses its real remote first: `git remote remove origin`, or a local bare one** — dima's git config sends every https github push over his ssh key, so a throwaway clone's `git push` went for the real frame (24 Dec). guard: github's refusal alone

## the bash sandbox

- **a worktree-isolated session runs git only through `x lane <verb>`** (commit, push, pr-open, merge-main, unlock): cc's own isolation check refuses git it cannot prove targets the tree, and no mod can lift it (FRM-356). any other text naming git or `eval` (`.git.x` in jq, `gh --jq`, an agent-browser `eval`) goes into a scratch script, run by path. guard: `x lane <verb>`

## node

- `.node-version` holds the MAJOR (`26`) in frame and bytes; fnm resolves the installed one. a `Can't find an installed Node version` prompt means a pin drifted back to a patch — repin to the major, never install the patch (2026-09-17). guard: none · FRM-220

## the bash tool

- **a cli new to you is probed with a bare `<cli> --help`, never `<cli> <verb> --help`** — some clis run the verb and ignore the flag. guard: `x-mod-guard` hints it, with the first run, for every cli new to the session, obsidian included (FRM-428, FRM-729); partial, a hint never stops the run
- **cc asks before a Bash call it cannot parse, bypass included** — a zsh parameter or subscript flag does it (`${(j:,:)arr}`; cc 2.1.330, FRM-684); such a line goes in a script file run by path. guard: `shelf/hooks/permission-request-bypass-allow.py` refuses a delete, kill or truncation call (naming its door), allows the rest
- **a hand edit goes through `Edit`/`Write`; a bulk transform may script** — the tools fire the hooks (oxc-polish, the `x-mod-holds` lock, read-before-write) and fail loud; a script sees no hook and fails silent. a change across many files (a rename, a date shift, 40 files) stays one script call, never 40 Edits. a Bash write takes no hold and fires no format hook. guard: partial, `x-mod-guard` hints it
- **a delete names the file the grep proved, never its dir** — the unit of a delete is the path the evidence named. guard: none · FRM-220
- **a hand-kept plist or json changed for one value gets a one-line edit, never a re-serialize**. guard: none · FRM-220
- **vendored code gets its exclusion, `ignorePatterns` in `oxfmt.config.ts` and `oxlint.config.ts`, in the same commit that adds it** — the commit hook formats staged files only, ci runs `bun run lint` over the repo. guard: none · FRM-220
- **`op run` masks secrets in its child's stdout** — a script that reads a key back from an `op-run` child gets `<concealed by 1Password>`; the child sets `OP_RUN_NO_MASKING=true` and keeps the key in memory only. guard: none · FRM-220

<!-- failure: obsidian delete --help deleted the active note (2026-10-07, restored) · 37 % of a week's fleet writes went through Bash and took no hold (dima, 2026-10-05, docs/test-drive/mods.md) -->

## test cpu

- **a mac that is full from our tests means the tests are built wrong, so say it the same day.** in November the mods tests filled it for two weeks while we only queued them and ran them later; dima found it himself.
  - how to notice early: load over about 30 for more than a few minutes; «timed out, ran again» in a log; a commit or a review that waits many minutes; a suite slower than last week
  - what to do: tell dima in one line, find the suite that costs most, look at its shape first (does each test start a whole program?), search the tool's open issues before patching. a queue is only a stopgap; a whole suite runs once, on finished work, through `gate-queue.sh --long`. guard: partial, `script/test-cpu-budget.tsv` reds a suite past its limit
<!-- his words: «cc mods tests should never roast my cpu» (2026-11-20) · redrafted on his tick, 2026-12-22 -->

## green statuses

- **a green status answers «did this fail», never «did this run»** — github counts a skipped job as satisfying a required check, vercel reports a
  skipped deploy as `success`, our own `review:clean` went green when the reviewer filed its
  findings in one comment and no inline thread. before trusting a green, ask what would have
  been red if the thing had not run at all. guard: none · FRM-220
- **no run at all reads exactly like checks still pending** — the inverse case: `gh pr checks`
  prints a short calm list and nothing is red. before trusting a quiet pr, ask «was a RUN
  created for this head», never «is a check green». guard: a `commit-msg` hook in frame and bytes
- **a green typecheck answers «did the configured files pass», never «are my files configured»** — `hotkeys/*.ts` sat in no tsconfig for a week and a reverted interface field left the gate green (2026-09-20). a new dir of `.ts` is proven by planting a type error and watching `bun run typecheck` go red. guard: none · FRM-220

<!-- failure: bytes #84 (2026-09-12), a commit body quoted the skip marker and no run was created for its head -->

## app exports

- **an app export is a secrets container until decrypted or inspected** — a raycast `.rayconfig` held the whole clipboard history and every extension's stored keys behind the passphrase typed in the export dialog; a weak passphrase is plaintext. an export never enters a repo; it lives outside git and is read by a tool. guard: none · FRM-220

## declarative tools

- **a tool that treats its config as the whole truth imports the live state before its first apply** — `gmailctl`, renovate's first run, `frame:link apply`, a launchd bootstrap. the first apply on a live account is preceded by the tool's own import verb. guard: none · FRM-220

<!-- the stories behind the lines (22 dec groom): updateRefs, a coder lost its net on a reword, 5 sep · a subagent's half-compiled .ts blocked commits for two rounds, 22 sep · `trash src/elements/icons` took a live ExternalLinkSvg.tsx, 21 sep · plistlib.dumps rewrote 984 lines for one value, 1 oct
a vendored skill turned main red after a green commit, 28 sep · speak's daemon lost 15 min to op's masking, 29 sep · green statuses: three systems in one day, 11 sep
two raycast exports sat in the public repo for a week, 22 sep · gmailctl apply deleted two hand-made filters, download never ran, 20 sep -->
