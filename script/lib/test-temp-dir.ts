// a test run's own TMPDIR: every fixture dir its tests and their children leave goes with the run, and before it every program
// the run started. one left alive would lose its stand-ins with the folder and find the Mac's own command by the same name
// (29 Dec 2026: one quit dima's herdr). `script/test-bun.ts` and `bun run mods:test` each call setup.
// `test-temp-dir.ts <folder> <pid> <its start>` is the keeper: it does the same for a run that was killed hard
import { dlopen } from 'bun:ffi';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RUN_DIR = /^ftr-(\d+)-[0-9a-f]{4}$/;
const KILLED_RUN_MIN_AGE_MS = 3_600_000;

// a detached child may still write, so a leftover dir is named and a green run stays green
function removeOrLog(dir: string) {
  try {
    rmSync(dir, { force: true, maxRetries: 3, recursive: true });
  } catch (error) {
    console.error(`test temp dir left behind: ${ dir }: ${ String(error) }`);
  }
}

function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

// the age guards a reused pid
function sweepKilledRuns(base: string) {
  for (const name of readdirSync(base)) {
    const pid = name.match(RUN_DIR)?.[ 1 ];
    if (!pid || isProcessAlive(Number(pid))) continue;
    const dir = join(realpathSync(base), name);
    // a peer run may sweep the same dir first
    const modified = statSync(dir, { throwIfNoEntry: false })?.mtimeMs;
    if (!modified || Date.now() - modified < KILLED_RUN_MIN_AGE_MS) continue;
    const run = { dir, runner: { pid: Number(pid), started: 0 } };
    // a program that would not end holds its folder
    if (!programsOf(run).length) removeOrLog(dir);
  }
}

/* The programs of a run */

// a run's programs carry a sandbox that allows everything but the reading of one file: the kernel hands it to each child and never
// takes it off, not in a group or a session of its own, not once the parent is gone. nothing is known by a name or a command line
const SANDBOX = '/usr/bin/sandbox-exec';
const MARK = 'mark';
const BESIDE = 'beside';
const TOLD = 'told';
// a run inside a run: its programs carry the mark of each
const runDirs = () => process.env.TEST_RUN_DIRS?.split(':') ?? [];
// ps is setuid and starts in no sandbox. a sandbox starts in none either: the runner's own then carries every mark, any other is
// found by its parents alone
const profileOf = (dirs: string[]) => `(version 1)
(allow default)
(deny file-read-data ${ dirs.map((dir) => `(literal "${ dir }/${ MARK }")`).join(' ') })
(allow process-exec* (literal "/bin/ps") (literal "${ SANDBOX }") (with no-sandbox))`;
export const putMark = (dir: string) => {
  for (const name of [ MARK, BESIDE ]) writeFileSync(join(dir, name), '');
};
// what a command starts with, so that its programs are known
export const markOf = (...dirs: string[]) =>
  existsSync(SANDBOX) ? [ SANDBOX, '-p', profileOf(dirs) ] : [];

