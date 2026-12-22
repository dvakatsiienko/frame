// bun runs this in each test file's own world before the file (bunfig.toml `[test]`): herdr's modules, and what the commit's cap reads
import { afterAll } from 'bun:test';
import { appendFileSync, existsSync } from 'node:fs';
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

    // only herdr has these, no package here does; a test mocks them, an unmocked one throws
    for (const name of [ 'gpui-base', 'gpui-kit', 'herdr' ])
      build.module(name, () => {
        throw new Error(`${ name } exists only inside herdr: mock it`);
      });
  },
});

// the commit step's running log (script/test-commit.sh): a file that started and never ended is what the cap cut
const log = process.env.TEST_COMMIT_RUNNING;
if (log) {
  const file = relative(root, Bun.main);
  const write = (line: string) => appendFileSync(log, `${ line }\n`);
  write(`start\t${ file }\t${ Math.floor(Date.now() / 1000) }`);
  afterAll(() => write(`end\t${ file }`));
}
