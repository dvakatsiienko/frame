🎞️ **frame** is the home of dima's agent fleet and of this mac's setup: the agents' memory, skills and tools, and the dotfiles, apps and jobs they work on. a **session** is one running AI agent.

<p align="center">
  <a href="https://github.com/dvakatsiienko/frame/actions/workflows/ci.yml"><img src="https://raw.githubusercontent.com/dvakatsiienko/frame/badges/ci.svg" alt="ci"></a>
  <img src="assets/badges/tests.svg" alt="tests">
  <img src="assets/badges/renovate.svg" alt="renovate">
  <img src="assets/badges/node.svg" alt="node">
  <img src="assets/badges/bun.svg" alt="bun">
  <img src="assets/badges/skills.svg" alt="skills">
  <img src="assets/badges/mirrored.svg" alt="mirrored">
</p>

<p align="center">
  <img src="assets/banner.svg" align="left" width="100%" alt="frame — the inventory of one mac">
  <img src="assets/mac.svg" align="right" width="36%" alt="an 80s mac showing ~ frame">
</p>
<br>

### 🧭 toc

- [map](#️-map) — every folder in one line
- [fleet](#-fleet) — skills, memory, sline, hotkeys
- [mirror](#-mirror) — `home/` is `~`
- [machine](#-machine) — brew, defaults, launchd
- [link it](#-link-it) — a fresh mac install

<br clear="right">

## 🗺️ map

apps live in their own repo, `bytes`. here, a folder a line:

- `_clio/`, `_tilde/`, `_crow/`, `_duet/` — a leading `_` means one session's own home, and only that session works there: the one that plans all the work and hands it out, the one that watches over a single piece of it, the one that reads along and advises, and the Claude Duet app
- `home/` — the mirror of `~`, linked into place; it also holds two code bases nothing links: the fleet's plugin (`home/.claude/plugin-x`) and our herdr mods (`home/.config/herdr-app/mods`)
- `x/` — `x`, our command line tool
- `herdr/` — what herdr, the terminal app the fleet works in, should be: its spec, its looks, and the script that installs our mods
- `hotkeys/` — every keyboard chord on this mac, and who owns it
- `schedule/` — the background jobs, a folder each
- `shelf-ledger/` — what may collect on this mac, and what cleans it
- `gmail/` — the mail filters and the blocklist
- `recipes/` — research runs that refresh what our skills know
- `design/` — checks a design is measured with: contrast, palette, scale
- `brand/` — the avatars, and the art of the GitHub profile page
- `assets/` — the pictures of the readme, drawn by scripts
- `gifs/` — our gifs, each with what it was cut from
- `import/` — settings imported into an app by hand, and the Raycast extension `x-ray`
- `vellum/` — frame's drawings, opened in vellum
- `renovate/` — the update rules our other repos read too
- `docs/` — knowledge, decisions, research and trials
- `script/` — what a commit, a test run and a fresh mac need; it takes no new file, a script lives with its feature
- `.claude/`, `.claude-plugin/`, `.github/`, `.vscode/` — what Claude Code, GitHub and the editor read in this repo

## 🛸 fleet

`home/.claude/` is the claude code setup every session reads: memories, rules, skills
(`plugin-x`), hooks, output styles, and `sline`, the statusline.
`_clio/` is the coordinator's home, the session that plans and routes work to background codies.
`x/` is `x`, the agent-first cli in go + charm: one verb registry, json for agents and boards for humans (`x lane` commits and pushes from a sandboxed worktree).
`hotkeys/` maps every keyboard chord on the machine and serves `chords`, the map's app (its source is bytes' `apps/chords`).
`x-speak` (a `schedule/` job; its source is bytes' `apps/speak`) reads the selected text aloud on F4 (with nothing selected it pauses / resumes, as ⇧F4 always does) and stops on F5,
rewriting ids, versions, paths and code into something a voice can say; its voice admin is served at 127.0.0.1:7386.

<img src="home/.claude/sline/showcase/sline.svg" width="100%" alt="sline, the statusline, as a session climbs from fresh to heavy">

## 🪞 mirror

the `mirror` links dotfiles and configs. a path under `home/` is the same path under `~`.
the link map is derived by walking the tree, so adding a file to `home/` auto-tracks it.

```bash
bun run frame:link                        # status
bun run frame:link apply                  # link everything not linked yet
bun run frame:link register ~/.foo        # move a file into the mirror and link it back
bun run frame:link untrack ~/.gitconfig   # hand a file back to ~
```

<img src="assets/frame-link.gif" width="720" alt="bun run frame:link, ending on everything mirrored">

## 💻 machine

the mac's setup is kept as data, because data does not rot and scripts do: the `Brewfile`, the
macos defaults, the `duti` file bindings, and the launchd jobs under `schedule/`.

```bash
bun run macos:setup   # brew bundle, macos defaults, duti, vim-plug
```

## 🔗 link it

on a fresh machine, install the command line tools first — the clone itself needs git, and macos ships only a shim that opens the install dialog. then clone to `~/frame` and run the seed, or hand it to an agent («seed this mac from frame»):

```bash
xcode-select --install      # stop 0: the dialog, ~2 min
git clone https://github.com/dvakatsiienko/frame ~/frame && cd ~/frame
script/seed.sh                     # command line tools → brew → fnm, bun, node → bun install → macos:setup → sline → claude cli → frame:link apply
script/seed.sh --claude            # the same, with ~/.claude linked
script/seed.sh --without-appstore  # skip the app store apps and their sign-in
script/seed.sh --dry-run           # what it would do, nothing changed
```

one status line per step, safe to re-run. it stops with `needs your hands: …` (exit 2) where only a human can act — the command line tools dialog, the homebrew password, files in the way of a link, the app store and 1password sign-ins — and the next run picks up from there. when it ends, open a new terminal: a shell opened before the seed never sources the zsh stubs it wrote.
