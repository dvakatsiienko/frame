---
paths:
  - "script/**"
  - "**/*.ts"
  - "**/*.tsx"
  - "ox*.config.ts"
  - "tsconfig*.json"
  - "**/package.json"
  - "bunfig.toml"
  - "lefthook.yaml"
  - "Brewfile"
---
# frame scripts, toolchain and hooks

- **`script/lib/manifest.ts`** decides the link set, `frame-link.ts` acts on it and refuses to clobber a real file; never run the manifest directly. `bun run frame:link apply` never prunes a dangling old symlink after a rename.
- **`macos-setup.ts`** runs `brew bundle` against the root `Brewfile`, the macOS defaults this repo owns, `duti` bindings, vim-plug. Packages live in the `Brewfile`, never in the script.
- **scripts are `.ts`, run by bun directly** — no `tsx`, no build; `erasableSyntaxOnly` bans syntax that needs compiling.
- **`oxfmt.config.ts` takes no `!` pattern**: `oxc-polish` reads one as «every other file» and polishes nothing; a folder with its own `package.json` is its own home, so the root's patterns stop there and it carries its own `oxfmt.config.ts`.
- **`bun run toolchain:sync`** after any `fnm install` or bun bump: it writes `.node-version` (major), `packageManager` and `engines` in frame + bytes; renovate is told off those pins.
- **a new script lives with the feature it serves**, its `package.json` key beside the others; `script/` and `script/lib/` take no new file, and the commit says so.
- **the commit hook writes nothing**: `oxc-polish --check` and `oxlint` read the staged files, typecheck and test run on a private copy holding only the commit (`script/index-run.sh`), `frame-link` runs at push.
- **a frame script that spends money is tested from a copy with its spender stubbed** — a test never reaches the real paid api (FRM-352). guard: none

<!--
why here: moved out of frame AGENTS.md in the 2026-10-11 sweep; a frame rule loads on a read, `cat` or edit of a matching file, measured from a session started in _clio/ too (canary, sonnet, 2026-10-11).
-->
