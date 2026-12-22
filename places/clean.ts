#!/usr/bin/env bun
// clean.ts [--apply] — what is past its age or belongs to a closed lane, by the rows of table.ts that say so. bare, it only lists;
// with --apply it goes to the Trash, and a tracked file is listed for the halt, never moved. anything it can't read is kept
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';

import { homeOf, onDisk } from './check.ts';
import { LAST_CLEAN, PLACES, SHELF } from './table.ts';

const DAY_MS = 86_400_000;
const TICKET = /\b(?:FRM|BYT)-\d+\b/g;
const SPEC = /(?:~\/frame\/)?\.scratch\/[\w./-]+?\.md/g;

const run = (cmd: string, args: string[], cwd?: string) =>
  spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });

// the newest change anywhere under a path, links never followed
function newestIn(path: string): number {
  const stat = lstatSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;

  return Math.max(
    stat.mtimeMs,
    ...readdirSync(path).map((name) => newestIn(join(path, name))),
  );
}

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(join(dir, e.name)) : [ join(dir, e.name) ],
  );

const textOf = (path: string) => readFileSync(path, 'utf8');
const shelfText = (name: string) => {
  const row = PLACES.find((p) => p.at === `${ SHELF }/${ name }`);
  if (!row) throw new Error(`no row for ${ name }`);

  return textOf(onDisk(homeOf(row)));
};

// every path a running program holds open. lsof exits 1 on a process it may not read, so only an empty answer is a failure
function heldPaths() {
  const out = run('lsof', [ '-w', '-n', '-P', '-Fn' ]).stdout ?? '';
  const paths = out
    .split('\n')
    .filter((line) => line.startsWith('n/'))
    .map((line) => line.slice(1));
  if (!paths.length) throw new Error('lsof named no open file');

  return paths;
}

// the threads x lists, parked ones too, and the lanes' cards that have not ended
function liveWork() {
  const { threads } = JSON.parse(shelfText('threads.json')) as {
    threads: Thread[];
  };
  const { lanes } = JSON.parse(shelfText('lanes.json')) as { lanes: Card[] };

  return { cards: lanes.filter((card) => !card.endedAt), threads };
}

// each ticket's state; one x does not answer for is not in the map. linear refuses a question about some 300 at once
function ticketStates(ids: readonly string[]) {
  const states = new Map<string, string>();

  for (let i = 0; i < ids.length; i += 50) {
    const read = JSON.parse(
      run('x', [ 'linear', 'read', ...ids.slice(i, i + 50), '--json' ]).stdout ||
        '{}',
    ) as {
      data?: { tickets?: { id: string; stateType: string }[] };
    };

    for (const t of read.data?.tickets ?? []) states.set(t.id, t.stateType);
  }

  return states;
}

const trackedIn = (path: string) => {
  const listed = run('git', [
    '-C',
    join(path, '..'),
    'ls-files',
    '--',
    basename(path),
  ]);
  // not a repo: nothing there is tracked
  if (listed.status === 128 && /not a git repository/.test(listed.stderr))
    return false;
  if (listed.status !== 0) throw new Error(listed.stderr.trim());

  return listed.stdout !== '';
};

// a checkout inside a folder: uncommitted or unmerged work keeps the whole folder
function treeWhy(dir: string): string | null {
  const roots = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.name === '.git')
    .map((e) => e.parentPath);

  for (const root of roots) {
    const status = run('git', [ 'status', '--porcelain' ], root);
    if (status.status !== 0) return 'a checkout in it can’t be read';
    if (status.stdout) return 'a checkout in it has uncommitted files';
    const merged = run(
      'git',
      [ 'merge-base', '--is-ancestor', 'HEAD', 'origin/main' ],
      root,
    );
    if (merged.status !== 0)
      return 'a checkout in it has commits main does not';
  }

  return null;
}

// a lane's folder names its tickets in its own name, its plan and spec, and in the spec its plan points at, which
// `x lane landed` moves to the archive
function ticketsOf(dir: string) {
  const own = filesIn(dir)
    .filter((path) => /\/(lane-plan|spec|lane|coverage)\.md$/.test(path))
    .map(textOf);
  const specs = own
    .flatMap((text) => text.match(SPEC) ?? [])
    .map((path) => path.replace(/^(~\/frame\/)?\.scratch\/(_archive\/)?/, ''))
    .map((path) =>
      [ '', '_archive/' ]
        .map((at) => onDisk(`~/frame/.scratch/${ at }${ path }`))
        .find((file) => existsSync(file)),
    );
  if (specs.includes(undefined)) return null;
  const texts = [
    basename(dir).toUpperCase(),
    ...own,
    ...specs.flatMap((path) => (path ? [ textOf(path) ] : [])),
  ];

  return [ ...new Set(texts.flatMap((text) => text.match(TICKET) ?? [])) ];
}

const inside = (path: string, dir: string) =>
  path === dir || path.startsWith(`${ dir }/`);

