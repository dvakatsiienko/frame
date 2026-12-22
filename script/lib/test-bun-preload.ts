// bun runs this in each test file's own world before the file (bunfig.toml `[test]`): herdr's modules, and what the commit's cap reads
import { afterAll } from 'bun:test';
import { appendFileSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { plugin } from 'bun';

import { herdrShared } from './test-files.ts';

if (!process.env.X_TEST) {
  // without the runner a test writes its rows into the live logs, and leaves its fixtures behind
  console.error(
    'start tests with `bun run test [file…]`, never a bare `bun test`',
  );
  process.exit(2);
}

const root = join(import.meta.dirname, '../..');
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

// a run of one file has no worker to miss: a test that ends the process at 0 would read as a pass, its later tests never run
const { exit } = process;
process.exit = (code) => {
  console.error(`a test called process.exit(${ code ?? '' }) in ${ own }`);

  return exit.call(process, 1);
};

plugin({
  name: 'herdr',
  setup(build) {
    build.onResolve({ filter: /^\.\// }, ({ importer, path }) => {
      const shared = herdrShared(root, importer, path);

      return shared ? { path: shared } : undefined;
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
