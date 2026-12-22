// commit-ledger-record made | rewritten <amend|rebase> — git's post-commit and post-rewrite hooks (lefthook.yaml): a row for a new
// commit's session, and for each sha a rewrite moved, read from git's list on stdin. a commit typed by dima has no
// session, so a row only when it is owed
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  appendLedger,
  ledgerPath,
  readLedger,
  rowsOfRewrite,
} from './lib/commit-ledger.ts';

const [ , , event, kind = '' ] = process.argv;
const session = process.env.CLAUDE_CODE_SESSION_ID;

if (event === 'made') {
  const [ sha = '', tree = '' ] = spawnSync(
    'git',
    [ 'rev-parse', 'HEAD', 'HEAD^{tree}' ],
    { encoding: 'utf8' },
  ).stdout.split('\n');
  // the commit's test step left this when it stopped at its cap (script/test-commit.sh)
  const mark = join(dirname(ledgerPath()), 'owed-trees', tree);
  const isOwed = tree !== '' && existsSync(mark);
  if (sha)
    appendLedger([
      ...(session ? [ { event: 'made', session, sha } as const ] : []),
      ...(isOwed
        ? [ { event: 'owed', session: session ?? '-', sha } as const ]
        : []),
    ]);
  if (isOwed) rmSync(mark);
} else if (event === 'rewritten')
  appendLedger(rowsOfRewrite(kind, readFileSync(0, 'utf8'), readLedger()));
else {
  console.error('commit-ledger-record: name an event: made, rewritten <kind>');
  process.exit(2);
}
