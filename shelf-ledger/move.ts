#!/usr/bin/env bun
// move.ts [--apply | --undo] — gives each entry of the shelf its next home by table.ts, brings the commit with the new paths
// into the live checkout, and back. bare, it lists. from a plain terminal, after a halt: it refuses while anything that could
// still write the shelf lives. `--undo` works from any step a run stopped at, on the shelf as it stands, never from the copy
import {
  spawnSync,
  type SpawnSyncOptions,
  type SpawnSyncOptionsWithStringEncoding,
} from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { hasMoved, HOME, onDisk } from './check.ts';
import { programAt, type ProgramName } from './program-at.ts';
import {
  SHELF,
  SHELF_FOLDERS,
  SHELF_IN_FRAME,
  SHELF_MAP,
  SHELF_PLACES,
} from './table.ts';

// the branch that waits with the new paths, and what the commit it becomes is called
const BRANCH = 'codie/FRM-777-shelf-places';
const SUBJECT =
  '🔧 shelf: every entry in its folder, every program on the new path';
export const DATA = onDisk('~/.local/state/x/shelf-ledger-move');
const STATE = join(DATA, 'state.json');
// a move stands halfway: it began and never said it was taken back
export const isMoveOpen = () => existsSync(STATE);
const FRAME = onDisk('~/frame');
const MAP = `${ SHELF_IN_FRAME }/${ SHELF_MAP }`;
export const root = onDisk(SHELF);

const moving = SHELF_PLACES.filter((row) => row.at !== row.next).map((row) => ({
  from: onDisk(row.at),
  name: basename(row.at),
  to:   onDisk(row.next),
}));
// a folder made by the move holds nothing the root did not hold before
const staying = new Set(
  SHELF_PLACES.filter((row) => row.at === row.next).map((row) =>
    basename(row.at),
  ),
);
const made = SHELF_FOLDERS.map(({ name }) => name).filter(
  (name) => !staying.has(name),
);

export class Refusal extends Error {}

// a push runs the suites it still owes; past this it hangs
const STEP_MS = 15 * 60_000;
// a question to herdr or ps that takes longer hangs
export const ASK_MS = 20_000;

// a process group of its own: Ctrl-C, held down too, or a closed tab never cuts a step halfway. one pressed in the instant before
// the step has left this group ends it before its first line, so it starts again
export function spawnApart(
  name: ProgramName,
  args: string[],
  options: SpawnSyncOptions = {},
) {
  for (let left = 5; ; left--) {
    const done = spawnSync(programAt(name), args, {
      maxBuffer: 1 << 28,
      ...options,
      detached:  true,
      encoding:  'utf8',
    } as SpawnSyncOptionsWithStringEncoding);
    if (!left || !/^SIG(INT|HUP)$/.test(done.signal ?? ''))
      // a program the system refuses to start has no output at all, only an error
      return {
        ...done,
        stderr: done.stderr || String(done.error ?? ''),
        stdout: done.stdout ?? '',
      };
  }
}

export function run(
  cmd: ProgramName,
  args: string[],
  cwd = FRAME,
  {
    env = {},
    input,
    timeout = STEP_MS,
  }: { env?: Record<string, string>; input?: string; timeout?: number } = {},
) {
  const done = spawnApart(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    input,
    timeout,
  });
  if (done.status !== 0)
    throw new Error(
      `${ [ cmd, ...args ].join(' ') }: ${ (done.stderr || done.stdout).trim() }`,
    );

  return done.stdout;
}
const git = (...args: string[]) => run('git', args);

/* What still lives */

// one look at the programs serves whoever asks in the same moment
const LOOK_MS = 100;
let look: { at: number; rows: Program[] } = { at: 0, rows: [] };
export function programs() {
  if (Date.now() - look.at < LOOK_MS) return look.rows;
  const rows = run('ps', [ '-axww', '-o', 'pid=,ppid=,command=' ], HOME, {
    timeout: ASK_MS,
  })
    .split('\n')
    .flatMap((line) => {
      const [ , pid, parent, command = '' ] =
        /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line) ?? [];

      return pid ? [{ command, parent: Number(parent), pid: Number(pid) }] : [];
    });
  if (!rows.length) throw new Error('ps named no program');
  look = { at: Date.now(), rows };

  return rows;
}

