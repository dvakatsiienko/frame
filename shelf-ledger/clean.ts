#!/usr/bin/env bun
// clean.ts [--apply] — what is past its age, belongs to a closed lane or is an old data copy, by the rows of table.ts that say so. bare, it only lists;
// with --apply it goes to the Trash, and a tracked file is listed for the halt, never moved. anything it can't read is kept
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';

import { homeOf, type LastClean, onDisk, overCap } from './check.ts';
import {
  filesIn,
  repoWhy,
  run,
  textOf,
  type Thread,
  threadUse,
} from './scratch.ts';
import { LAST_CLEAN, PLACES, SHELF } from './table.ts';

const DAY_MS = 86_400_000;
const TICKET = /\b(?:FRM|BYT)-\d+\b/gi;
// a lane's folder as any text names it, the full stop of its sentence left out
const FOLDER = /(?:\.scratch|state\/x\/lanes)\/((?:_archive\/)?[\w.-]*[\w-])/g;
const SPEC = /(?:~\/frame\/)?\.scratch\/[\w./-]+?\.md/g;
const COPY = /^(copy-before-|his-data-)/;

// the newest change anywhere under a path, links never followed; the walk ends at the first one later than `enough`
function newestIn(path: string, enough: number): number {
  const stat = lstatSync(path);
  let newest = stat.mtimeMs;

  if (stat.isDirectory())
    for (const name of readdirSync(path)) {
      if (newest > enough) break;
      newest = Math.max(newest, newestIn(join(path, name), enough));
    }

  return newest;
}

const shelfText = (name: string) => {
  const row = PLACES.find((p) => p.at === `${ SHELF }/${ name }`);
  if (!row) throw new Error(`no row for ${ name }`);

  return textOf(onDisk(homeOf(row)));
};

// every path a running program holds open. lsof exits 1 on a process it may not read, so only an empty answer is a failure
function heldPaths() {
  const lsof = run('lsof', [ '-w', '-n', '-P', '-Fn' ]);
  // half a list names too little: a run cut short cleans nothing
  if (lsof.error || lsof.signal)
    throw new Error(`lsof did not finish: ${ lsof.error ?? lsof.signal }`);
  const paths = lsof.stdout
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

// work that may live nowhere else keeps the whole folder: a repo of any kind (its branches, stash and ignored files), a patch
function unsavedWhy(dir: string): string | null {
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
  const at = (name: string) =>
    new Set(entries.filter((e) => e.name === name).map((e) => e.parentPath));
  if (at('.git').size) return 'a checkout is in it';
  const objects = at('objects');
  if ([ ...at('HEAD') ].some((path) => objects.has(path)))
    return 'a git repo is in it';
  const patch = entries.find((e) =>
    /\.(patch|diff|bundle)(\.\w+)?$/i.test(e.name),
  );

  return patch ? `${ patch.name } may hold work saved nowhere else` : null;
}

const proseOf = (path: string) =>
  (lstatSync(path).isDirectory() ? filesIn(path) : [ path ])
    // a link to nothing has nothing to say
    .filter((path) => path.endsWith('.md') && existsSync(path))
    .map(textOf);

const idsIn = (texts: readonly string[]) => [
  ...new Set(
    texts
      .flatMap((text) => text.match(TICKET) ?? [])
      .map((id) => id.toUpperCase()),
  ),
];

// a lane's folder: the tickets that claim it (its name, its plan, its spec) and every one its prose names, an open one of which
// keeps it. a spec its prose points at counts as its own; `x lane landed` moves those to the archive
function ticketsOf(dir: string) {
  const own = proseOf(dir);
  const specs = own
    .flatMap((text) => text.match(SPEC) ?? [])
    .map((path) => path.replace(/^(~\/frame\/)?\.scratch\/(_archive\/)?/, ''))
    .map((path) =>
      [ '', '_archive/' ]
        .map((at) => onDisk(`~/frame/.scratch/${ at }${ path }`))
        .find((file) => existsSync(file)),
    );
  if (specs.includes(undefined)) return null;
  const pointed = specs.flatMap((path) => (path ? [ textOf(path) ] : []));
  const claims = filesIn(dir)
    .filter((path) => /\/(lane-plan|spec|lane)\.md$/.test(path))
    .map(textOf);

  return {
    claims: idsIn([ basename(dir), ...claims, ...pointed ]),
    named:  idsIn([ basename(dir), ...own, ...pointed ]),
  };
}

const HISTORY = [
  'docs/research',
  'docs/research-log',
  'docs/test-drive',
  'docs/knowledge/fleet-stories',
  'home/.claude/shelf/flawlog',
  '_clio/gazette',
  '_clio/pocket/archive',
  '_clio/pocket/completed',
];

const foldersIn = (text: string) =>
  [ ...text.matchAll(FOLDER) ].map(([ , name = '' ]) => basename(name));

// each lane folder a tracked file points at, with that file. dated history names what was, so it keeps nothing
function foldersInGit() {
  const found = run(
    'git',
    [
      'grep',
      '-IoE',
      '(\\.scratch|state/x/lanes)/(_archive/)?[A-Za-z0-9_.-]+',
      '--',
      ...HISTORY.map((path) => `:(exclude)${ path }`),
    ],
    { cwd: onDisk('~/frame') },
  );
  // 1: no line names one
  if (found.status !== 0 && found.status !== 1)
    throw new Error(`git grep: ${ found.stderr.trim() }`);
  const named = new Map<string, string>();

  for (const line of found.stdout.split('\n')) {
    const [ file = '', ...rest ] = line.split(':');

    for (const name of foldersIn(rest.join(':'))) named.set(name, file);
  }

  return named;
}

const inside = (path: string, dir: string) =>
  path === dir || path.startsWith(`${ dir }/`);

function laneWhy(
  dir: string,
  work: ReturnType<typeof liveWork>,
  tickets: Tickets | null,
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
      (t.ticket && tickets?.claims.includes(t.ticket)),
  );
  if (sitting) return `${ sitting.name } is on it`;
  const card = work.cards.find(
    (c) =>
      c.plan?.includes(`/${ name }/`) ||
      (c.ticket && tickets?.claims.includes(c.ticket)),
  );
  if (card) return `its lane «${ card.title }» still runs`;
  if (!tickets) return 'its plan names a spec that is not there';
  if (!tickets.claims.length) return 'no ticket claims it';
  const open = tickets.named.find(
    (id) => ![ 'canceled', 'completed' ].includes(states.get(id) ?? ''),
  );
  if (open)
    return states.has(open) ? `${ open } is open` : `${ open } could not be read`;

  return null;
}

