// test-bun [bun test flags] [part of a test file's path…] — the one door of a run of our tests: every file, or those a part names.
// what a child must inherit is set before bun starts, since a later `process.env` write can miss a spawned child
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { testFiles } from './lib/test-files.ts';
import { setup } from './lib/test-temp-dir.ts';

const root = join(import.meta.dirname, '..');
// these flags take the next word as their value
const PAIRED = new Set([ '-t', '--test-name-pattern', '--seed', '--reporter' ]);

const flags: string[] = [];
const parts: string[] = [];
const args = process.argv.slice(2);

for (let i = 0; i < args.length; i += 1) {
  const arg = args[ i ] ?? '';
  if (PAIRED.has(arg)) {
    flags.push(arg, args[ i + 1 ] ?? '');
    i += 1;
  } else if (arg.startsWith('-')) flags.push(arg);
  else parts.push(arg.replace(/^\.\//, ''));
}
const all = testFiles(root);
const unknown = parts.filter(
  (part) => !all.some((file) => join(root, file).includes(part)),
);
if (unknown.length) {
  console.error(`test-bun: no test file has ${ unknown.join(', ') } in its path`);
  process.exit(2);
}
const files = parts.length
  ? all.filter((file) => parts.some((part) => join(root, file).includes(part)))
  : all;

// how long each file took in the last whole run: the slowest start first, 47 s to 41 on a whole run. none yet fails nothing
const state =
  process.env.X_STATE ?? join(process.env.HOME ?? homedir(), '.local/state/x');
mkdirSync(state, { recursive: true });
const isWhole = !flags.length && !parts.length;

const removeTempDir = setup();
const list = join(process.env.TMPDIR ?? '', 'files');
// bun skips a folder that opens with a dot unless its file is named
writeFileSync(list, files.map((file) => `./${ file }\n`).join(''));

const run = Bun.spawn(
  [
    'bun',
    'test',
    `--files-from=${ list }`,
    '--isolate',
    '--parallel',
    // the 5 s default false-redded commits and pushes at high load
    '--timeout=30000',
    `--timings=${ join(state, 'bun-test-timings.json') }`,
    ...(isWhole ? [ '--update-timings' ] : []),
    ...flags,
  ],
  {
    cwd: root,
    env: {
      ...process.env,
      // bun test's own clock is UTC while a child's is the Mac's: between midnight and two the two sit on different days
      TZ:     process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      X_TEST: '1',
    },
    stdio: [ 'inherit', 'inherit', 'inherit' ],
  },
);

for (const signal of [ 'SIGINT', 'SIGTERM', 'SIGHUP' ] as const)
  process.on(signal, () => run.kill(signal));
await run.exited;
removeTempDir();
process.exit(run.exitCode ?? 1);