function programsOnMac(): Reader {
  const lib = dlopen('libSystem.B.dylib', {
    proc_listpids: { args: [ 'u32', 'u32', 'ptr', 'i32' ], returns: 'i32' },
    proc_pidinfo:  {
      args:    [ 'i32', 'i32', 'u64', 'ptr', 'i32' ],
      returns: 'i32',
    },
    // the path is a variadic argument, which lies on the stack: five words fill the registers before it
    sandbox_check: {
      args: [
        'i32',
        'cstring',
        'i32',
        'u64',
        'u64',
        'u64',
        'u64',
        'u64',
        'cstring',
      ],
      returns: 'i32',
    },
  }).symbols;
  const UID_ONLY = 4;
  const BSD_INFO = 3;
  const PATH_NO_REPORT = 0x4000_0001;
  const ZOMBIE = 5;
  const bytes = new Uint8Array(136);
  const info = new DataView(bytes.buffer);
  const refuses = (pid: number, path: string) =>
    lib.sandbox_check(
      pid,
      Buffer.from('file-read-data\0'),
      PATH_NO_REPORT,
      0,
      0,
      0,
      0,
      0,
      Buffer.from(`${ path }\0`),
    ) !== 0;
  const read = (pid: number) =>
    lib.proc_pidinfo(pid, BSD_INFO, 0, bytes, bytes.length) === bytes.length &&
    info.getUint32(4, true) !== ZOMBIE
      ? {
          group:  info.getUint32(100, true),
          parent: info.getUint32(16, true),
          pid,
          started:
            Number(info.getBigUint64(120, true)) * 1e6 +
            Number(info.getBigUint64(128, true)),
        }
      : null;

  return {
    // some of the Mac's own refuse every question, or every file of a folder (fontd, under /private/tmp): they refuse the file
    // beside the mark too. and with the mark's file gone every program refuses it, so this one, which never carries the mark,
    // answers last: it refuses → nobody is marked
    markedOf: (pids, dir) => {
      const mark = join(dir, MARK);
      const marked = pids.filter(
        (pid) => refuses(pid, mark) && !refuses(pid, join(dir, BESIDE)),
      );

      return refuses(process.pid, mark) ? [] : marked;
    },
    list: () => {
      const pids = new Int32Array(16_384);
      const size = lib.proc_listpids(
        UID_ONLY,
        process.getuid?.() ?? 0,
        pids,
        pids.byteLength,
      );

      return [ ...pids.subarray(0, size / 4) ].flatMap((pid) => read(pid) ?? []);
    },
    read,
  };
}

function programsOnLinux(): Reader {
  const read = (pid: number) => {
    try {
      const stat = readFileSync(`/proc/${ pid }/stat`, 'utf8');
      // the name in brackets may hold spaces
      const [ state, parent, group, ...rest ] = stat
        .slice(stat.lastIndexOf(')') + 2)
        .split(' ');

      return state === 'Z'
        ? null
        : {
            group:   Number(group),
            parent:  Number(parent),
            pid,
            started: Number(rest[ 16 ]),
          };
    } catch {
      return null;
    }
  };

  return {
    // the environment a program started with names each run it is in
    markedOf: (pids, dir) =>
      pids.filter((pid) => {
        try {
          return readFileSync(`/proc/${ pid }/environ`, 'utf8')
            .split('\0')
            .find((line) => line.startsWith('TEST_RUN_DIRS='))
            ?.slice('TEST_RUN_DIRS='.length)
            .split(':')
            .includes(dir);
        } catch {
          return false;
        }
      }),
    list: () =>
      readdirSync('/proc')
        .filter((name) => /^\d+$/.test(name))
        .flatMap((name) => read(Number(name)) ?? []),
    read,
  };
}

let reader: Reader | null = null;
const programs = () =>
  (reader ??=
    process.platform === 'darwin' ? programsOnMac() : programsOnLinux());

// the run's programs: the marked, whatever descends from the runner or from one of them, and the groups they lead. none is
// older than the runner, and that holds whatever the mark says
export function programsOf(
  { dir, runner }: Run,
  { list, markedOf }: Pick<Reader, 'list' | 'markedOf'> = programs(),
) {
  const alive = list();
  const isRunnerThere = alive.some(
    ({ pid, started }) => pid === runner.pid && started === runner.started,
  );
  const others = alive.filter(
    ({ pid, started }) =>
      started >= runner.started &&
      ![ process.pid, runner.keeper, runner.pid ].includes(pid),
  );
  const pids = others.map(({ pid }) => pid);
  const mine = new Set(markedOf(pids, dir));

  for (let size = -1; size !== mine.size;) {
    size = mine.size;

    for (const { group, parent, pid } of others)
      if (
        mine.has(parent) ||
        mine.has(group) ||
        (isRunnerThere && parent === runner.pid)
      )
        mine.add(pid);
  }

  return others.filter(({ pid }) => mine.has(pid));
}

