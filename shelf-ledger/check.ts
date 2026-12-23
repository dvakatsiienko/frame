#!/usr/bin/env bun
// check.ts [--staged] — a stray on a mapped root, a row whose reader is gone, a place over its cap: one red line each, exit 1.
// --staged, at a commit, run from the index's own copy of this folder: only what this commit adds, renames or edits. bare, at clio's boot: the disk itself,
// the caps as the last daily clean read them
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

import {
  CLEAN_JOB,
  LAST_CLEAN,
  type Place,
  PLACES,
  type Root,
  ROOTS,
  SHELF,
  SHELF_MAP,
} from './table.ts';

const FRAME = process.env.SHELF_LEDGER_FRAME ?? join(import.meta.dirname, '..');
export const HOME = process.env.SHELF_LEDGER_HOME ?? homedir();
// a test's home stands in for the whole disk, so no fixture run reads a real place
export const onDisk = (at: string) => {
  if (process.env.SHELF_LEDGER_FRAME && at.startsWith('~/frame'))
    return FRAME + at.slice('~/frame'.length);
  if (at.startsWith('~')) return HOME + at.slice(1);

  return process.env.SHELF_LEDGER_HOME ? HOME + at : at;
};

// today's place of a row until the move, its next one after
export const hasMoved = () => existsSync(join(onDisk(SHELF), SHELF_MAP));
export const homeOf = (row: Place, isAfter = hasMoved()) =>
  isAfter ? row.next : row.at;

// what a mapped root may hold: the first step under it of each row that lives there, and the map
export function namesOn(root: Root, isAfter: boolean) {
  const names = PLACES.map((row) => homeOf(row, isAfter))
    .filter((at) => at.startsWith(`${ root.at }/`))
    .map((at) => at.slice(root.at.length + 1).split('/')[ 0 ] ?? '');

  return new Set(root.at === SHELF ? [ ...names, SHELF_MAP ] : names);
}
// a test beside a file with a row passes with it
const isKnown = (known: ReadonlySet<string>, name: string) =>
  known.has(name) || known.has(name.replace(/\.test(\.\w+)$/, '$1'));

export function strayLine(root: Root, name: string, isAfter: boolean) {
  const old = PLACES.find((row) => row.at === `${ root.at }/${ name }`);
  if (isAfter && old)
    return `${ old.at }: its place is ${ old.next } now; a program still writes the old one: ${ old.reads.join(', ') || 'one of clio’s scripts' }`;
  const goes = root.goes.find(([ match ]) => match.test(name))?.[ 1 ];

  return `${ root.at }/${ name }: no row for it on this root. it belongs in ${ goes }, or it needs a row in shelf-ledger/table.ts`;
}

