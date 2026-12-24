import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { gitEnv } from './git-fixture.ts';
import { fixture, realGo, suite } from './test-vm-go-kit.ts';

describe('the vm leg', () => {
  test('runs the suite in the guest on its own tree and leaves no ref or tree behind', () => {
    const { calls, guestRefs, guestRuns, leg, run } = fixture();

    const got = run(suite);

    expect(got.status, got.stderr).toBe(0);
    expect(calls('go')).toEqual([
      'guest test -count=1 ./... -parallel 7 | good',
    ]);
    expect(got.stdout).toContain('ok  \tm');
    expect(leg()).toBe('vm');
    expect(guestRefs()).toBe('');
    expect(guestRuns()).toEqual([]);
  });

  test.each([
    [
      'another run still in its window marks the row vm-overlap',
      2,
      'vm-overlap',
    ],
    [
      'a killed run, its start past the leg bound with no end, marks nothing',
      600,
      'vm',
    ],
  ])('%s', (_name, ageSeconds, want) => {
    const { leg, run, windows } = fixture();
    mkdirSync(dirname(windows), { recursive: true });
    writeFileSync(
      windows,
      `start ${ Math.floor(Date.now() / 1000) - ageSeconds } 1-other\n`,
    );

    run(suite);

    expect(leg()).toBe(want);
  });

  test('two runs at once each test their own commit and leave nothing behind', async () => {
    // a cold vm: both first runs race to make its bare repo (ci, 2026-11-30)
    const { calls, code, guestRefs, guestRuns, runAsync } = fixture();
    // two threads' commits: each its own index, as each hook's GIT_INDEX_FILE names it
    const staged = (body: string) => {
      const index = join(code, `.git/index-${ body }`);
      writeFileSync(join(code, 'm/v.txt'), body);
      spawnSync('git', [ 'add', 'm/v.txt' ], {
        cwd:     code,
        env:     { ...gitEnv(), GIT_INDEX_FILE: index },
        timeout: 10_000,
      });

      return index;
    };
    const one = staged('one');
    const two = staged('two');
    const reports = [ join(code, '../report-one'), join(code, '../report-two') ];
    const [ first, second ] = [ one, two ].map((index, n) =>
      runAsync([ '--index', ...suite ], {
        GIT_INDEX_FILE:    index,
        GO_SLEEP:          '3',
        TEST_VM_GO_REPORT: reports[ n ],
      }),
    );

    expect(await Promise.all([ first, second ])).toEqual([ 'exit 0', 'exit 0' ]);
    expect(calls('go').sort()).toEqual([
      'guest test -count=1 ./... -parallel 7 | one',
      'guest test -count=1 ./... -parallel 7 | two',
    ]);
    // side by side, never one after the other: each suite sleeps 3 s
    const [ a, b ] = readFileSync(join(code, '../go.calls.starts'), 'utf8')
      .trim()
      .split('\n')
      .map(Number);
    expect(Math.abs((a ?? 0) - (b ?? 99))).toBeLessThanOrEqual(1);
    expect(
      reports.map((path) => readFileSync(path, 'utf8').split('\t')[ 0 ]),
    ).toEqual([ 'vm-overlap', 'vm-overlap' ]);
    expect(guestRefs()).toBe('');
    expect(guestRuns()).toEqual([]);
  });

  test("the suite's children hold neither the slot lock nor the deps lock", () => {
    const { code, run } = fixture();

    run(suite);

    expect(existsSync(join(code, '../go.calls.fds'))).toBe(false);
  });

  test('a run leaves its parent as refs/base/head, for the next push to negotiate against', () => {
    const { git, guestGit, run } = fixture();

    run(suite);

    expect(guestGit('rev-parse', 'refs/base/head')).toBe(
      git('rev-parse', 'HEAD').stdout.trim(),
    );
  });

  test('a run that starts the second the last one ended marks no overlap', async () => {
    const { leg, run, windows } = fixture();
    mkdirSync(dirname(windows), { recursive: true });
    await new Promise((done) => setTimeout(done, 1000 - (Date.now() % 1000)));
    const now = Math.floor(Date.now() / 1000);
    writeFileSync(windows, `start ${ now - 5 } 1-other\nend ${ now } 1-other\n`);

    run(suite);

    expect(leg()).toBe('vm');
  });

  test('two runs of the same tree get two refs', () => {
    const { calls, run } = fixture();

    run(suite);
    run(suite);

    // the run id names its ref, refs/runs/<id>
    const runIds = calls('ssh')
      .filter((line) => line.includes('bash -l -s -- '))
      .map((line) => line.split('bash -l -s -- ')[ 1 ]?.split(' ')[ 0 ]);
    expect(new Set(runIds).size).toBe(2);
  });

  test.each([
    [ 'lane', "x lane commit's go step" ],
    [ 'hook', "x lane commit's step inside an index copy" ],
  ] as const)(
    'through %s (%s), a commit tests its staged file, never the unstaged edit beside it',
    (door, _name) => {
      const { budget, calls, code, git } = fixture();
      writeFileSync(join(code, 'm/v.txt'), 'fine');
      git('add', 'm/v.txt');
      writeFileSync(join(code, 'm/v.txt'), 'bad');

      const { got, rows } = budget(suite, {}, door);

      expect(got.status, got.stderr).toBe(0);
      expect(calls('go')).toEqual([
        'guest test -count=1 ./... -parallel 7 | fine',
      ]);
      expect(rows.map((row) => row[ 9 ])).toEqual([ 'vm' ]);
    },
  );

  test('a by-hand run tests the working tree, as the mac would', () => {
    const { calls, code, run } = fixture();
    writeFileSync(join(code, 'm/v.txt'), 'bad');

    const got = run(suite);

    expect(got.status).toBe(1);
    expect(calls('go')).toEqual([
      'guest test -count=1 ./... -parallel 7 | bad',
    ]);
  });

  test('a ctrl-c on a by-hand run stops it, with no re-run on the mac', async () => {
    const { calls, runInterrupted } = fixture();

    const exit = await runInterrupted(suite);

    expect(exit).toBe(130);
    expect(calls('go').filter((line) => line.startsWith('mac'))).toEqual([]);
  }, 30_000);

  test('a by-hand run carries an unstaged edit outside the module, a file its tests read', () => {
    const { code, git, run } = fixture();
    writeFileSync(join(code, 'reads.txt'), 'committed');
    git('add', 'reads.txt');
    git('commit', '-q', '-m', 'a file x/go tests read');
    writeFileSync(join(code, 'reads.txt'), 'unstaged');

    run(suite, { READ: '../reads.txt' });

    expect(readFileSync(join(code, '../go.calls.read'), 'utf8')).toBe(
      'unstaged',
    );
  });
});

