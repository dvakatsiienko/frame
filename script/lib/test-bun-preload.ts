// bun runs this in each test file's own world before the file (bunfig.toml `[test]`): herdr's modules, and what the commit's cap reads
import { afterAll } from 'bun:test';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { plugin } from 'bun';

if (!process.env.X_TEST) {
  // without the runner a test writes its rows into the live logs, and leaves its fixtures behind
  console.error(
    'start tests with `bun run test [file…]`, never a bare `bun test`',
  );
  process.exit(2);
}

const root = join(import.meta.dirname, '../..');
const herdrMods = join(root, 'home/.config/herdr-app/mods');
// the commit step's running log (script/test-commit.sh): a file that started and never ended is what the cap cut
const { TEST_COMMIT_RUNNING: running, TEST_COMMIT_SLOW: slowList } =
  process.env;
const log = (...cells: (number | string)[]) => {
  if (running) appendFileSync(running, `${ cells.join('\t') }\n`);
};
// a file that passed that cap twice in a week: only bun sees which files a commit picks, so an empty file stands in for it here
const slow = new Set(
  slowList ? readFileSync(slowList, 'utf8').split('\n').filter(Boolean) : [],
);
const own = relative(root, Bun.main);
if (slow.has(own)) log('skip', own);
else {
  log('start', own, Math.floor(Date.now() / 1000));
  afterAll(() => log('end', own));
}

plugin({
  name: 'herdr',
  setup(build) {
    // herdr-mods:land copies a mod's `shared` files beside it, so its `./tab-loop.js` resolves there; a test reads the
    // tree before land, where the file sits only in `_shared` (herdr/docs/adr/0002)
    build.onResolve({ filter: /^\.\// }, ({ importer, path }) => {
      if (
        !importer.startsWith(herdrMods) ||
        existsSync(join(dirname(importer), path))
      )
        return undefined;
      const shared = join(herdrMods, '_shared', path.slice(2));

      return existsSync(shared) ? { path: shared } : undefined;
    });

    if (slow.has(own))
      build.onLoad({ filter: /\.(?:test|spec)\.[cm]?[jt]sx?$/ }, ({ path }) =>
        path === Bun.main
          ? {
              contents:
                "import { test } from 'bun:test'; test.skip('left out');",
              loader: 'ts',
            }
          : undefined,
      );

    // only herdr has these, no package here does; a test mocks them, an unmocked one throws
    for (const name of [ 'gpui-base', 'gpui-kit', 'herdr' ])
      build.module(name, () => {
        throw new Error(`${ name } exists only inside herdr: mock it`);
      });
  },
});
