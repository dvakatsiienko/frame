import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import { gitEnv, strayFixture, STRAYS } from './git-fixture.ts';
import {
  endPrograms,
  endRun,
  markOf,
  programsOf,
  putMark,
  signalTo,
} from './test-temp-dir.ts';

const root = join(import.meta.dirname, '../..');
// what a run of our tests is made of
const RUNNER = [
  'bunfig.toml',
  'script/test-bun.ts',
  'script/lib/test-bun-preload.ts',
  'script/lib/test-files.ts',
  'script/lib/test-temp-dir.ts',
];
const RUN_DIR = /^ftr-\d+-[0-9a-f]{4}$/;
const CHILD_RUN_TIMEOUT = 120_000;

// a child's file is no file of the commit this run may be the step of (script/test-commit.sh)
function childEnv(temp: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TMPDIR:  temp,
    X_STATE: ownTempDir(),
  };
  delete env.TEST_COMMIT_RUNNING;
  delete env.TEST_COMMIT_SLOW;

  return env;
}

function ownTempDir() {
  return mkdtempSync(join(tmpdir(), 'temp-dir-own-'));
}

// a repo of one test and the real runner, so a row reads the seam every run goes through
function fixtureDir(testSource: string) {
  const dir = mkdtempSync(join(tmpdir(), 'temp-dir-fixture-'));
  mkdirSync(join(dir, 'script/lib'), { recursive: true });

  for (const path of RUNNER) copyFileSync(join(root, path), join(dir, path));
  writeFileSync(join(dir, 'fixture.test.ts'), testSource);
  spawnSync('git', [ 'init', '-q' ], {
    cwd:     dir,
    env:     gitEnv(),
    timeout: 10_000,
  });

  return dir;
}

function runChild(fixture: string, temp: string) {
  return spawnSync('bun', [ 'script/test-bun.ts' ], {
    cwd:      fixture,
    encoding: 'utf8',
    env:      childEnv(temp),
    timeout:  10_000,
  });
}

const LEAKY_TEST = `
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('leaks', () => { mkdtempSync(join(tmpdir(), 'leak-')); });
`;

test('a child process a test spawns reads the run dir', () => {
  const child = spawnSync(process.execPath, [ '-p', 'os.tmpdir()' ], {
    encoding: 'utf8',
    timeout:  10_000,
  }).stdout.trim();

  console.log(`child tmpdir: ${ child }`);
  expect(basename(child)).toMatch(RUN_DIR);
  expect(child).toBe(tmpdir());
});

test(
  'a green run leaves nothing in its temp dir',
  () => {
    const temp = ownTempDir();

    const run = runChild(fixtureDir(LEAKY_TEST), temp);

    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(readdirSync(temp)).toEqual([]);
  },
  CHILD_RUN_TIMEOUT,
);

test(
  'a failed removal only logs, the run stays green',
  () => {
    const temp = ownTempDir();
    const fixture = fixtureDir(`
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('locks a dir the teardown cannot empty', () => {
    const locked = mkdtempSync(join(tmpdir(), 'locked-'));
    writeFileSync(join(locked, 'file'), '');
    chmodSync(locked, 0o500);
});
`);

    const run = runChild(fixture, temp);

    const [ left ] = readdirSync(temp);
    const lockedParent = join(temp, left ?? '');

    for (const name of readdirSync(lockedParent))
      chmodSync(join(lockedParent, name), 0o700);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(run.stdout + run.stderr).toContain('test temp dir left behind');
  },
  CHILD_RUN_TIMEOUT,
);

const HOUR = 3_600_000;

function deadPid() {
  return Number(
    spawnSync(process.execPath, [ '-p', 'process.pid' ], {
      encoding: 'utf8',
      timeout:  10_000,
    }).stdout,
  );
}

function plantDir(temp: string, name: string, ageMs: number) {
  const dir = join(temp, name);
  mkdirSync(dir);
  const when = new Date(Date.now() - ageMs);
  utimesSync(dir, when, when);
}

function runModsChild(temp: string) {
  const bin = mkdtempSync(join(tmpdir(), 'temp-dir-bin-'));
  writeFileSync(
    join(bin, 'claude'),
    '#!/bin/sh\nmktemp -d "$TMPDIR/leak.XXXXXX" >/dev/null\necho tests/a.test.ts:\necho "(pass) ran"\n',
  );
  chmodSync(join(bin, 'claude'), 0o755);
  // a whole run takes gate-queue.sh's long turn on a calm mac: this one has a queue and a load of its own
  writeFileSync(
    join(bin, 'uptime'),
    "#!/bin/sh\necho 'load averages: 1.00 1.00 1.00'\n",
    { mode: 0o755 },
  );
  const env = childEnv(temp);
  delete env.GATE_QUEUE_HELD;
  delete env.MODS_TEST_QUEUED;

  return spawnSync(
    process.execPath,
    [ join(root, 'home/.claude/plugin-x/mods/test.ts'), 'x-mod-guard' ],
    {
      cwd:      root,
      encoding: 'utf8',
      env:      {
        ...env,
        PATH:    `${ bin }:${ process.env.PATH }`,
        X_STATE: join(bin, 'state'),
        X_TEST:  '1',
      },
      timeout: 10_000,
    },
  );
}