export const CLAUDE = /(^|\/)claude( |$)|\/claude\/versions\//;

// each program that may write the shelf, by the name a person knows it by
export function living() {
  const names = new Map(
    globSync('*.json', { cwd: join(HOME, '.claude/sessions') }).flatMap(
      (file) => {
        try {
          const { name, pid } = JSON.parse(
            readFileSync(join(HOME, '.claude/sessions', file), 'utf8'),
          ) as { name?: string; pid: number };

          return [ [ pid, name ] as const ];
        } catch {
          // gone or half written this moment: ps names the program all the same
          return [];
        }
      },
    ),
  );

  return programs().flatMap(({ command, pid }) => {
    // the thread this runs in counts too: it would be moving its own files
    if (CLAUDE.test(command))
      return [
        {
          line: `the thread ${ names.get(pid) ?? / -n (.+?)(?= --| \/|$)/.exec(command)?.[ 1 ] ?? 'with no name' } (${ pid })`,
          pid,
        },
      ];
    if (/^\/.*\/Herdr\.app\/Contents\/MacOS\/Herdr( |$)/.test(command))
      return [{ line: `herdr’s window (${ pid }): close it`, pid }];
    if (/\/x\/go\/bin\/x(-pushed)?( |$)/.test(command))
      return [
        {
          line: `x at work (${ pid }): ${ command.replace(/^\S+\//, '').slice(0, 80) }`,
          pid,
        },
      ];
    const watch = /[\w-]*watch[\w-]*\.(sh|ts|py)\b/.exec(command)?.[ 0 ];
    if (watch) return [{ line: `the watch script ${ watch } (${ pid })`, pid }];

    return /\.claude\/shelf\//.test(command)
      ? [
          {
            line: `a program on the shelf (${ pid }): ${ command.slice(0, 80) }`,
            pid,
          },
        ]
      : [];
  });
}

/* The launchd jobs whose code names the shelf */

const service = (label: string) => `gui/${ process.getuid?.() }/${ label }`;
const isLoaded = (label: string) =>
  spawnApart('launchctl', [ 'print', service(label) ]).status === 0;

export function shelfJobs() {
  const agents = join(HOME, 'Library/LaunchAgents');

  return globSync('com.dima.*.plist', { cwd: agents })
    .map((file) => ({
      label: basename(file, '.plist'),
      plist: join(agents, file),
    }))
    .filter(({ plist }) => {
      const home = dirname(realpathSync(plist));
      const texts =
        home === realpathSync(agents)
          ? [ plist ]
          : filesIn(home).filter((file) => !/\/bin\//.test(file));

      // a job that calls x writes the shelf, though its own words never name it
      return texts.some((file) =>
        /shelf|\bx (lane|thread|hang-heal|fleet)\b/.test(
          readFileSync(file, 'utf8'),
        ),
      );
    })
    .filter(({ label }) => isLoaded(label));
}

export const unload = (jobs: Job[]) => {
  for (const { label } of jobs) {
    if (!isLoaded(label)) continue;
    // a job in the middle of its run answers «in progress» and leaves when it ends
    spawnApart('launchctl', [ 'bootout', service(label) ]);
    const until = Date.now() + 10_000;

    while (isLoaded(label) && Date.now() < until) Bun.sleepSync(200);
    if (isLoaded(label)) throw new Error(`${ label } is still loaded`);
  }
};
export const load = (jobs: Job[]) => {
  for (const { label, plist } of jobs)
    if (!isLoaded(label))
      run('launchctl', [ 'bootstrap', `gui/${ process.getuid?.() }`, plist ]);
};

/* The files */

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(join(dir, e.name)) : [ join(dir, e.name) ],
  );
