// one push task's tests, on bun: a task runs the test files its package.json script names, `gate:test-rest` every other file
// (script/lib/turbo-tasks.ts); the run takes an empty HOME and CI=1 itself, so a run by hand stores no green this mac's own
// files made, and it refuses with a version turbo keys on unset (FRM-740)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { testFiles } from './lib/test-files.ts';
import { filesOf, REST, testTasks } from './lib/turbo-tasks.ts';

const KEYS = [
  'X_TURBO_GIT',
  'X_TURBO_GO',
  'X_TURBO_BUN',
  'X_TURBO_NODE',
  'X_TURBO_CLAUDE',
] as const;

const task = process.argv[ 2 ];
const unset = KEYS.filter((key) => !process.env[ key ]);
if (unset.length) {
  console.error(
    `turbo-test: ${ unset.join(', ') } unset; run through \`bun run turbo\`, which keys the cache on them`,
  );
  process.exit(2);
}
const root = process.cwd();
const tasks = testTasks(root);
if (!task || (task !== REST && !tasks.has(task))) {
  console.error(
    `turbo-test: name a task: ${ [ ...tasks.keys(), REST ].join(', ') }`,
  );
  process.exit(2);
}
const held = [ ...tasks ]
  .filter(([ name ]) => task === REST || name === task)
  .flatMap(([ , globs ]) => filesOf(globs, root));
const files =
  task === REST ? testFiles(root).filter((f) => !held.includes(f)) : held;
// no file would hand the runner none, the whole suite stored under this task's narrow inputs
if (!files.length) {
  console.error(
    `turbo-test: ${ task } names no test file; fix its globs in package.json`,
  );
  process.exit(2);
}
const home = mkdtempSync(join(tmpdir(), 'turbo-test-home.'));
const { TURBO_TEST_REPORT: report } = process.env;
const run = Bun.spawnSync(
  [
    'bun',
    join(root, 'script/test-bun.ts'),
    // the proof's counts (script/turbo-proof.ts); a turbo run's strict env never carries it
    ...(report
      ? [ '--reporter=junit', `--reporter-outfile=${ report }` ]
      : [ '--dots' ]),
    // whole paths: the runner reads a part of one, and `script/` is a part of `_clio/script` too
    ...files.map((f) => join(root, f)),
  ],
  {
    env:   { ...process.env, CI: '1', HOME: home },
    stdio: [ 'inherit', 'inherit', 'inherit' ],
  },
);
// go's module cache in the empty home is read-only, and rm needs its dirs writable
Bun.spawnSync([ 'chmod', '-R', 'u+w', home ]);
rmSync(home, { force: true, recursive: true });
process.exit(run.exitCode ?? 1);
