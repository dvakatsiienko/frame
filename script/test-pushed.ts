// test-pushed — the push's one look at tests (FRM-780), read from git's own pre-push lines. a finished piece ran the suites and GitHub
// runs them all, so no suite starts here: pushed commits that carry code, or prose a test reads, and sit in no green piece get one printed line, never a refusal.
// the one exception is the cc mods' own runner, which GitHub has not: a mod those commits touch runs alone, unless a green read its
// bytes, and a red stops the push. exit 0 to push, else the exit of what went red
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { readLedger } from './lib/commit-ledger.ts';
import { modsAt, pathsByCommit, withoutProse } from './lib/commit-paths.ts';
import { turboAt } from './lib/piece-suites.ts';

// a hook may export GIT_DIR and friends: a mod test's fixture git must never write this repo
for (const name of git('rev-parse', '--local-env-vars').split('\n'))
  delete process.env[ name ];

const root = git('rev-parse', '--show-toplevel');
const ledger = readLedger();
const unproven = new Set<string>();
let red = 0;

for (const line of readFileSync(0, 'utf8').split('\n')) {
  // git's order: local ref, local sha, remote ref, remote sha
  const [ , pushed = '', ref = '', remote = '' ] = line.split(' ');
  if (!ref) continue;
  // a delete's zero sha is ignored as missing, so nothing waits
  const waiting = git(
    'rev-list',
    '--ignore-missing',
    pushed,
    '--not',
    '--remotes=origin',
    ...(/^0*$/.test(remote) ? [] : [ remote ]),
  )
    .split('\n')
    .filter((sha) => sha && !ledger.get(sha)?.isProven);
  if (!waiting.length) continue;
  // a branch older than turbo.json names no task that reads prose
  const turbo = git('ls-tree', pushed, 'turbo.json')
    ? turboAt(pushed)
    : { tasks: {} };
  const paths = [ ...pathsByCommit(waiting) ].flatMap(([ sha, changed ]) => {
    const code = withoutProse(root, turbo, changed);
    if (code.length) unproven.add(sha);

    return code;
  });
  const mods = modsAt(pushed, paths);
  if (mods.length)
    red ||=
      spawnSync('bun', [ 'run', 'mods:test', '--at', pushed, ...mods ], {
        cwd:   root,
        stdio: [ 'ignore', 'inherit', 'inherit' ],
      }).status ?? 1;
}

const [ newest ] = unproven;
if (newest)
  console.log(
    `test-pushed: ${ unproven.size } pushed ${ unproven.size === 1 ? 'commit has' : 'commits have' } no green piece, the newest ${ newest.slice(0, 8) }: GitHub tests first; a finished piece runs bun run test:piece`,
  );
if (red) console.error('test-pushed: a cc mod is red, nothing was pushed');
process.exit(red);

function git(...args: string[]) {
  const { status, stderr, stdout } = spawnSync('git', args, {
    encoding:  'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (status !== 0) {
    console.error(`test-pushed: git ${ args[ 0 ] }: ${ stderr.trim() }`);
    process.exit(2);
  }

  return stdout.trim();
}