// a file's bytes, or where a link points
const bytesOf = (path: string) =>
  lstatSync(path).isSymbolicLink()
    ? Buffer.from(readlinkSync(path))
    : readFileSync(path);
const inside = (path: string, dir: string) =>
  path === dir || path.startsWith(`${ dir }/`);

// where an entry of today's root goes; `threads.json.lock` and `threads.json.412` go with `threads.json`, a hidden temp file too
function nextOf(name: string) {
  const row = moving.find((r) => r.name === name);
  if (row) return row.to;
  if (staying.has(name) || name === '.DS_Store') return join(root, name);
  const beside = moving.find((r) =>
    name.replace(/^\./, '').startsWith(`${ r.name }.`),
  );

  return beside ? join(dirname(beside.to), name) : null;
}

const trackedNow = () =>
  new Set(
    git('ls-files', '-z')
      .split('\0')
      .map((path) => join(realpathSync(FRAME), path)),
  );

// a name met twice is never written over: the one that is there already steps aside, under a name that is said
function moveFile(from: string, to: string) {
  if (lstatSync(to, { throwIfNoEntry: false })) {
    let aside = `${ to }.was-there`;

    while (lstatSync(aside, { throwIfNoEntry: false })) aside += '-too';
    renameSync(to, aside);
    console.log(`🟡 ${ to } was there already; it is ${ aside } now`);
  }
  mkdirSync(dirname(to), { recursive: true });
  renameSync(from, to);
}

const isFolder = (path: string) =>
  lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

// a folder goes whole, unless git holds a file in it or its new place is there: then file by file, git's own waiting for the commit
function moveEntry(from: string, to: string, tracked: ReadonlySet<string>) {
  if (from === to) return;
  const isGits = (file: string) =>
    tracked.has(join(realpathSync(dirname(file)), basename(file)));
  if (!isFolder(from)) {
    if (!isGits(from)) moveFile(from, to);
  } else if (isFolder(to) || filesIn(from).some(isGits)) {
    for (const name of readdirSync(from))
      moveEntry(join(from, name), join(to, name), tracked);
  } else moveFile(from, to);
}

// a folder left with nothing in it goes; one that holds a file stays
function dropEmpty(dir: string) {
  if (!isFolder(dir)) return;

  for (const e of readdirSync(dir)) dropEmpty(join(dir, e));
  if (!readdirSync(dir).length) rmdirSync(dir);
}

// every file of the copy lies where its row says, byte for byte, and the moved places hold no other
function compare(copy: string, isGits: boolean, tracked: ReadonlySet<string>) {
  const wrong: string[] = [];
  const known = new Set<string>();

  for (const file of filesIn(copy)) {
    const path = file.slice(copy.length + 1);
    const name = path.split('/')[ 0 ] ?? '';
    const to = `${ nextOf(name) }${ path.slice(name.length) }`;
    known.add(to);
    const isMoved = to !== join(root, path);
    if (
      isGits ? !isMoved : tracked.has(join(realpathSync(root), path)) && isMoved
    )
      continue;
    if (!existsSync(to) && !lstatSync(to, { throwIfNoEntry: false }))
      wrong.push(`${ path } is not at ${ to }`);
    else if (!bytesOf(to).equals(bytesOf(file)))
      wrong.push(`${ path } differs at ${ to }`);
  }

  for (const name of made)
    if (existsSync(join(root, name)))
      for (const file of filesIn(join(root, name)))
        if (!known.has(file)) wrong.push(`${ file } was in no place before`);
  if (wrong.length)
    throw new Error(`${ wrong.length } files are off, the first: ${ wrong[ 0 ] }`);
}

/* The commit */

