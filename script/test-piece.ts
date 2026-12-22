// test-piece [--session <id>] — a finished piece's suites, once (FRM-780): this session's commits no green piece holds yet, the suites
// their changes reach, whole, on the newest of them in a clean clone, through the gate queue's long turn. green marks those commits
// proven, and only those: a peer's commit in the same tree stays its own session's to prove. a red, a kill or a queue that never came
// marks nothing, and a suite that passed replays from turbo's cache at the next run.
// exit 0 green or nothing to prove, 2 a wrong call, else the exit of what went red
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { appendLedger, readLedger } from './lib/commit-ledger.ts';
import { modsReached, suitesReached } from './lib/piece-suites.ts';

const { values } = parseArgs({ options: { session: { type: 'string' } } });
const session = values.session ?? process.env.CLAUDE_CODE_SESSION_ID;
if (!session) {
  console.error(
    'test-piece: no session to read commits for; name one: bun run test:piece --session <id>',
  );
  process.exit(2);
}

const root = git('rev-parse', '--show-toplevel');
const ledger = readLedger();
const history = git('rev-list', '--topo-order', 'HEAD').split('\n');
const mine = history.filter((sha) => {
  const commit = ledger.get(sha);

  return commit?.owners.has(session) && !commit.isProven;
});
const [ newest ] = mine;
const oldest = mine.at(-1);
if (!newest || !oldest) {
  console.log(
    'test-piece: every commit of this session is proven, 0 suites run',
  );
  process.exit(0);
}

// the newest holds the others, unless a merge brought one in from the side: then only HEAD holds them all
const above = new Set(git('rev-list', newest).split('\n'));
const tested = mine.every((sha) => above.has(sha))
  ? newest
  : (history[ 0 ] ?? '');
nameUnowned();

const owed = mine.filter((sha) => ledger.get(sha)?.isOwed);
// a memory test may be what an owed commit's cap cut, so its prose counts
const paths = [
  ...new Set([
    ...owed.flatMap(pathsOf),
    ...withoutProse(mine.flatMap(pathsOf)),
  ]),
];
const suites = suitesReached(root, paths);
const mods = modsReached(paths).filter((mod) =>
  isInTree(`home/.claude/plugin-x/mods/${ mod }/.claude-plugin`),
);
console.log(
  `test-piece: ${ mine.length } commits, ${ owed.length } of them owed, tested at ${ tested.slice(0, 8) }: ${ [ ...suites, ...mods.map((mod) => `mods:test ${ mod }`) ].join(', ') || 'no suite, only prose changed' }`,
);

if (suites.length)
  run(join(root, 'script/gate-queue.sh'), [
    '--long',
    join(root, 'script/suites-in-clean-clone.sh'),
    tested,
    ...suites,
  ]);
// this runner takes the long turn itself, and only for a mod whose bytes no green read
if (mods.length) run('bun', [ 'run', 'mods:test', '--at', tested, ...mods ]);
appendLedger(mine.map((sha) => ({ event: 'proven', session, sha })));
console.log(`test-piece: green, ${ mine.length } commits proven`);

function run(command: string, args: string[]) {
  const { status } = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (status === 0) return;
  console.error(
    `test-piece: red or stopped (exit ${ status ?? 'by a signal' }), nothing is proven`,
  );
  process.exit(status ?? 1);
}

function git(...args: string[]) {
  const { status, stderr, stdout } = spawnSync('git', args, {
    encoding:  'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (status !== 0) {
    console.error(`test-piece: git ${ args[ 0 ] }: ${ stderr.trim() }`);
    process.exit(2);
  }

  return stdout.trim();
}

// both ends of a rename, so a moved file still reaches what read its old path
function pathsOf(sha: string) {
  return git(
    '-c',
    'core.quotePath=false',
    'diff-tree',
    '-r',
    '-m',
    '--root',
    '--no-commit-id',
    '--name-only',
    '--no-renames',
    sha,
  )
    .split('\n')
    .filter(Boolean);
}

// prose, the pocket and memory reach no suite, as at the push: the commit ran the tests that read memory
function withoutProse(changed: readonly string[]) {
  const { status, stdout } = spawnSync(
    'bash',
    [
      '-c',
      '. "$0"; for path; do is_memory_path "$path" || printf "%s\\n" "$path"; done',
      join(root, 'script/lib/memory-only.sh'),
      ...changed,
    ],
    { encoding: 'utf8' },
  );
  if (status !== 0) return [ ...changed ];

  return stdout.split('\n').filter((path) => path && !path.endsWith('.md'));
}

function isInTree(path: string) {
  return spawnSync('git', [ 'cat-file', '-e', `${ tested }:${ path }` ]).status === 0;
}

// a commit the ledger does not hold belongs to nobody's piece: said, never skipped in silence
function nameUnowned() {
  const unowned = git('log', '--format=%H %s', `${ oldest }..${ tested }`)
    .split('\n')
    .filter((line) => line && !ledger.has(line.slice(0, 40)));
  if (unowned.length)
    console.log(
      `test-piece: ${ unowned.length } commits here have no session on record, so no piece proves them; GitHub does:\n${ unowned.map((line) => `  ${ line.slice(0, 8) } ${ line.slice(41) }`).join('\n') }`,
    );
}