// code without its comments, where a renamed path often lives on
const codeOf = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)(\/\/|#).*$/gm, '$1');

// a reader is gone when its file is, or when no path or string in its code ends in the place's name
function readerLines(
  rows: readonly Place[],
  read: (path: string) => string | null,
) {
  return rows.flatMap((row) =>
    row.reads.flatMap((path) => {
      const text = read(path);
      if (text === null)
        return [
          `${ row.at }: its reader ${ path } is gone; name the new one, or trash the place with its row`,
        ];
      // a lock is its file's name and an ending its program adds
      const name = basename(row.at, '.lock').replace(/[.+]/g, '\\$&');
      const isNamed = new RegExp(`['"\`/]${ name }(?![\\w.-]*[\\w-])`).test(
        path.endsWith('.md') ? text : codeOf(text),
      );

      return isNamed
        ? []
        : [ `${ row.at }: ${ path } no longer names it; name what reads it now` ];
    }),
  );
}

// the two files a reader opens first, each with a list that has a line for every folder git holds at the root: «- `x/`, `y/` — what it is»
const FRONT_PAGES = [ 'README.md', 'AGENTS.md' ];
export function mapLines(
  folders: readonly string[],
  read: (path: string) => string | null,
) {
  return FRONT_PAGES.flatMap((page) => {
    const text = read(page);
    if (text === null) return [];
    const list =
      /^## (🗺️ map|the folders at root)\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(
        text,
      )?.[ 2 ] ?? '';
    const mapped = [ ...list.matchAll(/^- (`.*?) — /gm) ].flatMap(
      ([ , head = '' ]) =>
        [ ...head.matchAll(/`([\w.-]+)\/`/g) ].map(([ , name = '' ]) => name),
    );

    return [
      ...folders
        .filter((name) => mapped.filter((m) => m === name).length !== 1)
        .map(
          (name) =>
            `${ page }: ${ name }/ needs one line in its list of folders, saying what it is for`,
        ),
      ...mapped
        .filter((name) => !folders.includes(name))
        .map((name) => `${ page }: ${ name }/ is in its list of folders and gone`),
    ];
  });
}
const foldersOf = (paths: readonly string[]) => [
  ...new Set(
    paths
      .filter((path) => path.includes('/'))
      .map((path) => path.split('/')[ 0 ] ?? ''),
  ),
];

function staged() {
  const git = (...args: string[]) =>
    spawnSync('git', args, {
      cwd:       FRAME,
      encoding:  'utf8',
      maxBuffer: 1 << 28,
    });
  const diff = git('diff', '--cached', '--name-status', '--no-renames', '-z');
  if (diff.status !== 0) throw new Error(`git diff: ${ diff.stderr }`);
  const parts = diff.stdout.split('\0').filter(Boolean);
  const changes = parts.flatMap((kind, i) =>
    i % 2 ? [] : [{ kind, path: parts[ i + 1 ] ?? '' }],
  );
  const added = changes.filter((c) => c.kind === 'A').map((c) => c.path);
  const isAfter = hasMoved();
  const strays = ROOTS.flatMap((root) => {
    const known = namesOn(root, isAfter);
    // a branch that carries the new places is judged by them too, so it can wait for the move
    const next = namesOn(root, true);
    const names = added
      .filter((path) => !root.git || path.startsWith(`${ root.git }/`))
      .map(
        (path) =>
          (root.git ? path.slice(root.git.length + 1) : path).split('/')[ 0 ] ??
          '',
      );

    return [ ...new Set(names) ]
      .filter((name) => !isKnown(known, name) && !isKnown(next, name))
      .map((name) => strayLine(root, name, isAfter));
  });
  const touched = new Set(changes.map((c) => c.path));
  const rows = PLACES.map((row) => ({
    ...row,
    reads: row.reads.filter((path) => touched.has(path)),
  })).filter((row) => row.reads.length);

  const inIndex = (path: string) => {
    const shown = git('show', `:${ path }`);

    return shown.status === 0 ? shown.stdout : null;
  };
  // an edit elsewhere changes neither the folders nor the two pages
  const isMapTouched = changes.some(
    ({ kind, path }) => kind !== 'M' || FRONT_PAGES.includes(path),
  );

  return [
    ...strays,
    ...readerLines(rows, inIndex),
    ...(isMapTouched
      ? mapLines(foldersOf(git('ls-files', '-z').stdout.split('\0')), inIndex)
      : []),
  ];
}

function whole() {
  const isAfter = hasMoved();
  const strays = ROOTS.flatMap((root) => {
    const known = namesOn(root, isAfter);
    const dir = onDisk(root.at);
    if (!existsSync(dir)) return [ `${ root.at }: this root is not there` ];

    return readdirSync(dir)
      .filter((name) => !isKnown(known, name) && !root.passing.test(name))
      .map((name) => strayLine(root, name, isAfter));
  });
  const readers = readerLines(PLACES, (path) => {
    const file = join(FRAME, path);

    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  });

  return [ ...strays, ...readers, ...cleanLines() ];
}

// each place over its cap. sizing the temp folder alone takes 37 s, so the daily clean asks this, and its answer stays for the check
export function overCap() {
  const isAfter = hasMoved();
  const there = PLACES.map((row) => ({
    dir: onDisk(homeOf(row, isAfter)),
    row,
  })).filter(({ dir, row }) => row.capMb !== null && existsSync(dir));
  const du = spawnSync('du', [ '-skH', ...there.map(({ dir }) => dir) ], {
    encoding:  'utf8',
    maxBuffer: 1 << 26,
  });
  const kb = new Map(
    du.stdout.split('\n').map((line) => {
      const [ size, dir ] = line.split('\t');

      return [ dir, Number(size) ] as const;
    }),
  );

  return there.flatMap(({ dir, row }) => {
    // du leaves out a path it already counted inside another; unread is said, never passed
    const size = kb.get(dir) ?? sizeOf(dir);
    if (size === undefined) return [ `${ row.at }: its size could not be read` ];
    const mb = size / 1024;

    return mb > (row.capMb ?? Infinity)
      ? [
          `${ homeOf(row, isAfter) }: ${ Math.round(mb) } MB, over its ${ row.capMb } MB`,
        ]
      : [];
  });
}

// once the daily job may act, a run that failed or stopped coming is red; while it only lists, nobody waits on it
function cleanLines() {
  const file = onDisk(LAST_CLEAN);
  const last = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as LastClean)
    : undefined;
  const over = last?.over ?? [];
  const job = join(FRAME, CLEAN_JOB);
  if (!existsSync(job) || !/--daily --apply/.test(readFileSync(job, 'utf8')))
    return over;
  if (!last) return [ 'the daily clean has never run' ];
  const days = (Date.now() - last.at) / 86_400_000;
  if (days > 2)
    return [ ...over, `the daily clean last ran ${ Math.floor(days) } days ago` ];

  return last.isGreen
    ? over
    : [
        ...over,
        'the last daily clean failed: ~/.local/state/x/shelf-ledger-clean.log',
      ];
}

function sizeOf(dir: string) {
  const size = spawnSync('du', [ '-skH', dir ], {
    encoding: 'utf8',
  }).stdout.split('\t')[ 0 ];

  return size ? Number(size) : undefined;
}

if (import.meta.main) {
  const red = process.argv.includes('--staged') ? staged() : whole();

  for (const line of red) console.log(`🔴 ${ line }`);
  if (!red.length) console.log('🟢 every place has its row');
  process.exit(red.length ? 1 : 0);
}

/* Types */

// `over`: the lines of the places past their cap that day
export type LastClean = { at: number; isGreen: boolean; over: string[] };