// what the shelf holds in git may have unsaved lines; code may not
const dataHomes = moving
  .flatMap(({ from, to }) => [ from, to ])
  .map((path) =>
    path.startsWith(root)
      ? join(realpathSync(root), path.slice(root.length + 1))
      : path.replace(FRAME, realpathSync(FRAME)),
  );
const changedBy = (from: string, to: string) =>
  git('diff', '--name-only', '--no-renames', '-z', from, to)
    .split('\0')
    .filter(Boolean);
const unsaved = (paths: readonly string[]) => {
  const dirty = new Set(git('diff', '--name-only', '-z', 'HEAD').split('\0'));

  return paths.filter((path) => dirty.has(path));
};
const isData = (path: string) =>
  dataHomes.some((home) => inside(join(realpathSync(FRAME), path), home));

// the tree HEAD and another commit make together, and each file they disagree on with its blobs by side: base, HEAD, theirs
function mergeTree(theirs: string, ...base: string[]) {
  const merged = spawnApart(
    'git',
    [
      'merge-tree',
      '--write-tree',
      '-z',
      '--no-messages',
      ...base,
      'HEAD',
      theirs,
    ],
    { cwd: FRAME },
  );
  // 1: they disagree somewhere
  if (merged.status !== 0 && merged.status !== 1)
    throw new Error(`git merge-tree: ${ merged.stderr.trim() }`);
  const [ tree = '', ...rows ] = merged.stdout.split('\0').filter(Boolean);
  const clashes = new Map<string, Clash>();

  for (const row of rows) {
    const [ info = '', path = '' ] = row.split('\t');
    const [ mode = '', oid = '', side = '' ] = info.split(' ');
    clashes.set(path, { ...clashes.get(path), [ side ]: { mode, oid } });
  }

  return { clashes, tree };
}

function treeWithBranch() {
  const { clashes, tree } = mergeTree(BRANCH);
  if (clashes.size)
    throw new Refusal(
      `${ BRANCH } and main both changed ${ [ ...clashes.keys() ].join(', ') }. ask codie to merge main into the branch, then run this again`,
    );

  return tree;
}

// three versions of a text merged word by word, so an edit beside a path on one line keeps both. where both changed the
// same words, HEAD's stay
function mergeWords(base: string, ours: string, theirs: string) {
  const dir = mkdtempSync(join(DATA, 'words-'));
  try {
    const files = [ ours, base, theirs ].map((text, i) => {
      const file = join(dir, String(i));
      const words = text.match(/\w+|\W/gu) ?? [];
      writeFileSync(file, words.map((w) => `${ JSON.stringify(w) }\n`).join(''));

      return file;
    });
    const merge = (...flags: string[]) =>
      spawnApart('git', [ 'merge-file', '-p', ...flags, ...files ]);
    const isWhole = merge('-q').status === 0;
    const merged = merge('-q', '--ours');
    if (merged.status !== 0)
      throw new Error(`git merge-file: ${ merged.stderr.trim() }`);
    const text = merged.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as string)
      .join('');

    return { isWhole, text };
  } finally {
    for (const file of readdirSync(dir)) unlinkSync(join(dir, file));
    rmdirSync(dir);
  }
}

