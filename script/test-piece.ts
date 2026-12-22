// test-piece [--session <id>] — a finished piece's suites, once (FRM-780): this session's commits no green piece holds yet, the suites
// their changes reach, whole, on the newest of them in a clean clone, through the gate queue's long turn. green marks those commits
// proven, and only those: a peer's commit in the same tree stays its own session's to prove. a red, a kill or a queue that never came
// marks nothing, and a suite that passed replays from turbo's cache at the next run.
// exit 0 green or nothing to prove, 2 a wrong call or commits this HEAD does not hold, else the exit of what went red
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { appendLedger, readLedger } from './lib/commit-ledger.ts';
import { modsAt, pathsByCommit, withoutProse } from './lib/commit-paths.ts';
import { suitesReached, turboAt } from './lib/piece-suites.ts';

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
const elsewhere = git('rev-list', '--branches', '--not', 'HEAD')
  .split('\n')
  .filter((sha) => {
    const commit = ledger.get(sha);

    return commit?.owners.has(session) && !commit.isProven;
  });
if (elsewhere.length)
  console.log(
    `test-piece: ${ elsewhere.length } more unproven commits of this session sit on another branch, the newest ${ elsewhere[ 0 ]?.slice(0, 8) }; run it from there`,
  );
nameUnowned();
if (!newest || !oldest) {
  const isKnown = [ ...ledger.values() ].some(({ owners }) =>
    owners.has(session),
  );
  // a cleared thread has a new session id, and its commits stay under the old one
  if (!isKnown) nameOtherSessions();
  if (!isKnown || elsewhere.length) process.exit(2);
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

const owed = mine.filter((sha) => ledger.get(sha)?.isOwed);
// a memory test may be what an owed commit's cap cut, so its prose counts
const turbo = turboAt(tested);
const changed = pathsByCommit(mine);
const paths = [
  ...new Set([
    ...owed.flatMap((sha) => changed.get(sha) ?? []),
    ...withoutProse(root, turbo, [ ...changed.values() ].flat()),
  ]),
];
const suites = suitesReached(turbo, paths);
const mods = modsAt(tested, paths);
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

function nameOtherSessions() {
  const waiting = new Map<string, number>();

  for (const sha of history) {
    const commit = ledger.get(sha);
    if (commit && !commit.isProven)
      for (const owner of commit.owners)
        waiting.set(owner, (waiting.get(owner) ?? 0) + 1);
  }
  console.error(
    [
      `test-piece: no commit of session ${ session } is on record, nothing is proven. after a /clear they sit under the old id; unproven here:`,
      ...[ ...waiting ].map(
        ([ owner, count ]) => `  --session ${ owner } (${ count } commits)`,
      ),
    ].join('\n'),
  );
}

// a commit with no session on record (dima's own, one made before the hooks) is nobody's piece: said, never skipped in silence
function nameUnowned() {
  // the unpushed ones too: a commit whose mark was lost may sit below every one on record
  const lines = [
    ...(oldest ? [[ `${ oldest }..HEAD` ]] : []),
    [ 'HEAD', '--not', '--remotes=origin' ],
  ].flatMap((range) => git('log', '--format=%H %s', ...range).split('\n'));
  const unowned = [ ...new Set(lines) ].filter((line) => {
    const commit = ledger.get(line.slice(0, 40));

    return line && !commit?.owners.size && !commit?.isProven;
  });
  if (unowned.length)
    console.log(
      `test-piece: ${ unowned.length } commits here have no session on record, so no piece proves them; GitHub does:\n${ unowned.map((line) => `  ${ line.slice(0, 8) } ${ line.slice(41) }`).join('\n') }`,
    );
}