describe('a guest disk that fills with go builds', () => {
  test.each([
    [ 'under 5 GB free, in the long turn: cleared', 4, 'long', '', true ],
    [
      'under 5 GB free, in a commit gate: cleared',
      4,
      'checkout gate',
      '',
      true,
    ],
    [ 'under 5 GB free, no turn held: left', 4, '', '', false ],
    [
      'under 5 GB free, a batch run without its turn: left',
      4,
      'none',
      '',
      false,
    ],
    [ 'under 5 GB free, another run in its slot: left', 4, 'long', '3', false ],
    [ '5 GB free: left', 5, 'long', '', false ],
  ])('%s', async (_name, guestFreeGb, held, busySlot, isCleared) => {
    const { calls, guest, leg, run } = fixture({ guestFreeGb });
    mkdirSync(join(guest, 'runs'));
    const holder = busySlot
      ? spawn('python3', [
          '-c',
          'import fcntl, sys, time; f = open(sys.argv[1], "w"); fcntl.flock(f, fcntl.LOCK_EX); print("held", flush=True); time.sleep(20)',
          join(guest, `runs/slot-${ busySlot }.lock`),
        ])
      : undefined;
    if (holder)
      await new Promise((done) => {
        holder.stdout.once('data', done);
      });

    const got = run(suite, { GATE_QUEUE_HELD: held });
    holder?.kill();

    expect(got.status, got.stderr).toBe(0);
    expect(leg()).toBe('vm');
    expect(
      calls('go').filter((call) => call.includes('clean -cache')),
    ).toHaveLength(isCleared ? 1 : 0);
    expect(got.stderr.includes('build cache is cleared')).toBe(isCleared);
  });
});

test('a failing test in the vm exits non-zero and prints its name as go test does on the mac', () => {
  const { code, run } = fixture({ realGoInGuest: true });
  writeFileSync(join(code, 'm/v.txt'), 'bad');
  const onMac = spawnSync(realGo, [ 'test', '-count=1', './...' ], {
    cwd:      join(code, 'm'),
    encoding: 'utf8',
    env:      { ...process.env, GOFLAGS: '-buildvcs=false' },
    timeout:  50_000,
  });

  const got = run(suite);

  expect(onMac.status).toBe(1);
  expect(got.status).not.toBe(0);
  const failLines = (out: string) =>
    out
      .split('\n')
      .filter((line) => line.startsWith('--- FAIL'))
      .map((line) => line.replace(/ \([0-9.]+s\)$/, ''));
  expect(failLines(got.stdout)).toEqual([ '--- FAIL: TestV' ]);
  expect(failLines(onMac.stdout)).toEqual(failLines(got.stdout));
}, 60_000);