// a pid that went to another program since is left alone
export function signalTo(
  { pid, started }: Program,
  signal: NodeJS.Signals,
  read = programs().read,
) {
  if (read(pid)?.started !== started) return;
  try {
    process.kill(pid, signal);
  } catch {}
}

const TRY_MS = 25;
// every program is stopped before the first one ends: a stopped one starts nothing, and an ended one takes the way to its
// children with it. whoever is still there after half a second is handed back: the cap's hard kill comes at one
export function endPrograms(
  find: () => Program[],
  {
    signal = signalTo,
    tries = 16,
  }: {
    signal?: (program: Program, signal: NodeJS.Signals) => unknown;
    tries?:  number;
  } = {},
) {
  for (let i = 0; i < tries; i++) {
    const seen = new Map<string, Program>();
    const fresh = () =>
      find().filter(({ pid, started }) => !seen.has(`${ pid } ${ started }`));

    for (let found = fresh(); found.length; found = fresh())
      for (const program of found) {
        seen.set(`${ program.pid } ${ program.started }`, program);
        signal(program, 'SIGSTOP');
      }
    if (!seen.size) return [];

    for (const program of seen.values()) signal(program, 'SIGKILL');
    Bun.sleepSync(TRY_MS);
  }

  return find();
}

export function endRun(run: Run, left: Program[]) {
  if (!left.length) {
    removeOrLog(run.dir);

    return;
  }
  // the way to the Mac's own commands stays shut: the sweep takes the folder once that program is gone
  console.error(
    `test run: ${ left.map(({ pid }) => pid).join(', ') } will not end, so its folder stays: ${ run.dir }`,
  );
  writeFileSync(join(run.dir, TOLD), '');
}

function finish(run: Run) {
  // a test may have emptied the folder, and with the mark's file gone nobody is marked
  mkdirSync(run.dir, { recursive: true });
  putMark(run.dir);
  endRun(
    run,
    endPrograms(() => programsOf(run)),
  );
}

export function setup() {
  sweepKilledRuns(tmpdir());
  // short: a unix socket path under it caps at 104 bytes
  const runDir = join(
    tmpdir(),
    `ftr-${ process.pid }-${ randomBytes(2).toString('hex') }`,
  );
  mkdirSync(runDir, { mode: 0o700 });
  const dir = realpathSync(runDir);
  putMark(dir);
  const own = programs().read(process.pid);
  if (!own) throw new Error('this run can not read its own start time');
  // in a session of its own and with the environment from before, it is none of the run's programs. its input ends with this run
  const keeper = spawn(
    process.execPath,
    [ import.meta.path, dir, String(own.pid), String(own.started) ],
    { detached: true, stdio: [ 'pipe', 'inherit', 'inherit' ] },
  );
  keeper.unref();
  process.env.TMPDIR = runDir;
  const dirs = [ ...runDirs(), dir ];
  process.env.TEST_RUN_DIRS = dirs.join(':');
  const run = { dir, runner: { ...own, keeper: keeper.pid } };

  return {
    end: () => {
      finish(run);
      // held till here: a pipe closed early would end a run at work
      keeper.stdin?.destroy();
    },
    mark: markOf(...dirs),
  };
}

if (import.meta.main) {
  const [ dir = '', pid = '', started = '' ] = process.argv.slice(2);

  for await (const _ of Bun.stdin.stream());
  if (existsSync(dir) && !existsSync(join(dir, TOLD)))
    finish({ dir, runner: { pid: Number(pid), started: Number(started) } });
}

/* Types */

type Program = { group: number; parent: number; pid: number; started: number };
type Reader = {
  list:     () => Program[];
  markedOf: (pids: number[], dir: string) => number[];
  read:     (pid: number) => Program | null;
};
type Run = {
  dir:    string;
  runner: { keeper?: number; pid: number; started: number };
};
