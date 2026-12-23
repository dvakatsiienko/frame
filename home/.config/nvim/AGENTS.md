# AGENTS.md

Neovim configuration based on **LazyVim** (v16+). Dual-mode: native Neovim and VSCode-Neovim (`vim.g.vscode`).

## Architecture

`init.lua` requires `config.lazy`; `lua/plugins/` holds one lazy.nvim spec file per domain, auto-imported; `lazyvim.json` is the extras registry (`:LazyExtras`, editable by hand); `lazy-lock.json` is committed, updated through `:Lazy sync`.

LazyVim auto-loads exactly `config.options`, `config.keymaps`, `config.autocmds`. Any other module under `lua/config/` must be required explicitly — `config/vscode.lua` is, from `init.lua`, in VSCode mode only.

## Usage context

- Primary usage is **Cursor via the [vscode-neovim](https://marketplace.cursorapi.com/items/?itemName=asvetliakov.vscode-neovim) extension** — not the native terminal Nvim. Native Nvim in a terminal is used rarely. Debugging keymap/plugin issues should start from the `vim.g.vscode` branch of the config.
- Owner is not a Lua/Vim expert — prefer well-known, high-leverage plugins over hand-rolled config, and explain non-obvious Vim motions/tricks when introducing them rather than assuming familiarity.
- Intent is a lean, fluent editing setup, not a full IDE-in-Nvim. Default to LazyVim's extras and small, focused plugins already in `lua/plugins/`; avoid adding heavy/overlapping plugins unless they clearly earn their spot.

## Surround under Cursor

- `nvim-surround` owns `ys`/`cs`/`ds`/`S` in both modes and `flash.nvim` is disabled under `vim.g.vscode`, so `s` stays free for surround. `vim.g.vscode_surround_enable` is a VSCodeVim setting and does nothing here.
- the `lazyvim.plugins.extras.vscode` extra installs a default `cond` that allowlists plugins by name (`mini.surround`, not `kylechui/nvim-surround`). `enabled` and `cond` are separate lazy.nvim gates, so the `nvim-surround` spec carries `cond = true`.

## Conventions

- Formatting: stylua, 2-space indent, double quotes (`stylua.toml`). Run `stylua .` after editing Lua.
- One purposeful file per domain in `lua/plugins/` — no catch-all `plugins.lua`.
- Language/tooling support goes through LazyVim extras in `lazyvim.json`, not hand-rolled LSP setup.
- VSCode-only behavior is guarded by `vim.g.vscode` (plugin specs use `cond`/`enabled`, config uses `if vim.g.vscode`).
- No dead code: no commented-out blocks, no unused specs.
- `lazy-lock.json` is always committed together with plugin changes.

## Formatting/linting policy (oxc + prettier)

- **oxc** owns: js, jsx, ts, tsx, json, jsonc, css. conform runs the project's own `oxc-polish` (oxfmt, then our look), never bare `oxfmt`, which wipes the look; the oxlint LSP gives diagnostics. No `oxfmt.config.ts` above the file, no format.
- **prettier** owns the rest: graphql, markdown, mdx, yaml, html, scss, less.
- The per-filetype lists in `lua/plugins/formatting.lua` intentionally *replace* the extras' appended defaults to prevent double-formatting.

## External dependencies

- `tree-sitter-cli` and `stylua` come from the root `Brewfile`; nvim-treesitter's `main` branch needs the cli to compile parsers
- node via fnm — mason package installs
- Mason-managed: vtsls, tailwindcss-language-server, oxfmt (the extra's, unused), prettier, lua-language-server

## Verification

```sh
stylua --check .
nvim --headless "+lua print('ok')" +qa          # startup smoke test
nvim --headless "+Lazy! sync" +qa               # sync plugins + lockfile
nvim --headless -c "Lazy! load mason.nvim nvim-treesitter" -c "checkhealth lazy mason nvim-treesitter" -c "silent w! /tmp/health.txt" -c "qa!"
```
