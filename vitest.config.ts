import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig } from 'vitest/config';

import { SkipSlowSequencer } from './script/lib/vitest-skip-slow.ts';

const herdrMods = join(import.meta.dirname, 'home/.config/herdr-app/mods');

// herdr-mods:land copies a mod's `shared` files beside it, so its `./tab-loop.js` resolves there; a test reads the
// tree before land, where the file sits only in `_shared` (herdr/docs/adr/0002)
const herdrShared = {
  name: 'herdr-shared',
  resolveId(source: string, importer: string | undefined) {
    if (!importer?.startsWith(herdrMods) || !source.startsWith('./'))
      return null;
    if (existsSync(join(dirname(importer), source))) return null;
    const shared = join(herdrMods, '_shared', source.slice(2));

    return existsSync(shared) ? shared : null;
  },
};

// herdr gives its mods these modules, and no package here has them. vitest counts a test with an import it can't resolve as
// related to every file, so 48 herdr tests ran in each commit of any code (FRM-741); a test mocks them, an unmocked one throws
const HERDR_MODULES = new Set([ 'gpui-base', 'gpui-kit', 'herdr' ]);
const HERDR_MODULE = '\0herdr-module:';
const herdrModules = {
  load: (id: string) =>
    id.startsWith(HERDR_MODULE)
      ? `throw new Error("${ id.slice(HERDR_MODULE.length) } exists only inside herdr: mock it")`
      : null,
  name:      'herdr-modules',
  resolveId: (source: string) =>
    HERDR_MODULES.has(source) ? HERDR_MODULE + source : null,
};

// a bg codie's worktree under .claude/worktrees carries a full copy of the tests;
// without this exclude every count doubles (measured 2026-09-03: 166 = 2 × 83)
// cc mods (plugin-x/mods/<mod>) import the engine-only `claude-code/testing`; `bun run mods:test` runs them — the scripts beside them stay vitest's
export default defineConfig({
  plugins: [ herdrShared, herdrModules ],
  test:    {
    // in every worker's start env, so a bun spawn that drops a later process.env write still carries it to x (FRM-148)
    env:     { X_TEST: '1' },
    exclude: [
      '**/node_modules/**',
      '.claude/worktrees/**',
      // gitignored lane scratch: 210 red files there turned a whole main-checkout run red, ~18 % of its cpu (FRM-537, 2026-12-09)
      '.scratch/**',
      '**/plugin-x/mods/*/**',
      // `cc` is a symlink to home/.claude: through it its 17 tests ran twice (332 listed → 315, 2026-10-08)
      'cc/**',
      // links to plugin-x's own skills: through them 9 tests of the herdr skill ran twice
      'home/.claude/x-plugin-duet/**',
      // its own pnpm root with its own deps: `pnpm -C _clio/blueprints/excalidraw test`
      '_clio/blueprints/excalidraw/**',
    ],
    globalSetup: './script/lib/test-temp-dir.ts',
    ...(process.env.TEST_COMMIT_SLOW && {
      sequence: { sequencer: SkipSlowSequencer },
    }),
    // the 5 s default false-redded commits and pushes at high load, clio-watch and index-run most
    testTimeout: 30_000,
  },
});
