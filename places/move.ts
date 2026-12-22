#!/usr/bin/env bun
// move.ts [--apply | --undo] — gives each entry of the shelf its next home by table.ts, brings the commit with the new paths
// into the live checkout, and back. bare, it lists. from a plain terminal, after a halt: it refuses while anything that could
// still write the shelf lives. `--undo` works from any step a run stopped at, on the shelf as it stands, never from the copy
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { hasMoved, HOME, onDisk } from './check.ts';
import { SHELF, SHELF_FOLDERS, SHELF_MAP, SHELF_PLACES } from './table.ts';

// the branch that waits with the new paths, and what the commit it becomes is called
const BRANCH = 'codie/FRM-777-shelf-places';
const SUBJECT =
  '🔧 shelf: every entry in its folder, every program on the new path';
const DATA = onDisk('~/.local/state/x/shelf-move');
const STATE = join(DATA, 'state.json');
const FRAME = onDisk('~/frame');
const root = onDisk(SHELF);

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

class Refusal extends Error {}

function run(cmd: string, args: string[], cwd = FRAME) {
  const done = spawnSync(cmd, args, {
    cwd,
    encoding:  'utf8',
    maxBuffer: 1 << 28,
  });
  if (done.status !== 0)
    throw new Error(
      `${ [ cmd, ...args ].join(' ') }: ${ (done.stderr || done.stdout || String(done.error ?? '')).trim() }`,
    );

  return done.stdout;
}
const git = (...args: string[]) => run('git', args);

/* What still lives */

// each program that may write the shelf, by the name a person knows it by
function living() {
  const names = new Map(
    globSync('*.json', { cwd: join(HOME, '.claude/sessions') }).map((file) => {
      const { name, pid } = JSON.parse(
        readFileSync(join(HOME, '.claude/sessions', file), 'utf8'),
      ) as { name?: string; pid: number };

      return [ pid, name ] as const;
    }),
  );
  const rows = run('ps', [ '-axww', '-o', 'pid=,command=' ])
    .split('\n')
    .flatMap((line) => {
      const [ , pid, command = '' ] = /^\s*(\d+)\s+(.*)$/.exec(line) ?? [];

      return pid ? [{ command, pid: Number(pid) }] : [];
    });
  if (!rows.length) throw new Error('ps named no program');

  return rows.flatMap(({ command, pid }) => {
    // the thread this runs in counts too: it would be moving its own files
    if (/(^|\/)claude( |$)|\/claude\/versions\//.test(command))
      return [ `the thread ${ names.get(pid) ?? 'with no name' } (${ pid })` ];
    if (/^\/.*\/Herdr\.app\/Contents\/MacOS\/Herdr( |$)/.test(command))
      return [ `herdr’s window (${ pid }): close it` ];
    const watch = /[\w-]*watch[\w-]*\.(sh|ts|py)\b/.exec(command)?.[ 0 ];
    if (watch) return [ `the watch script ${ watch } (${ pid })` ];

    return /\.claude\/shelf\//.test(command)
      ? [ `a program on the shelf (${ pid }): ${ command.slice(0, 80) }` ]
      : [];
  });
}

/* The launchd jobs whose code names the shelf */

const service = (label: string) => `gui/${ process.getuid?.() }/${ label }`;
const isLoaded = (label: string) =>
  spawnSync('launchctl', [ 'print', service(label) ]).status === 0;

function shelfJobs() {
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

      return texts.some((file) => readFileSync(file, 'utf8').includes('shelf'));
    })
    .filter(({ label }) => isLoaded(label));
}

