// commit-ledger-record making | made | rewritten <amend|rebase> — git's commit-msg, post-commit and post-rewrite hooks (lefthook.yaml): a
// row for a new commit's session, and for each sha a rewrite moved, read from git's list on stdin. a commit typed by dima has no
// session, so its row names nobody. git tells post-commit no sha, and a peer's commit may be HEAD by then: `making` marks the
// commit's tree with its session first, and `made` gives each marked commit its own row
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
    .filter(([ , tree = '' ]) => tree && existsSync(join(marks('made'), tree)));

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
else {
  console.error(
    'commit-ledger-record: name an event: making, made, rewritten <kind>',
  );
  process.exit(2);
}

// a file named by a commit's tree, since its sha does not exist yet
function marks(kind: 'made' | 'owed') {
  return join(dirname(ledgerPath()), `${ kind }-trees`);
}

function git(...args: string[]) {
  return spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();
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