const runners = [
  {
    name: 'bun run test',
    run:  (temp: string) => runChild(fixtureDir(LEAKY_TEST), temp),
  },
  { name: 'mods:test', run: runModsChild },
];

test.each(runners)(
  'a $name run sweeps only a dead pid over an hour old',
  ({ run }) => {
    const temp = ownTempDir();
    const dead = deadPid();
    const kept = [
      { ageMs: 2 * HOUR, name: `ftr-${ process.pid }-aaaa` },
      // pid 1 answers «not yours», which still means alive
      { ageMs: 2 * HOUR, name: 'ftr-1-dddd' },
      { ageMs: HOUR / 2, name: `ftr-${ dead }-bbbb` },
      { ageMs: 2 * HOUR, name: `ftr-${ dead }-toolong` },
      { ageMs: 2 * HOUR, name: 'ftr-notes' },
      { ageMs: 2 * HOUR, name: 'memory-load-abc' },
    ];

    for (const { ageMs, name } of kept) plantDir(temp, name, ageMs);
    plantDir(temp, `ftr-${ dead }-cccc`, 2 * HOUR);

    const result = run(temp);

    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(readdirSync(temp).sort()).toEqual(
      kept.map(({ name }) => name).sort(),
    );
  },
  CHILD_RUN_TIMEOUT,
);

test(
  'a mods:test run leaves nothing in its temp dir',
  () => {
    const temp = ownTempDir();

    const run = runModsChild(temp);

    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(readdirSync(temp)).toEqual([]);
  },
  CHILD_RUN_TIMEOUT,
);

// the hard kill leaves the runner no word: its keeper does the same
test.each([ 'SIGINT', 'SIGTERM', 'SIGHUP', 'SIGKILL' ] as const)(
  'a run stopped by %s ends every program it started and takes its folder along, and nobody else’s',
  async (signal) => {
    const temp = ownTempDir();
    const stray = strayFixture();
    const other = strayFixture();
    // a run this one stands in, as `mods:test` in a commit's
    const outer = realpathSync(ownTempDir());
    putMark(outer);
    const child = spawn('bun', [ 'script/test-bun.ts' ], {
      cwd:   fixtureDir(stray.source),
      env:   { ...childEnv(temp), TEST_RUN_DIRS: outer },
      stdio: 'ignore',
    });
    try {
      const exited = once(child, 'exit');
      await vi.waitFor(() => expect(stray.started()).toBe(true), {
        interval: 25,
        timeout:  10_000,
      });
      // the same words on its command line, younger than the run, started by nobody of it
      const stranger = spawn(
        '/bin/bash',
        [ '-c', STRAYS[ 'in a session of its own' ] ],
        {
          detached: true,
          env:      {
            ...process.env,
            NAME: 'stranger',
            PATH: `${ other.mac }:/usr/bin:/bin`,
            PIDS: other.pids,
          },
          stdio: 'ignore',
        },
      );
      await vi.waitFor(() => expect(other.alive()).toEqual([ stranger.pid ]), {
        interval: 25,
        timeout:  5000,
      });
      const pids = programsOf({
        dir:    outer,
        runner: { pid: 0, started: 0 },
      }).map(({ pid }) => pid);
      expect(pids).toContain(stray.lasting());
      expect(pids).not.toContain(stranger.pid);
      child.kill(signal);
      await exited;
      await stray.expectEnded();
      await vi.waitFor(() => expect(readdirSync(temp)).toEqual([]), {
        interval: 25,
        timeout:  5000,
      });
      expect(other.alive()).toEqual([ stranger.pid ]);
    } finally {
      child.kill('SIGKILL');
      stray.stop();
      other.stop();
    }
  },
  CHILD_RUN_TIMEOUT,
);

