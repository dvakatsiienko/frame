// commit-ledger-record made | rewritten <amend|rebase> — git's post-commit and post-rewrite hooks (lefthook.yaml): a row for a new
// commit's session, and for each sha a rewrite moved, read from git's list on stdin. a commit typed by dima has no session and no row
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import {
  appendLedger,
  readLedger,
  rowsOfRewrite,
} from './lib/commit-ledger.ts';

const [ , , event, kind = '' ] = process.argv;
const session = process.env.CLAUDE_CODE_SESSION_ID;

if (event === 'made') {
  const sha = spawnSync('git', [ 'rev-parse', 'HEAD' ], {
    encoding: 'utf8',
  }).stdout.trim();
  if (session && sha) appendLedger([{ event: 'made', session, sha }]);
} else if (event === 'rewritten')
  appendLedger(rowsOfRewrite(kind, readFileSync(0, 'utf8'), readLedger()));
else {
  console.error('commit-ledger-record: name an event: made, rewritten <kind>');
  process.exit(2);
}
