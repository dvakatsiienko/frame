# mods — cc function-hook plugins, one per folder, each its own plugin

the x marketplace lists x-mod-stash, the one worth sharing; the others stay local, run from source only.

load `x:guide-code` and `x:guide-typescript` before the first edit.

these mods are the backend of a full stack whose frontend is herdr's mods (`~/frame/home/.config/herdr-app/mods/AGENTS.md`): a change to a shelf file a herdr mod reads changes their contract, so its herdr reader moves in the same chunk.

## the doors

- a mod runs from source: `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json` `env` names each mod folder, so a save reloads it at the end of the turn, no bump, no `/reload-plugins`; the installed `<mod>@x` stays disabled. a new mod joins that list. proof: `claude -p --debug-file <f> ok` prints `hooks module <mod>@inline loaded`; the env reaches only sessions started after the edit
- every edit of a live mod goes through `x mods edit`: `pull <paths…>` prints scratch copies, `Edit`/`Write` those, `test` validates and tests the mod on an overlay copy, formatted as a commit would, then runs the commit hook's pre-commit gates on those bytes, read from `lefthook.yaml` (`--against HEAD` runs the edited tests on HEAD's mod, «errored» apart from «failed»; `--only <test file>`, from the repo root, runs one file bare: no queue turn, no gates, no stamp), `push [<paths…>]` writes them, or only the named ones so a peer's half-done edit stays in scratch, only when the overlay's tests are green (a `test` that passed these bytes stands), all files or none; an unpulled file («was never pulled») lands only with `--add`. the scratch is per session (`x-mods-edit/session-<id>/<repo>`). biome run on a scratch copy outside the repo panics (exit 101, «path is expected to be under the root»): feed it on stdin, `bunx biome format --stdin-file-path=<the repo path> < <scratch file>`. a save under `hooks/` reloads into every session at its next turn end, so a red edit there breaks every session
- tests run through `claude plugin test`, never vitest: `bun mods:test [<mod>…]` runs every mod (or the named ones), `--extra <file>` adds one outside test file to the one mod named, `--only <file>` runs one of a mod's test files, a file whose every failed row timed out runs once more, its cpu counted, each run logs one line to `~/.local/state/x/mods-test.log`. it reds a clock read in a mod's `hooks/` outside the `$.clock` fallback; a sync path names itself with `// clock-ok: <why>` on the line above. the scripts beside the mods (`test.ts`, `live.ts`, `*.test.ts` there) are vitest's. `bun mods:typecheck` runs tsc over those scripts, then each mod against its engine-written types
  - the authoring docs are [cc's mods docs](https://code.claude.com/docs/en/plugins/mods/overview), the bundled `plugin-authoring` skill (its `~/.claude/dev-mods/` path loses to `plugin-x/mods/<mod>` here) and the per-build types; this folder holds only what they miss
  - a red at load 30 or over counts after one calm rerun
- a commit runs no mods test: its typecheck and skew run (lefthook `mods`), and `mods-test` refuses a mod whose bytes no green read: `x mods edit test`, or after a change made outside it `bun mods:test --commit <paths>`
- a whole suite, or a change reaching over a third of a mod's test files, takes the long turn by itself at any load; a whole `bun mods:test` past its mod's cpu-seconds row in `script/test-cpu-budget.tsv` is red, unless no costlier than main's last green one
- the rows of one test file share one host start: a test file takes the kit from `./shared-boot.ts`
- `boots.tsv` holds each test file's host starts and each mod's whole; `boots.ts` counts them with no run, and the commit reds (lefthook `mods-boots`) a file or mod past its row, a file with no row, or a start in a loop or a helper. a new file adds its row, 1; a raise here or in `script/test-cpu-budget.tsv` stands on dima's tick, the refusal says how
- a new x-mod-guard hint or rule runs `bun mods:replay [days]` before it ships: the last days' real Bash calls from every transcript, each hint's fire count and three samples, so a false fire shows before the fleet meets it
- a mod test is proven red with `x verify red <mod file> <anchor> <replacement> <mod>/tests/<file>.test.ts` (`--pairs` for many): the mutant lives in an off-tree copy, so the live mod never reloads; only that test file runs, and a red base refuses before any swap
- `bun mods:live <dir>` (a mod, a mods root or a frame tree, a worktree included) is the reload check for every mod round, what `claude plugin test` cannot reach: a real cc session in a pty with the dev copy swapped into the child's `CLAUDE_CODE_PLUGIN_DIRS`, run in the background
  - wait for `mods:live ready: <mod>` before the first keystroke, never a fixed sleep; `mods:live parked: <mod>` in its place, and in `status`, is a child on cc's bypass dialog; a late dialog prints `ready` first, parked within 30 s; each save then prints `reload ok: <the engine's load line>`, `reload ok: no hook changed, still loaded` or the error (a name clash reads «another plugin of that name loads first»), and writes a text frame to `$TMPDIR/mods-live/<mod>/latest.txt`
  - the child reads no user settings (`--setting-sources project,local`), since a cli cc lets them beat the swap; its HOME a sandbox, shelf a copy; its project or local settings go back at stop (`live-settings.ts`)
  - the load lines come from the session's `--debug-file`, never the screen: cc draws on the alternate screen, which keeps no scrollback
  - its verbs: `hover <label>`, `click <label>`, `type <text>` (with Enter: a prompt or a `/board`), `fill <text>` (a draft) — each prints the frame once the screen quiets — `status` (the server pid, the cc pid and the session holding the slot, exit 0; free, exit 1); the desktop look stays dima's eye, a pane row too
  - stop it with `kill $(cat $TMPDIR/mods-live/<mod>/server.pid)`
  - the child's store is its own (`CLAUDE_CODE_PLUGIN_CACHE_DIR` under the run dir, empty each run), so a load-time write or a 🎛️ press never reaches the fleet; x-mod-guard's shelf reads land on the copy, and `bun mods:set` still writes the real store
  - `--plant <file> <anchor> <replacement>` (no mod dir) serves a scratch copy (removed on stop) with that one change, the tree untouched; an anchor matching 0 or 2+ times refuses first
- `bun mods:probe <mod> "<prompt>"` runs one headless session with a dev copy in place of the live mod of the same name, on its own store, and exits 1 unless the engine read the dev copy; the swap rides the child's process env, since a `--settings` env swap loads the live copy; run it in the background
  - `--bash '<line>'` or `--rows <tsv>` (`name<TAB>line`, `\n` a newline, `<scratch>` a dir that must stay empty) run through the real hooks inside `false && { … }` and print each verdict with every hint the hooks added
- a mod outside `CLAUDE_CODE_PLUGIN_DIRS` is probed live with `claude -p "<prompt>" --plugin-dir <mod> --allowedTools=Bash`, run with `run_in_background` (x-mod-guard hints a foreground `claude -p`; `# fg-ok: <why>` quiets it for a real need); an env var on the command line loses to the one in `settings.json`, and `--allowedTools` without `=` eats the prompt

## the rules

- x-mod-guard refuses only the destructive floor (its `FTR.md`): a new refusal needs a real incident, dima's word and a kill date; anything else lands as a hint, a line the call runs with (FRM-581, dima's o34: «floor, and keep other functionality»)
- a new injecting hook in another mod ships as a hint first: mods load from main, so a commit reaches every session at its next turn end
- no guard locks dima out: a refusal ships with his tick through it, and `operator-override all` turns the floor to warnings, plain rm and the brake aside, test-proven from its first commit
- a parser's test row copies a real transcript line: a habit, nothing reds it
- a probe's consuming hook (one that holds, swallows or rewrites a delivery) unloads the turn its proof lands: its folder leaves `--plugin-dir` and `~/.claude/dev-mods/`
- a mod initialises on `session.start`, never `classic.SessionStart`: a hot reload fires only the first
- a mod hooks only events every live engine knows: an engine refuses the whole module over one event it lacks, so `bun mods:skew` (in the commit gate) checks each mod against every version a live session runs and against the terminal's cc (`claude --version`), which starts every new session, and exits non-zero when a mod needs a newer engine than the terminal's; a new event waits until no session runs an engine without it
- a mod's manifest `name` stays its folder's (`names.test.ts`): a loaded mod renamed keeps its old identity and every `$.state` call is refused; a rename moves `~/.claude/plugins/store/<old>_*` to the new name and restarts every session
- every tree-returning `ui.render` hook passes its tree through `cleanTree` (`x-mod-stash/hooks/tree.ts`) inside a try/catch: one control character refuses the whole tree, and a throw draws a one-line notice instead of a blank (claude-code#91870)
- a session's role comes from its record in `~/.claude/shelf/threads.json` (x writes it), never its name; its dir is `$.session.root()`, never `$.session.cwd()`, which follows a Bash `cd`. `$.session.id()` changes at `/clear` and `/resume` with no `session.start`: refresh a kept id from `session.end` or the next `command.run`
- fleet state starts at the registry: `~/.claude/sessions/<pid>.json` carries `status` (busy · shell · idle · waiting · blocked · needs_input), `statusUpdatedAt`, `hostSessionId`, `bridgeSessionId` for every session; read it before writing any state of your own
- a `$`-using helper is a top-level function in the mod's own files, same file or an imported sibling: the validator follows `$` into it, never into a closure `$` is handed to, and refuses `$` beside a spread; a `$.state` key stays a literal or a const of the calling file. an import reaches only files inside the mod's own folder (a path outside it, or a symlink inside it, fails validate), so two mods share code by copy or through a store file; each copy sits between `// twin <name> — …` and `// twin end`, and `twins.test.ts` fails when two copies differ
- every interactive element names itself on hover (dima, 2026-10-05); a stateful control's card names the thing, never its state: `afk` (dima, 2026-11-05); the hover traps are `engine.md`'s
- a visual dima is asked to judge gets a way to see it on demand, built before the ask: a look that shows only under a condition (mid-turn, a spinner, an error) gets a switch or a preview that holds it on while idle — «how do you expect me to test it if it happens only under certain conditions?». a layout change on the board shows a `mods:live` frame or a mock ask before its commit
- a 🎛️ settings switch is the whole feature, for every mod and every part a future mod adds: off = nothing drawn, nothing in any model's context, no turn spent, its tool op refused in one line naming the switch; on = all of it back. a new part ships with its row in the switch-gate test (dima, 2026-10-13: «any mod that toggles always fully disables if toggled off»)
- a mod's `Link` takes only `https:` (or `http://localhost`): a `linear://` href is drawn as plain text; opening an app needs a `Button` running `open <url>` through `$.process.run`


<!--
mods:probe: an unchecked «loaded from <dev>» once stood beside a run sixth sense traced to main (FRM-392).
-->

## where the rest lives

- `engine.md` — what the engine does, probed: lifetimes, budgets, rewrite semantics, cross-session marks, drawing and hover, the test-harness traps; read its section when a probe or a test bites
- `workarounds.md` — every mods want the engine can't do yet, with its undo; a new engine gap adds its entry in the workaround's commit (dima, 2026-10-10); `refresh-cc-mods` re-checks it each run
- `api-map.md` — every hook event by name, and the fleet ideas; at a cc bump diff its list against `EngineEventOf`
- `<mod>/FTR.md` + `<mod>/GLOSSARY.md` — read your section before changing a mod