// main as it stands with the path commit taken out of it. main moves on after the move, often on the very lines that
// commit changed, so this never refuses: what it could not take back is named for a person to read
function treeWithout(sha: string) {
  const { clashes, tree } = mergeTree(`${ sha }^`, `--merge-base=${ sha }`);
  if (!clashes.size) return { tree, unsure: [] };
  mkdirSync(DATA, { recursive: true });
  // a folder of its own each run: git's lock beside the index of a killed run would stop every later one
  const dir = mkdtempSync(join(DATA, 'index-'));
  const index = join(dir, 'index');
  const inIndex = (args: string[], input?: string) =>
    run('git', args, FRAME, { env: { GIT_INDEX_FILE: index }, input });
  const unsure: string[] = [];
  inIndex([ 'read-tree', tree ]);

  for (const [ path, { 1: base, 2: ours, 3: theirs }] of clashes) {
    if (base && ours && theirs) {
      // git's own filters, so a file it keeps encrypted is merged as text
      const text = ({ oid }: Blob) =>
        git('cat-file', '--filters', `--path=${ path }`, oid);
      const merged = mergeWords(text(base), text(ours), text(theirs));
      const oid = run(
        'git',
        [ 'hash-object', '-w', '--stdin', `--path=${ path }` ],
        FRAME,
        { input: merged.text },
      ).trim();
      inIndex([ 'update-index', '--add', '--cacheinfo', ours.mode, oid, path ]);
      if (!merged.isWhole) unsure.push(path);
      continue;
    }
    // the moved file goes back to a name that something still on the old path took on main: both stay, as on the disk
    if (!base && ours && theirs) {
      const aside = `${ path }.was-there`;
      inIndex([ 'update-index', '--force-remove', '--', path ]);

      for (const [{ mode, oid }, to ] of [
        [ theirs, path ],
        [ ours, aside ],
      ] as const)
        inIndex([ 'update-index', '--add', '--cacheinfo', mode, oid, to ]);
      unsure.push(aside);
      continue;
    }
    // main dropped it: it stays gone. the map only says that the shelf has moved. else main's own version stands
    if (!ours || path === MAP) {
      inIndex([ 'update-index', '--force-remove', '--', path ]);
      continue;
    }
    inIndex([
      'update-index',
      '--add',
      '--cacheinfo',
      ours.mode,
      ours.oid,
      path,
    ]);
    unsure.push(path);
  }
  const whole = inIndex([ 'write-tree' ]).trim();
  unlinkSync(index);
  rmdirSync(dir);

  return { tree: whole, unsure };
}

// each line on main that names a new place and was not there before the move: main wrote it since, so no merge takes it back
function newPathsLeft(sha: string) {
  const places = [
    ...made.map((name) => `shelf/${ name }/`),
    ...moving
      .filter(({ to }) => !inside(to, root))
      .map(({ to }) => to.slice(FRAME.length + 1)),
  ];
  const lines = (commit: string) => {
    const found = spawnApart(
      'git',
      [
        'grep',
        '-InF',
        ...places.flatMap((place) => [ '-e', place ]),
        commit,
        '--',
        // the table names both homes
        ':(exclude)shelf-ledger',
      ],
      { cwd: FRAME },
    );
    // 1: no line names one
    if (found.status !== 0 && found.status !== 1)
      throw new Error(`git grep: ${ found.stderr.trim() }`);

    return found.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [ file = '', at = '', ...text ] = line
          .slice(commit.length + 1)
          .split(':');

        return { at: `${ file }:${ at }`, key: `${ file }:${ text.join(':') }` };
      });
  };
  const before = new Set(lines(`${ sha }^`).map(({ key }) => key));

  return lines('HEAD')
    .filter(({ key }) => !before.has(key))
    .map(({ at }) => at);
}

// a file with unsaved lines as it reads once the commit is in: both kept, or null where both changed the same words
function unsavedOn(tree: string, path: string) {
  const file = join(FRAME, path);
  if (!existsSync(file)) return null;
  mkdirSync(DATA, { recursive: true });
  try {
    const texts = [
      git('cat-file', '--filters', `HEAD:${ path }`),
      readFileSync(file, 'utf8'),
      git('cat-file', '--filters', `${ tree }:${ path }`),
    ] as const;
    // no text: nothing to merge by words
    if (texts.some((text) => /[\0\uFFFD]/.test(text))) return null;
    const { isWhole, text } = mergeWords(...texts);

    return isWhole ? text : null;
  } catch {
    // new or gone on one side
    return null;
  }
}

function refuseUnsaved(tree: string) {
  const code = unsaved(changedBy('HEAD', tree)).filter((path) =>
    isData(path)
      ? // git holds it and the disk does not: nothing to carry over
        !existsSync(join(FRAME, path))
      : unsavedOn(tree, path) === null,
  );
  if (code.length)
    throw new Refusal(
      `main holds unsaved changes the commit would touch: ${ code.join(', ') }`,
    );
}