describe('the programs of a run', () => {
  const run = { dir: '/run', runner: { keeper: 11, pid: 10, started: 100 } };
  const program = (
    pid: number,
    parent: number,
    started = 200,
    group = pid,
  ) => ({
    group,
    parent,
    pid,
    started,
  });
  const pidsOf = (all: ReturnType<typeof program>[], marked: number[]) =>
    programsOf(run, {
      list:     () => all,
      markedOf: (pids) => pids.filter((pid) => marked.includes(pid)),
    }).map(({ pid }) => pid);
  const runner = program(10, 1, 100);

  test('are the marked, their children, the groups they lead and what the runner started, never its keeper', () => {
    expect(
      pidsOf(
        [
          runner,
          program(11, 10),
          program(12, 10),
          program(13, 12),
          program(20, 1),
          program(21, 20),
          program(22, 1, 200, 20),
          program(30, 1),
        ],
        [ 20 ],
      ),
    ).toEqual([ 12, 13, 20, 21, 22 ]);
  });

  // a mark that lies would name the whole Mac
  test('hold nothing older than the runner, whatever the mark says', () => {
    expect(
      pidsOf(
        [ runner, program(5, 1, 99), program(6, 5, 99), program(12, 10) ],
        [ 5, 6 ],
      ),
    ).toEqual([ 12 ]);
  });

  test('a pid that is another program by now, the runner’s own too, is left alone', () => {
    expect(pidsOf([ program(10, 1, 300), program(12, 10, 301) ], [])).toEqual([]);
    const sent = vi.spyOn(process, 'kill').mockReturnValue(true);
    signalTo(program(12, 10), 'SIGKILL', () => program(12, 10, 201));
    expect(sent).not.toHaveBeenCalled();
    signalTo(program(12, 10), 'SIGKILL', () => program(12, 10));
    expect(sent).toHaveBeenCalledWith(12, 'SIGKILL');
    sent.mockRestore();
  });

  test('one that will not end is named, and its folder stays', () => {
    const dir = join(ownTempDir(), 'run');
    mkdirSync(dir);
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sent: string[] = [];
    const left = endPrograms(() => [ program(12, 1) ], {
      signal: ({ pid }, signal) => sent.push(`${ pid } ${ signal }`),
      tries:  1,
    });
    endRun({ ...run, dir }, left);
    expect(sent).toEqual([ '12 SIGSTOP', '12 SIGKILL' ]);
    expect(said.mock.calls).toEqual([
      [ `test run: 12 will not end, so its folder stays: ${ dir }` ],
    ]);
    said.mockRestore();
    expect(existsSync(dir)).toBe(true);
    endRun({ ...run, dir }, []);
    expect(existsSync(dir)).toBe(false);
  });
});

test('the sweep leaves an old folder while a program of its run lives', () => {
  const temp = ownTempDir();
  const old = join(realpathSync(temp), `ftr-${ deadPid() }-eeee`);
  const plant = () => {
    mkdirSync(old, { recursive: true });
    putMark(old);
    const past = new Date(Date.now() - 2 * HOUR);
    utimesSync(old, past, past);
  };
  plant();
  const [ program = '', ...args ] = [ ...markOf(old), '/bin/sleep', '20' ];
  const its = spawn(program, args, {
    env:   { ...process.env, TEST_RUN_DIRS: old },
    stdio: 'ignore',
  });
  try {
    expect(runChild(fixtureDir(LEAKY_TEST), temp).status).toBe(0);
    expect(existsSync(old)).toBe(true);
  } finally {
    its.kill('SIGKILL');
  }
});

test.runIf(process.platform === 'darwin')(
  'with the mark’s file gone nobody is marked',
  () => {
    const dir = ownTempDir();
    const far = { dir, runner: { pid: 0, started: 0 } };
    // every program of the Mac refuses a file that is not there
    expect(programsOf(far)).toEqual([]);
    putMark(dir);
    expect(programsOf(far)).toEqual([]);
    rmSync(join(dir, 'mark'));
    expect(programsOf(far)).toEqual([]);
  },
);

// as fontd does it under /private/tmp: it was named one of the run's (29 Dec 2026)
test.runIf(process.platform === 'darwin')(
  'a program that may read no file of the folder is none of the run’s',
  () => {
    const dir = realpathSync(ownTempDir());
    putMark(dir);
    const [ sandbox = '' ] = markOf(dir);
    const its = spawn(
      sandbox,
      [
        '-p',
        `(version 1)(allow default)(deny file-read-data (regex #"^${ dir }/"))`,
        '/bin/sleep',
        '20',
      ],
      { stdio: 'ignore' },
    );
    try {
      // sandbox-exec becomes the sleep, and only then the profile stands
      Bun.sleepSync(300);
      expect(programsOf({ dir, runner: { pid: 0, started: 0 } })).toEqual([]);
    } finally {
      its.kill('SIGKILL');
    }
  },
);