const unload = (jobs: Job[]) => {
  for (const { label } of jobs) {
    if (!isLoaded(label)) continue;
    // a job in the middle of its run answers «in progress» and leaves when it ends
    spawnSync('launchctl', [ 'bootout', service(label) ]);
    const until = Date.now() + 10_000;

    while (isLoaded(label) && Date.now() < until) Bun.sleepSync(200);
    if (isLoaded(label)) throw new Error(`${ label } is still loaded`);
  }
};
const load = (jobs: Job[]) => {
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

// the tree the branch and today's HEAD make together
function treeWith(base: string | null, theirs: string) {
  const merged = spawnSync(
    'git',
    [
      'merge-tree',
      '--write-tree',
      ...(base ? [ `--merge-base=${ base }` ] : []),
      'HEAD',
      theirs,
    ],
    { cwd: FRAME, encoding: 'utf8' },
  );
  if (merged.status !== 0)
    throw new Refusal(
      `${ theirs } and main disagree on a file:\n${ merged.stdout.split('\n').slice(1, 6).join('\n') }`,
    );

  return merged.stdout.trim();
}

function refuseUnsaved(tree: string) {
  const code = unsaved(changedBy('HEAD', tree)).filter((path) => !isData(path));
  if (code.length)
    throw new Refusal(
      `main holds unsaved changes the commit would touch: ${ code.join(', ') }`,
    );
}

const isOnMain = (sha: string) =>
  spawnSync('git', [ 'merge-base', '--is-ancestor', sha, 'HEAD' ], {
    cwd: FRAME,
  }).status === 0;

// the unsaved lines go back: to the new place once the commit is on main, else to where they were
function finishLanding(state: State) {
  if (!state.landing) return;
  const { files, sha } = state.landing;
  const isLanded = isOnMain(sha);

  for (const { backup, from, to } of files) {
    const path = isLanded ? to : from;
    const has = existsSync(path) ? readFileSync(path) : null;
    const isPlain =
      !has ||
      spawnSync('git', [ 'diff', '--quiet', 'HEAD', '--', path ], { cwd: FRAME })
        .status === 0;
    if (has?.equals(readFileSync(backup))) continue;
    // written to since a run died here: both are kept
    const target = isPlain ? path : `${ path }.unsaved`;
    if (!isPlain)
      console.log(
        `🟡 ${ path } was written to since; its earlier lines are in ${ target }`,
      );
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(backup, target);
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
    spawnSync('git', [ 'config', '--get', 'commit.gpgsign' ], {
      cwd:      FRAME,
      encoding: 'utf8',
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

    return { backup, from: join(FRAME, path), to: homeOf(join(FRAME, path)) };
  });
  state.landing = { files, sha };
  // known before main has it, so a run that dies in between can go on from here
  state.sha ??= sha;
  save(state);
  try {
    if (paths.length)
      git('restore', '--staged', '--worktree', '--source=HEAD', '--', ...paths);
    // in a process group of its own: Ctrl-C never leaves half of the files changed
    run('perl', [
      '-e',
      'setpgrp(0, 0); exec @ARGV',
      'git',
      'merge',
      '--ff-only',
      '--quiet',
      sha,
    ]);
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
  run('x', [ 'plugin', 'bump', 'x', '--apply' ]);
  const mods = join(HOME, '.config/herdr-app/mods');

  for (const file of globSync('home/.config/herdr-app/mods/*/mod.json', {
    cwd: FRAME,
  })) {
    const mod = basename(dirname(file));
    if (existsSync(join(mods, mod)))
      run('bun', [ 'run', 'herdr-mods:land', mod ]);
  }
}

/* The two ways */

const save = (state: State) => {
  mkdirSync(DATA, { recursive: true });
  writeFileSync(STATE, `${ JSON.stringify(state, null, 2) }\n`);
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

function refuseMove() {
  if (hasMoved()) throw new Refusal('the shelf has moved already');
  if (existsSync(STATE))
    throw new Refusal('a run stopped halfway; take it back first: --undo');
  const homeless = readdirSync(root).filter((name) => !nextOf(name));
  if (homeless.length)
    throw new Refusal(`no row says where these go: ${ homeless.join(', ') }`);
  refuseOffMain();
  const tree = treeWith(null, BRANCH);
  if (
    !git('ls-tree', '-r', '--name-only', tree).includes(
      `home/.claude/shelf/${ SHELF_MAP }`,
    )
  )
    throw new Refusal(`${ BRANCH } brings no ${ SHELF_MAP }`);
  refuseUnsaved(tree);

  return tree;
}

function refuseLiving() {
  const alive = living();
  if (alive.length)
    throw new Refusal(
      `still running:\n${ alive.map((line) => `  ${ line }`).join('\n') }`,
    );
}

function move() {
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
  console.log(
    'the shelf has moved. commit the plugin’s new version, then start herdr',
  );
}

function undo() {
  if (!existsSync(STATE)) throw new Refusal('no move to take back');
  const state = JSON.parse(readFileSync(STATE, 'utf8')) as State;
  refuseLiving();
  refuseOffMain();
  finishLanding(state);
  const { sha } = state;
  const isLanded = sha ? isOnMain(sha) : false;
  const tree = sha && isLanded ? treeWith(sha, `${ sha }^`) : null;
  if (tree) refuseUnsaved(tree);
  // a commit cut off by a power loss
  else if (sha) refuseUnsaved(sha);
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
  console.log(
    `the shelf is as it was. commit the plugin’s new version; the copy stays at ${ state.copy }`,
  );
}

if (import.meta.main) {
  const [ flag ] = process.argv.slice(2);
  // Ctrl-C ends the program a step runs, so the step fails and says the way back; this one never dies between two files
  process.on('SIGINT', () => {});
  try {
    if (flag === '--apply') move();
    else if (flag === '--undo') undo();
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

type Job = { label: string; plist: string };
// `sha`: the commit with the new paths. `landing`: a commit on its way to main, and the unsaved lines that wait for it
type State = {
  copy:     string;
  jobs:     Job[];
  landing?: {
    files: { backup: string; from: string; to: string }[];
    sha:   string;
  };
  sha?: string;
};