const isOnMain = (sha: string) =>
  spawnApart('git', [ 'merge-base', '--is-ancestor', sha, 'HEAD' ], {
    cwd: FRAME,
  }).status === 0;

// the unsaved lines go back: to the new place once the commit is on main, else to where they were
function finishLanding(state: State) {
  if (!state.landing) return;
  const { files, sha } = state.landing;
  const isLanded = isOnMain(sha);

  for (const { backup, from, merged, to } of files) {
    const path = isLanded ? to : from;
    const lines = isLanded && merged ? merged : backup;
    const has = existsSync(path) ? readFileSync(path) : null;
    const isPlain =
      !has ||
      spawnApart('git', [ 'diff', '--quiet', 'HEAD', '--', path ], { cwd: FRAME })
        .status === 0;
    if (has?.equals(readFileSync(lines))) continue;
    // written to since a run died here: both are kept
    const target = isPlain ? path : `${ path }.unsaved`;
    if (!isPlain)
      console.log(
        `🟡 ${ path } was written to since; its earlier lines are in ${ target }`,
      );
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(lines, target);
  }
  delete state.landing;
  save(state);
}

// one commit on main, its checks passed on its own branch. a data file's unsaved lines wait beside it and follow to its new place
function commitTree(
  state: State,
  tree: string,
  subject: string,
  homeOf: (path: string) => string,
) {
  refuseUnsaved(tree);
  const isSigned =
    spawnApart('git', [ 'config', '--get', 'commit.gpgsign' ], {
      cwd: FRAME,
    }).stdout.trim() === 'true';
  const sha = git(
    'commit-tree',
    tree,
    '-p',
    'HEAD',
    ...(isSigned ? [ '-S' ] : []),
    '-m',
    subject,
  ).trim();
  const paths = unsaved(changedBy('HEAD', tree));
  const files = paths.map((path, i) => {
    const backup = join(DATA, `${ sha.slice(0, 12) }-${ i }-${ basename(path) }`);
    copyFileSync(join(FRAME, path), backup);
    const text = isData(path) ? null : unsavedOn(tree, path);
    const merged = text === null ? undefined : `${ backup }.merged`;
    if (merged) {
      writeFileSync(merged, text ?? '');
      // a script stays one
      chmodSync(merged, statSync(join(FRAME, path)).mode);
    }

    return {
      backup,
      from: join(FRAME, path),
      merged,
      to:   homeOf(join(FRAME, path)),
    };
  });
  state.landing = { files, sha };
  // known before main has it, so a run that dies in between can go on from here
  state.sha ??= sha;
  save(state);
  try {
    if (paths.length)
      git('restore', '--staged', '--worktree', '--source=HEAD', '--', ...paths);
    git('merge', '--ff-only', '--quiet', sha);
  } finally {
    finishLanding(state);
  }
}

const swap = (path: string, from: 'from' | 'to', to: 'from' | 'to') => {
  const real = (p: string) =>
    p.startsWith(root)
      ? join(FRAME, 'home/.claude/shelf', p.slice(root.length + 1))
      : p;
  const row = moving.find((r) => inside(path, real(r[ from ])));

  return row ? real(row[ to ]) + path.slice(real(row[ from ]).length) : path;
};

/* What runs a copy of the code, made new */

function refresh() {
  // x runs what main has pushed, so an unpushed path commit would leave every call on the other paths
  run('x', [ 'lane', 'push', '--apply' ]);
  run('bun', [ 'run', 'sline:build' ]);
  // the installed plugin is a copy: its skills name the shelf too
  mkdirSync(DATA, { recursive: true });
  const message = join(DATA, 'bump.txt');
  writeFileSync(
    message,
    '🔧 plugin-x: a new version for the shelf’s folders\n',
  );
  run('x', [ 'lane', 'commit', '--bump', 'x', '--push', message ]);
  const mods = join(HOME, '.config/herdr-app/mods');

  for (const file of globSync('home/.config/herdr-app/mods/*/mod.json', {
    cwd: FRAME,
  })) {
    const mod = basename(dirname(file));
    if (existsSync(join(mods, mod)))
      // --now: the chat's land waits for his hands, and herdr is closed here
      run('bun', [ 'run', 'herdr-mods:land', mod, '--now' ]);
  }
}