// the copies inside a lane's folder past the newest `kept`, by each folder's own mtime
const oldCopies = (dir: string, kept: number) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && COPY.test(e.name))
    .map((e) => ({
      name:  e.name,
      mtime: lstatSync(join(dir, e.name)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(kept)
    .map((e) => e.name);

const unread = (error: unknown) =>
  `can’t be read: ${ (error as Error).message.split('\n')[ 0 ] }`;

// asked again right before the Trash: what was listed may have been opened or written to since
function sinceWhy({ path, newest }: Entry) {
  if (newest === undefined) return null;
  try {
    const real = realpathSync(path);
    if (heldPaths().some((open) => inside(open, real)))
      return 'a program holds it open';

    return newestIn(path, newest) > newest
      ? 'it changed after it was listed'
      : null;
  } catch (error) {
    return unread(error);
  }
}

export function plan(now = Date.now()) {
  const goes: Entry[] = [];
  const stays: Entry[] = [];
  const forHalt: Entry[] = [];
  const rows = PLACES.filter((row) =>
    [ 'age', 'lane', 'scratch' ].includes(row.clean.how),
  )
    .map((row) => ({ dir: onDisk(homeOf(row)), row }))
    .filter(({ dir }) => existsSync(dir));
  const held = heldPaths();
  const work = liveWork();
  const threadWhy = threadUse(work.threads);
  const isHeld = (real: string) => held.some((open) => inside(open, real));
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
          lstatSync(path).isDirectory()
            ? ticketsOf(path)
            : { claims: [], named: [] },
        ] as const;
      } catch {
        return [ path, null ] as const;
      }
    });
  const tickets = new Map(lanes);
  const lanePaths = new Set(tickets.keys());
  const states = ticketStates([
    ...new Set(lanes.flatMap(([ , ids ]) => ids?.named ?? [])),
  ]);

  for (const { dir, row } of rows) {
    for (const name of entriesOf(dir)) {
      // a thread's folder is a number; what else sits beside them is not this row's
      if (row.clean.how === 'scratch' && !/^\d+$/.test(name)) continue;
      const path = join(dir, name);
      const at = `${ homeOf(row) }/${ name }`;
      try {
        const stat = lstatSync(path);
        if (stat.isSymbolicLink()) {
          stays.push({ at, path, why: 'a link' });
          continue;
        }
        // a change later than this keeps the entry, unsaid; a lane's folder is walked whole, its age is printed
        let enough = Infinity;
        if (row.clean.how === 'age')
          enough = now - (row.clean.days + 1) * DAY_MS;
        if (row.clean.how === 'scratch') enough = now - row.clean.days * DAY_MS;
        const newest = newestIn(path, enough);
        if (newest > enough) continue;
        const days = Math.floor((now - newest) / DAY_MS);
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
          (row.clean.how === 'scratch' && threadWhy(name)) ||
          (isHeld(real) && 'a program holds it open') ||
          (stat.isDirectory() &&
            (row.clean.how === 'scratch' ? repoWhy(path) : unsavedWhy(path))) ||
          (row.clean.how === 'lane' &&
            days <= row.clean.days &&
            `its lane is closed, touched ${ days } days ago`);
        if (why) stays.push({ at, path, why });
        else if (trackedIn(path))
          forHalt.push({ at, path, why: `${ days } days old, in git` });
        else
          goes.push({
            at,
            path,
            newest: row.clean.how === 'scratch' ? newest : undefined,
            why:
              row.clean.how === 'lane'
                ? 'its lane is closed'
                : `${ days } days old`,
          });
      } catch (error) {
        stays.push({ at, path, why: unread(error) });
      }
    }
  }

  // a folder that a file in git, or the prose of a kept lane, points at stays, and so does what its own prose points at
  const named = foldersInGit();
  const follow = (dir: string) => {
    for (const text of proseOf(dir))
      for (const name of foldersIn(text))
        if (!named.has(name)) named.set(name, dir.replace(onDisk('~'), '~'));
  };

  for (const e of stays) if (lanePaths.has(e.path)) follow(e.path);

  for (let i = 0; i < goes.length; i += 1) {
    const e = goes[ i ];
    const by = e && lanePaths.has(e.path) && named.get(basename(e.path));
    if (!by) continue;
    goes.splice(i, 1);
    stays.push({ ...e, why: `${ by } points at it` });
    follow(e.path);
    i = -1;
  }

  // a lane's folder that goes takes its copies with it; in one that stays, the old ones go by themselves
  const whole = new Set(goes.map((e) => e.path));

  for (const { dir, row } of rows) {
    if (!('copies' in row.clean)) continue;

    for (const name of entriesOf(dir)) {
      const folder = join(dir, name);
      if (whole.has(folder)) continue;
      const at = `${ homeOf(row) }/${ name }`;
      try {
        if (!lstatSync(folder).isDirectory()) continue;

        for (const copy of oldCopies(folder, row.clean.copies)) {
          const path = join(folder, copy);
          const entry = { at: `${ at }/${ copy }`, path };
          try {
            // walked whole: a part that can't be read keeps it
            const newest = newestIn(path, Infinity);
            if (isHeld(realpathSync(path)))
              stays.push({ ...entry, why: 'a program holds it open' });
            else
              goes.push({
                ...entry,
                newest,
                why: `a copy older than the newest ${ row.clean.copies }`,
              });
          } catch (error) {
            stays.push({ ...entry, why: unread(error) });
          }
        }
      } catch (error) {
        stays.push({ at, path: folder, why: `its copies ${ unread(error) }` });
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
  let kept = 0;

  for (const e of goes) {
    if (!isApply) {
      console.log(`🗑️ ${ e.at } would go: ${ e.why }`);
      continue;
    }
    const since = sinceWhy(e);
    if (since) {
      kept += 1;
      console.log(`⚪ ${ e.at } stays: ${ since }`);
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
    `${ goes.length - failed - kept } ${ isApply ? 'gone' : 'would go' }, ${ forHalt.length } for the halt, ${ stays.length + kept } stay`,
  );

  return failed ? 1 : 0;
}

if (import.meta.main) {
  // the daily run says how it ended, a throw included, for the check to read
  let code = 1;
  try {
    code = main();
  } finally {
    if (process.argv.includes('--daily')) {
      const last = { at: Date.now(), isGreen: code === 0, over: overCap() };
      mkdirSync(join(onDisk(LAST_CLEAN), '..'), { recursive: true });
      writeFileSync(
        onDisk(LAST_CLEAN),
        `${ JSON.stringify(last satisfies LastClean) }\n`,
      );
    }
  }
  process.exit(code);
}

/* Types */

type Tickets = { claims: string[]; named: string[] };
// `newest`: the last change seen, on an entry that is asked about again before it goes
type Entry = { at: string; path: string; why: string; newest?: number };
type Card = { title: string; plan?: string; ticket?: string; endedAt?: number };
