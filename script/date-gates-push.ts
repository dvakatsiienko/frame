// moves the fleet's own review dates past days dima did not work; every date is found by its home, never listed here.
//   bun date-gates:push            the rest days still open, moves nothing
//   bun date-gates:push <days>     moves every date set before the newest <days> open rest days; --dry prints only
//   bun date-gates:push --all      the same for every open rest day; the boot digest runs it
//   bun date-gates:push 0          closes the open rest days, moves nothing
// a 🧾 line or one saying `· calendar` is bound to the real calendar and never moves
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { findIdleDays, type LineKind, moveLine } from './lib/date-gates.ts';

const root = path.resolve(import.meta.dirname, '..');
const stateDir = path.join(homedir(), '.local/state/clio');
const closedFile = path.join(stateDir, 'date-gates-closed.json');
// comments linear already took in a push that stopped halfway, with the rest days each one was moved by
const partFile = path.join(stateDir, 'date-gates-part.json');
const today = new Date().toLocaleDateString('sv');

const closed: string[] = existsSync(closedFile)
  ? JSON.parse(readFileSync(closedFile, 'utf8'))
  : [];
const prompted = globSync('prompts/{,wing-*/}*.md', { cwd: stateDir }).map(
  (file) => path.basename(file, '.md'),
);
const open = findIdleDays({ closed, prompted, today });

const [ count ] =
  process.argv.includes('--all') && open.length
    ? [ String(open.length) ]
    : process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const isDry = process.argv.includes('--dry');
const part: Record<string, string[]> = existsSync(partFile)
  ? JSON.parse(readFileSync(partFile, 'utf8'))
  : {};

if (count === undefined) {
  console.log(
    open.length
      ? `date-gates: ${ open.length } rest day${ open.length > 1 ? 's' : '' } not pushed yet: ${ open.join(', ') }`
      : 'date-gates: no open rest day',
  );
} else if (!/^\d+$/.test(count) || Number(count) > open.length) {
  console.error(
    `date-gates: ${ count } is not a number of open rest days (${ open.join(', ') || 'none' })`,
  );
  process.exitCode = 1;
} else {
  const idle = Number(count) ? open.slice(-Number(count)) : [];
  if (idle.length) push(idle);
  if (!isDry) {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(
      closedFile,
      `${ JSON.stringify([ ...closed, ...open ].sort()) }\n`,
    );
    rmSync(partFile, { force: true });
  }
}

function push(idle: string[]) {
  const files = readFileMoves(idle);
  const comments = readCommentMoves(idle);

  for (const { from, name, to } of [
    ...files.flatMap((file) => file.moves),
    ...comments,
  ])
    console.log(`${ name }: ${ from } → ${ to }`);
  console.log(
    `${ isDry ? 'would move' : 'moving' } ${ files.flatMap((file) => file.moves).length } file dates, ${ comments.length } ticket dates`,
  );
  if (isDry) return;

  // linear first: it can refuse, and a refusal then leaves the files as they were
  for (const { body, id } of comments) {
    const reply = linear(
      `mutation { commentUpdate(id: ${ JSON.stringify(id) }, input: { body: ${ JSON.stringify(body) } }) { success } }`,
    );
    if (!reply.commentUpdate.success)
      throw new Error(`linear refused comment ${ id }`);
    part[ id ] = [ ...(part[ id ] ?? []), ...idle ];
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(partFile, `${ JSON.stringify(part) }\n`);
  }

  for (const file of files) writeFileSync(file.path, file.text);
}

function readFileMoves(idle: string[]) {
  const drives = globSync('docs/test-drive/*.md', { cwd: root }).filter(
    (file) =>
      /^status: (live|frozen)$/m.test(
        readFileSync(path.join(root, file), 'utf8'),
      ),
  );
  const homes: { file: string; kind: LineKind }[] = [
    ...drives.map((file) => ({ file, kind: 'trial' as const })),
    { file: '_clio/memory/_reminders.md', kind: 'reminder' },
    ...globSync('_clio/pocket/tasks/*flyway*.md', { cwd: root }).map(
      (file) => ({ file, kind: 'flyway' as const }),
    ),
  ];

  return homes
    .map(({ file, kind }) => {
      const full = path.join(root, file);
      const setDays = readSetDays(file);
      const moves: Move[] = [];
      const text = readFileSync(full, 'utf8')
        .split('\n')
        .map((line, i) => {
          const moved = moveLine({
            idle,
            kind,
            line,
            setDay: setDays[ i ] ?? today,
          });
          if (moved)
            moves.push({
              from: moved.from,
              name: `${ path.basename(file) }:${ i + 1 }`,
              to:   moved.to,
            });

          return moved?.line ?? line;
        })
        .join('\n');

      return { moves, path: full, text };
    })
    .filter((file) => file.moves.length);
}

// the day each line was last written; an uncommitted line counts as today. it blames HEAD, for git reads a git-crypt file's working copy as
// ciphertext, and a line on disk takes the day of the same text there
function readSetDays(file: string) {
  const days = new Map<string, string>();
  let day = '';

  for (const line of execFileSync(
    'git',
    [ 'blame', '--line-porcelain', 'HEAD', '--', file ],
    {
      cwd:       root,
      encoding:  'utf8',
      maxBuffer: 1 << 26,
      stdio:     [ 'ignore', 'pipe', 'ignore' ],
    },
  ).split('\n'))
    if (line.startsWith('author-time '))
      day = new Date(Number(line.slice(12)) * 1000).toLocaleDateString('sv');
    else if (line.startsWith('\t')) days.set(line.slice(1), day);

  return readFileSync(path.join(root, file), 'utf8')
    .split('\n')
    .map((line) => days.get(line) ?? today);
}

function readCommentMoves(idle: string[]) {
  const { nodes, pageInfo } = linear(
    '{ comments(first: 250, filter: { body: { contains: "⏰ due" }, issue: { state: { type: { nin: ["completed", "canceled"] } } } }) { pageInfo { hasNextPage } nodes { id createdAt body issue { identifier } } } }',
  ).comments;
  if (pageInfo.hasNextPage)
    throw new Error('over 250 due comments, page the read first');
  const newest = new Map<string, DueComment>();

  for (const node of nodes as DueComment[]) {
    const seen = newest.get(node.issue.identifier);
    if (!seen || seen.createdAt < node.createdAt)
      newest.set(node.issue.identifier, node);
  }

  return [ ...newest.values() ].flatMap((node) => {
    const lines = node.body.split('\n');
    const at = lines.findIndex((line) => line.includes('⏰ due'));
    const moved = moveLine({
      idle:   idle.filter((day) => !part[ node.id ]?.includes(day)),
      kind:   'ticket',
      line:   lines[ at ] ?? '',
      setDay: new Date(node.createdAt).toLocaleDateString('sv'),
    });

    return moved
      ? [
          {
            body: lines.with(at, moved.line).join('\n'),
            from: moved.from,
            id:   node.id,
            name: node.issue.identifier,
            to:   moved.to,
          },
        ]
      : [];
  });
}

function linear(query: string) {
  return JSON.parse(
    execFileSync('x', [ 'linear', 'api', query ], { encoding: 'utf8' }),
  ).data;
}

type Move = { from: string; name: string; to: string };
type DueComment = {
  body:      string;
  createdAt: string;
  id:        string;
  issue:     { identifier: string };
};