/* The two ways */

const save = (state: State) => {
  mkdirSync(DATA, { recursive: true });
  // whole or not at all: it alone knows the way back
  writeFileSync(`${ STATE }.tmp`, `${ JSON.stringify(state, null, 2) }\n`);
  renameSync(`${ STATE }.tmp`, STATE);
};
const step = <T>(what: string, act: () => T) => {
  const done = act();
  console.log(`🟢 ${ what }`);

  return done;
};

function refuseOffMain() {
  if (git('branch', '--show-current').trim() !== 'main')
    throw new Refusal('the live checkout is not on main');
}

export function refuseMove() {
  if (hasMoved()) throw new Refusal('the shelf has moved already');
  if (existsSync(STATE))
    throw new Refusal('a run stopped halfway; take it back first: --undo');
  const homeless = readdirSync(root).filter((name) => !nextOf(name));
  if (homeless.length)
    throw new Refusal(`no row says where these go: ${ homeless.join(', ') }`);
  refuseOffMain();
  const tree = treeWithBranch();
  if (!git('ls-tree', '-r', '--name-only', tree).includes(MAP))
    throw new Refusal(`${ BRANCH } brings no ${ SHELF_MAP }`);
  refuseUnsaved(tree);

  return tree;
}

function refuseLiving() {
  const alive = living();
  if (alive.length)
    throw new Refusal(
      `still running:\n${ alive.map(({ line }) => `  ${ line }`).join('\n') }`,
    );
}

export function move() {
  refuseLiving();
  const tree = refuseMove();
  const state: State = {
    copy: join(DATA, new Date().toISOString().replace(/[:.]/g, '-')),
    jobs: shelfJobs(),
  };
  save(state);
  step(
    `the jobs wait: ${ state.jobs.map((job) => job.label).join(', ') || 'none' }`,
    () => unload(state.jobs),
  );
  step(`a copy is at ${ state.copy }`, () => {
    mkdirSync(state.copy);
    run('cp', [ '-Rp', `${ realpathSync(root) }/.`, state.copy ]);
  });
  const tracked = trackedNow();
  step('every entry is in its folder', () => {
    for (const name of readdirSync(root))
      moveEntry(join(root, name), nextOf(name) ?? '', tracked);
  });
  step('each file is the same as in the copy', () =>
    compare(state.copy, false, tracked),
  );
  step('the new paths are on main', () => {
    commitTree(state, tree, `${ SUBJECT }\n\nAgent: codie`, (path) =>
      swap(path, 'from', 'to'),
    );
  });
  step('git moved its own files whole', () =>
    compare(state.copy, true, tracked),
  );
  step(
    'main is pushed; x, sline, the plugin and herdr’s mods run the new code',
    refresh,
  );
  step('the jobs run again', () => load(state.jobs));
}

// what would stop the way back, read before anything is closed for it
export function refuseUndo() {
  if (!existsSync(STATE)) throw new Refusal('no move to take back');
  refuseOffMain();
  const { landing, sha } = JSON.parse(readFileSync(STATE, 'utf8')) as State;
  if (sha && !landing && isOnMain(sha)) refuseUnsaved(treeWithout(sha).tree);
}

