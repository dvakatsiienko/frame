// commit-ledger-record making | made | rewritten <amend|rebase> | green <sha> — git's commit-msg, post-commit and post-rewrite hooks (lefthook.yaml): a
// row for a new commit's session, and for each sha a rewrite moved, read from git's list on stdin. a commit typed by dima has no
// session, so its row names nobody. git tells post-commit no sha, and a peer's commit may be HEAD by then: `making` marks the
// commit's tree with its session first, and `made` gives each marked commit its own row.
// green: `x lane push --wait-ci` on a head GitHub proved, so what that head holds owes nothing, bar a commit whose
// suite only this mac runs
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import {
  appendLedger,
  ledgerPath,
  readLedger,
  rowsOfRewrite,
} from './lib/commit-ledger.ts';
import { pathsByCommit } from './lib/commit-paths.ts';
import {
  MAC_ONLY_SUITE,
  modsReached,
  suitesReached,
  turboAt,
} from './lib/piece-suites.ts';

const [ , , event, kind = '' ] = process.argv;
const session = process.env.CLAUDE_CODE_SESSION_ID;

if (event === 'making') {
  const tree = git('write-tree');
  if (tree) {
    mkdirSync(marks('made'), { recursive: true });
    writeFileSync(join(marks('made'), tree), session ?? '');
  }
} else if (event === 'made') {
  const marked = git('log', '-20', '--format=%H %T')
    .split('\n')
    .map((line) => line.split(' '))
    // two commits can hold one tree (a change undone by hand): the mark is the newest one's
    .filter(
      ([ , tree = '' ], at, all) =>
        all.findIndex(([ , other ]) => other === tree) === at &&
        existsSync(join(marks('made'), tree)),
    );

  for (const [ sha = '', tree = '' ] of marked) {
    record(sha, tree, readFileSync(join(marks('made'), tree), 'utf8'));
    rmSync(join(marks('made'), tree), { force: true });
  }
  const [ head = '', tree = '' ] = git('log', '-1', '--format=%H %T').split(' ');
  // no mark and no row: this commit skipped its commit-msg hook, so the session at hand made it
  if (!marked.length && head && !readLedger().has(head))
    record(head, tree, session);
} else if (event === 'rewritten')
  appendLedger(rowsOfRewrite(kind, readFileSync(0, 'utf8'), readLedger()));
else if (event === 'green' && kind) {
  const ledger = readLedger();
  const turbo = turboAt(kind);
  const cleared = git('rev-list', kind)
    .split('\n')
    .filter((sha) => ledger.get(sha)?.isOwed && !ledger.get(sha)?.isProven)
    // the cc mods' own runner has no GitHub job either
    .filter((sha) => {
      const paths = pathsByCommit([ sha ]).get(sha) ?? [];

      return (
        !suitesReached(turbo, paths).includes(MAC_ONLY_SUITE) &&
        !modsReached(paths).length
      );
    });
  appendLedger(cleared.map((sha) => ({ event: 'proven', session: '-', sha })));
  console.log(`${ cleared.length } owed commits cleared`);
} else {
  console.error(
    'commit-ledger-record: name an event: making, made, rewritten <kind>, green <sha>',
  );
  process.exit(2);
}

// a file named by a commit's tree, since its sha does not exist yet
function marks(kind: 'made' | 'owed') {
  return join(dirname(ledgerPath()), `${ kind }-trees`);
}

function git(...args: string[]) {
  return spawnSync('git', args, {
    encoding:  'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }).stdout.trim();
}

// a commit with no session still gets its row, so no later hook takes it for its own
function record(sha: string, tree: string, owner = '') {
  // the commit's test step left this when it stopped at its cap (script/test-commit.sh)
  const owed = join(marks('owed'), tree);
  appendLedger([
    { event: 'made', session: owner || '-', sha },
    ...(existsSync(owed)
      ? [ { event: 'owed', session: owner || '-', sha } as const ]
      : []),
  ]);
  rmSync(owed, { force: true });
}