function laneWhy(
  dir: string,
  work: ReturnType<typeof liveWork>,
  tickets: string[] | null,
  states: Map<string, string>,
) {
  const name = basename(dir);
  const real = realpathSync(dir);
  const text = filesIn(dir)
    .filter((path) => path.endsWith('/lane.md'))
    .map(textOf)
    .join('\n');
  const sitting = work.threads.find(
    (t) =>
      t.lane === name ||
      inside(t.cwd, real) ||
      text.includes(t.sessionId) ||
      (t.ticket && tickets?.includes(t.ticket)),
  );
  if (sitting) return `${ sitting.name } is on it`;
  const card = work.cards.find(
    (c) =>
      c.plan?.includes(`/${ name }/`) ||
      (c.ticket && tickets?.includes(c.ticket)),
  );
  if (card) return `its lane «${ card.title }» still runs`;
  if (!tickets) return 'its plan names a spec that is not there';
  if (!tickets.length) return 'no ticket claims it';
  const open = tickets.find(
    (id) => ![ 'canceled', 'completed' ].includes(states.get(id) ?? ''),
  );
  if (open)
    return states.has(open) ? `${ open } is open` : `${ open } could not be read`;

  return null;
}

export function plan(now = Date.now()) {
  const goes: Entry[] = [];
  const stays: Entry[] = [];
  const forHalt: Entry[] = [];
  const rows = PLACES.filter(
    (row) => row.clean.how === 'age' || row.clean.how === 'lane',
  )
    .map((row) => ({ dir: onDisk(homeOf(row)), row }))
    .filter(({ dir }) => existsSync(dir));
  const held = heldPaths();
  const work = liveWork();
  // a place inside another has its own row
  const own = new Set(rows.map(({ dir }) => dir));
  const entriesOf = (dir: string) =>
    readdirSync(dir).filter((name) => !own.has(join(dir, name)));
  const lanes = rows
    .filter(({ row }) => row.clean.how === 'lane')
    .flatMap(({ dir }) => entriesOf(dir).map((name) => join(dir, name)))
    .map((path) => {
      try {
        return [
          path,
          lstatSync(path).isDirectory() ? ticketsOf(path) : [],
        ] as const;
      } catch {
        return [ path, null ] as const;
      }
    });
  const tickets = new Map(lanes);
  const states = ticketStates([
    ...new Set(lanes.flatMap(([ , ids ]) => ids ?? [])),
  ]);

  for (const { dir, row } of rows) {
    for (const name of entriesOf(dir)) {
      const path = join(dir, name);
      const at = `${ homeOf(row) }/${ name }`;
      try {
        const stat = lstatSync(path);
        if (stat.isSymbolicLink()) {
          stays.push({ at, path, why: 'a link' });
          continue;
        }
        const days = Math.floor((now - newestIn(path)) / DAY_MS);
        if (row.clean.how === 'age' && days <= row.clean.days) continue;
        if (row.clean.how === 'lane') {
          const why = stat.isDirectory()
            ? laneWhy(path, work, tickets.get(path) ?? null, states)
            : 'a loose file, no lane’s';
          if (why) {
            stays.push({ at, path, why });
            continue;
          }
        }
        const real = realpathSync(path);
        const session = work.threads.find((t) => name.includes(t.sessionId));
        const why =
          (session && `${ session.name } is live`) ||
          (held.some((open) => inside(open, real)) &&
            'a program holds it open') ||
          (stat.isDirectory() && treeWhy(path));
        if (why) stays.push({ at, path, why });
        else if (trackedIn(path))
          forHalt.push({ at, path, why: `${ days } days old, in git` });
        else
          goes.push({
            at,
            path,
            why:
              row.clean.how === 'age'
                ? `${ days } days old`
                : 'its lane is closed',
          });
      } catch (error) {
        stays.push({
          at,
          path,
          why: `can’t be read: ${ (error as Error).message.split('\n')[ 0 ] }`,
        });
      }
    }
  }

  return { forHalt, goes, stays };
}

function main() {
  const isApply = process.argv.includes('--apply');
  const { forHalt, goes, stays } = plan();

  for (const e of stays) console.log(`⚪ ${ e.at } stays: ${ e.why }`);

  for (const e of forHalt)
    console.log(`🟡 ${ e.at } is the halt’s to delete: ${ e.why }`);
  let failed = 0;

  for (const e of goes) {
    if (!isApply) {
      console.log(`🗑️ ${ e.at } would go: ${ e.why }`);
      continue;
    }
    const isGone = run('trash', [ e.path ]).status === 0 && !existsSync(e.path);
    if (!isGone) failed += 1;
    console.log(
      isGone
        ? `🗑️ ${ e.at } went to the Trash: ${ e.why }`
        : `🔴 ${ e.at } did not go: the trash refused it`,
    );
  }
  console.log(
    `${ goes.length - failed } ${ isApply ? 'gone' : 'would go' }, ${ forHalt.length } for the halt, ${ stays.length } stay`,
  );

  return failed ? 1 : 0;
}

if (import.meta.main) {
  // the daily run says how it ended, a throw included, for the check to read
  let code = 1;
  try {
    code = main();
  } finally {
    if (process.argv.includes('--daily'))
      writeFileSync(
        onDisk(LAST_CLEAN),
        `${ JSON.stringify({ at: Date.now(), isGreen: code === 0 }) }\n`,
      );
  }
  process.exit(code);
}

/* Types */

type Entry = { at: string; path: string; why: string };
type Thread = {
  sessionId: string;
  name:      string;
  cwd:       string;
  lane?:     string;
  ticket?:   string;
};
type Card = { title: string; plan?: string; ticket?: string; endedAt?: number };