export function undo() {
  if (!existsSync(STATE)) throw new Refusal('no move to take back');
  const state = JSON.parse(readFileSync(STATE, 'utf8')) as State;
  refuseLiving();
  refuseOffMain();
  finishLanding(state);
  const { sha } = state;
  const isLanded = sha ? isOnMain(sha) : false;
  const { tree, unsure } =
    sha && isLanded ? treeWithout(sha) : { tree: null, unsure: [] };
  if (tree) refuseUnsaved(tree);
  // a commit cut off by a power loss or a full disk: it takes the old files away before it writes the new ones
  else if (sha) {
    const gone = unsaved(changedBy('HEAD', sha)).filter(
      (path) => !existsSync(join(FRAME, path)),
    );
    if (gone.length)
      git('restore', '--staged', '--worktree', '--source=HEAD', '--', ...gone);
    refuseUnsaved(sha);
  }
  step('the jobs wait', () => unload(state.jobs));
  // the same tree: an undo that stopped after its commit
  if (tree && tree !== git('rev-parse', 'HEAD^{tree}').trim())
    step('the old paths are on main', () =>
      commitTree(
        state,
        tree,
        `${ SUBJECT }, taken back\n\nAgent: codie`,
        (path) => swap(path, 'to', 'from'),
      ),
    );
  step('every entry is back on the root, new ones too', () => {
    const tracked = trackedNow();

    for (const name of made) {
      const dir = join(root, name);
      if (!existsSync(dir)) continue;

      for (const entry of readdirSync(dir))
        // finder leaves one in each folder it shows
        if (entry === '.DS_Store') unlinkSync(join(dir, entry));
        else moveEntry(join(dir, entry), join(root, entry), tracked);
      dropEmpty(dir);
    }

    // a home outside the shelf
    for (const { from, to } of moving)
      if (!inside(to, root) && existsSync(to)) {
        moveEntry(to, from, tracked);
        dropEmpty(to);
      }
  });
  step(
    'main is pushed; x, sline, the plugin and herdr’s mods run the old code',
    refresh,
  );
  step('the jobs run again', () => load(state.jobs));
  renameSync(STATE, `${ state.copy }.json`);

  for (const path of unsure)
    console.log(
      `🟡 ${ path } changed on main where the move had: main’s words stay, so read it`,
    );
  if (sha && isLanded)
    for (const at of newPathsLeft(sha))
      console.log(`🟡 ${ at } still names a new place: main wrote it since`);

  for (const name of made)
    if (existsSync(join(root, name)))
      console.log(`🟡 ${ join(root, name) } still holds a file git keeps there`);
  console.log(`the shelf is as it was; the copy stays at ${ state.copy }`);
}

if (import.meta.main) {
  const [ flag ] = process.argv.slice(2);
  // it never dies between two files
  process.on('SIGINT', () => {});
  try {
    if (flag === '--apply') {
      move();
      console.log('the shelf has moved. start herdr');
    } else if (flag === '--undo') undo();
    else {
      for (const name of readdirSync(root))
        console.log(
          `${ name } → ${ nextOf(name)?.replace(HOME, '~') ?? '🔴 no row' }`,
        );
      refuseLiving();
      refuseMove();
      console.log('nothing moved. --apply moves it');
    }
  } catch (error) {
    const isRefused = error instanceof Refusal;
    console.log(`🔴 ${ (error as Error).message }`);
    console.log(
      isRefused
        ? 'nothing moved'
        : `stopped here. the way back: bun ${ import.meta.path } --undo`,
    );
    process.exit(isRefused ? 2 : 1);
  }
}

/* Types */

type Blob = { mode: string; oid: string };
type Clash = { 1?: Blob; 2?: Blob; 3?: Blob };
type Program = { command: string; parent: number; pid: number };
export type Job = { label: string; plist: string };
// `sha`: the commit with the new paths. `landing`: a commit on its way to main, and the unsaved lines that wait for it
type State = {
  copy:     string;
  jobs:     Job[];
  landing?: {
    // `merged`: a file the commit edits too, with its unsaved lines in it
    files: { backup: string; from: string; merged?: string; to: string }[];
    sha:   string;
  };
  sha?: string;
};
