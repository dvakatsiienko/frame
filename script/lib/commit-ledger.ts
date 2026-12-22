// which session made each commit and what its tests still owe (FRM-780): one append-only file in x's state dir, a row an event,
// `<time> <sha> <event> <session>`. git's hooks write `made`, `moved` and `owed` (its
// tests stopped at the commit's cap), a green piece writes `proven`. no commit carries its session
// in git's history, on dima's word, so this file is the one place that knows
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// a commit moved to a new sha with nobody behind the old one: whoever ran the rebase does not own it
const NOBODY = '-';

export function ledgerPath() {
  return join(
    process.env.X_STATE ?? join(homedir(), '.local/state/x'),
    'commit-ledger.tsv',
  );
}

export function readLedger(path = ledgerPath()) {
  return commitsOf(existsSync(path) ? readFileSync(path, 'utf8') : '');
}

// one write of whole lines, so two sessions' rows never mix
export function appendLedger(rows: readonly Row[], path = ledgerPath()) {
  if (!rows.length) return;
  mkdirSync(join(path, '..'), { recursive: true });
  const at = new Date().toISOString();
  appendFileSync(
    path,
    rows
      .map(({ event, session, sha }) => `${ at }\t${ sha }\t${ event }\t${ session }\n`)
      .join(''),
  );
}

export function commitsOf(text: string) {
  const commits = new Map<string, Commit>();
  const moved = new Set<string>();

  for (const line of text.split('\n')) {
    const [ , sha, event, session ] = line.split('\t');
    if (!sha || !session) continue;
    const commit = commits.get(sha) ?? {
      isOwed:   false,
      isProven: false,
      owners:   new Set(),
    };
    commits.set(sha, commit);
    // the hook that ran at the move named the session that typed the rebase; the old commits' owners take its place
    if (event === 'moved' && !moved.has(sha)) {
      moved.add(sha);
      commit.owners.clear();
    }
    if (event === 'proven') commit.isProven = true;
    else if (event === 'owed') commit.isOwed = true;
    else if (session !== NOBODY) commit.owners.add(session);
  }

  return commits;
}

// git's own list of a rewrite, `<old> <new>` a line. an amend keeps the old owner beside the one who amended; a rebase or a squash
// hands the new sha to every old owner alone
export function rowsOfRewrite(
  kind: string,
  pairs: string,
  commits: ReadonlyMap<string, Commit>,
): Row[] {
  return pairs
    .split('\n')
    .map((line) => line.split(' '))
    .flatMap(([ old = '', sha = '' ]) => {
      if (!sha) return [];
      const was = commits.get(old);
      const owners = [ ...(was?.owners ?? []) ];
      const event = kind === 'amend' ? 'made' : 'moved';
      const heirs = owners.length || kind === 'amend' ? owners : [ NOBODY ];
      const rows = heirs.map((session): Row => ({ event, session, sha }));

      // what the old commit still owed, the new one owes
      return was?.isOwed && !was.isProven
        ? [ ...rows, { event: 'owed', session: NOBODY, sha }]
        : rows;
    });
}

export type Commit = {
  isOwed:   boolean;
  isProven: boolean;
  owners:   Set<string>;
};
export type Row = {
  event:   'made' | 'moved' | 'owed' | 'proven';
  session: string;
  sha:     string;
};
