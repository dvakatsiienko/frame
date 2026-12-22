// commit-ledger-record making | made | rewritten <amend|rebase> — git's commit-msg, post-commit and post-rewrite hooks (lefthook.yaml): a
// row for a new commit's session, and for each sha a rewrite moved, read from git's list on stdin. a commit typed by dima has no
// session, so a row only when it is owed. git tells post-commit no sha, and a peer's commit may be HEAD by then: `making` marks the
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
  const ledger = readLedger();
  const recent = git('log', '-20', '--format=%H %T')
    .split('\n')
    .map((line) => line.split(' '));

  for (const [ at, [ sha = '', tree = '' ]] of recent.entries()) {
    const made = join(marks('made'), tree);
    const isMarked = existsSync(made);
    // HEAD with no mark skipped its commit-msg hook, so the session at hand made it
    if (!sha || !(isMarked || (at === 0 && !ledger.has(sha)))) continue;
    const owner = isMarked ? readFileSync(made, 'utf8') : (session ?? '');
    // the commit's test step left this when it stopped at its cap (script/test-commit.sh)
    const owed = join(marks('owed'), tree);
    const isOwed = existsSync(owed);
    appendLedger([
      ...(owner ? [ { event: 'made', session: owner, sha } as const ] : []),
      ...(isOwed
        ? [ { event: 'owed', session: owner || '-', sha } as const ]
        : []),
    ]);
    rmSync(made, { force: true });
    rmSync(owed, { force: true });
  }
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
