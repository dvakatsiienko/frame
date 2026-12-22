# logos — a product's own mark, fetched into the app that shows it

a product logo (vite, linear, cursor, chrome — a readme stack row, an app's icon column) is the
brand's official file, fetched: the same file every run, fresh on every refresh. a mark drawn in
our own style happens only when dima asks for one.

## the store

a mark lives in the app that shows it, in that app's own logo folder (chords: `src/logos/`, speak: `src/marks/`); there is no shared store. a new app gets its folder on its first logo.

## fetch

```sh
bun ~/frame/home/.claude/plugin-x/skills/art-kit/scripts/logo.ts <name> [--dark] [--wordmark] [--mono] --store <dir>
bun ~/frame/home/.claude/plugin-x/skills/art-kit/scripts/logo.ts --app <bundle id> [--size <px>] --store <dir>
bun ~/frame/home/.claude/plugin-x/skills/art-kit/scripts/logo.ts --refresh --store <dir>
```

- `--store` names the app's logo folder. a write adds its `logos.json` entry and runs the `build.ts` beside the folder, when there is one.
- svgl first: color, light/dark, wordmarks, ~670 products. then simple-icons: one color, ~3,400
  brands. `<name>` is svgl's title (`chrome`, `next.js`, `claude ai`) or a simple-icons slug
  (`nextdotjs`).
- a stderr line says when svgl matched a different title than the name asked — «calendar» is
  google calendar there, not apple's. read it before keeping the mark.
- `--dark` adds the dark-background file, and writes nothing when svgl ships one file for both.
- `--mono` skips svgl: a one-color mark. `build.ts` draws it black for light and white for dark,
  since an `<img>` draws `currentColor` black and the mark vanishes on a dark page.
- `--app <bundle id>` — an installed mac app's own icon as a png (32 px for a 16 px slot), for the
  apps neither catalogue carries (cleanshot, finder, wispr flow). machine-local: `--refresh` prints
  `✗` once the app is gone from this mac.
- `--refresh` re-fetches every entry: `=` same, `~` changed, `+` new, `✗` gone. a `~` is a rebrand,
  so look at it before the commit.

## use

- an app shows a mark as an inline data url, so no page waits on a file request (chords' daemon holds its server during `/api/stats`, and a fetched file drew blank); its `logos.ts` is the pattern.
- a mark with a light and a dark file: render both and let the app's theme css show one.
- a repo that lints `.svg` excludes the app's logo folder in the same commit.
- a TSX component is wanted only when a mark takes `currentColor` or a `size` prop:
  `bunx @svgr/cli@8.1.0 --typescript --no-svgo --out-dir <dir> -- <logo folder>`. `--no-svgo`
  keeps the `viewBox`; strip the `fill` / `fill-opacity` declarations from svgl's `style` first
  (display-p3 fallbacks become duplicate `fill` keys and tsc fails).

**done when** every mark in the job came from `logo.ts` into the app's own folder, the app renders it, and the reply names each mark's source (svgl, simple-icons, or `--app`).
