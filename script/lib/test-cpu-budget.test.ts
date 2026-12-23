import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';

const script = join(import.meta.dirname, '../test-cpu-budget.sh');
const runner = join(import.meta.dirname, '../test-vm-go.sh');

// a fake go burning a known cpu in its own process, so a row reads a real user + sys and never a sleep
const stubGo = (burnMs: number, printed: string, code: number) => `#!/bin/bash
ms() { local v=$1 m s; m=\${v%%m*}; s=\${v#*m}; s=\${s%s}; s=\${s/,/.}; echo $(( 10#$m * 60000 + 10#\${s%.*} * 1000 + 10#\${s#*.} )); }
while :; do
    times >"$TIMES_FILE"
    { read -r user sys; } <"$TIMES_FILE"
    [ $(( $(ms "$user") + $(ms "$sys") )) -ge ${ burnMs } ] && break
done
echo "$*" >"$TIMES_FILE.args"
echo '${ printed }'
exit ${ code }
`;

function fixture({
  budget = '0\t2026-11-07\tthe fixture line',
  burnMs = 150,
  code = 0,
  printed = 'ok  \tx\t0.150s',
}: {
  budget?:  string;
  burnMs?:  number;
  code?:    number;
  printed?: string;
} = {}) {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'budget-'));
  const copy = join(dir, 'test-cpu-budget.sh');
  copyFileSync(script, copy);
  chmodSync(copy, 0o755);
  copyFileSync(runner, join(dir, 'test-vm-go.sh'));
  chmodSync(join(dir, 'test-vm-go.sh'), 0o755);
  writeFileSync(
    join(dir, 'test-cpu-budget.tsv'),
    `# suite\tcpu-s\tdate\treason\nx-go\t${ budget }`,
  );
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'go'), stubGo(burnMs, printed, code));
  chmodSync(join(bin, 'go'), 0o755);
  // the runner reads the vm stopped, so a run never reaches the real vm-go-test
  writeFileSync(join(bin, 'limactl'), '#!/bin/bash\necho Stopped\n');
  chmodSync(join(bin, 'limactl'), 0o755);
  const slimBin = join(dir, 'git-slim/current/bin');
  mkdirSync(slimBin, { recursive: true });
  writeFileSync(join(slimBin, 'git'), '#!/bin/bash\n');
  chmodSync(join(slimBin, 'git'), 0o755);
  const brewBin = join(dir, 'brew-bin');
  mkdirSync(brewBin);
  writeFileSync(join(brewBin, 'git'), '#!/bin/bash\n');
  chmodSync(join(brewBin, 'git'), 0o755);
  const state = join(dir, 'state');
  const run = (
    args: string[],
    extra: NodeJS.ProcessEnv = {},
    gitBin = slimBin,
    cwd = dir,
  ) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH:       `${ bin }${ delimiter }${ gitBin }${ delimiter }${ process.env.PATH }`,
      TIMES_FILE: join(dir, 'times'),
      X_STATE:    state,
      ...extra,
    };
    if (!('CI' in extra)) delete env.CI;

    return spawnSync(copy, args, {
      cwd,
      encoding: 'utf8',
      env,
      timeout:  10_000,
    });
  };
  const rows = () =>
    existsSync(join(state, 'test-cpu-budget.log'))
      ? readFileSync(join(state, 'test-cpu-budget.log'), 'utf8')
          .trimEnd()
          .split('\n')
          .map((row) => row.split('\t'))
      : [];
  const goArgs = () => readFileSync(join(dir, 'times.args'), 'utf8').trim();

  return { brewBin, dir, goArgs, rows, run, slimBin };
}

const whole = [ 'x-go', 'go', 'test', '-count=1', './...' ];

describe('the runner it hands the suite to', () => {
  test.each([
    [
      'a commit door (--log-only) tests the index alone',
      [ '--log-only', ...whole ],
      '--index go test -count=1 ./...',
    ],
    [ 'a by-hand run tests the working tree', whole, 'go test -count=1 ./...' ],
  ])('%s', (_name, args, handed) => {
    const { dir, run } = fixture({ budget: '9999\t2026-11-07\tno red' });
    writeFileSync(
      join(dir, 'test-vm-go.sh'),
      `#!/bin/bash\necho "$*" >"${ join(dir, 'runner.args') }"\n`,
    );

    run(args);

    expect(readFileSync(join(dir, 'runner.args'), 'utf8').trim()).toBe(handed);
  });

  test.each([
    [ 'a solo vm row past its line goes red', 'vm', 1 ],
    [
      'a vm-overlap row past its line never reds: its number is shared',
      'vm-overlap',
      0,
    ],
  ])('%s', (_name, leg, status) => {
    const { dir, rows, run } = fixture();
    writeFileSync(
      join(dir, 'test-vm-go.sh'),
      `#!/bin/bash\nprintf '${ leg }\\t5000\\n' >"$TEST_VM_GO_REPORT"\necho 'ok  \tx\t1s'\n`,
    );

    const got = run(whole);

    expect(got.status, got.stderr).toBe(status);
    expect(rows()[ 0 ]?.[ 9 ]).toBe(leg);
    expect(Number(rows()[ 0 ]?.[ 3 ])).toBeGreaterThanOrEqual(5);
  });

  test.each([
    [ 'cold', 'vm\\t5000\\tcold', 'cold' ],
    [ 'warm', 'vm\\t5000\\twarm', 'warm' ],
    [ 'a report with no warmth field', 'vm\\t5000', '-' ],
    [ 'a warmth that is neither word', 'vm\\t5000\\tlukewarm', '-' ],
  ])('the row reads the vm run %s', (_name, report, want) => {
    const { dir, rows, run } = fixture({
      budget: '9999\t2026-11-07\tno red',
    });
    writeFileSync(
      join(dir, 'test-vm-go.sh'),
      `#!/bin/bash\nprintf '${ report }\\n' >"$TEST_VM_GO_REPORT"\necho 'ok  \tx\t1s'\n`,
    );

    const got = run(whole);

    expect(got.status, got.stderr).toBe(0);
    expect(rows()[ 0 ]).toHaveLength(12);
    expect(rows()[ 0 ]?.[ 10 ]).toBe(want);
  });

  test('a run on this mac, with no report at all, reads no warmth', () => {
    const { rows, run } = fixture({ budget: '9999\t2026-11-07\tno red' });

    run(whole);

    expect(rows()[ 0 ]?.[ 10 ]).toBe('-');
  });

  test('a report whose cpu is no number adds nothing and runs nothing', () => {
    const { dir, rows, run } = fixture({ budget: '60\t2026-11-07\troomy' });
    const ran = join(dir, 'ran');
    writeFileSync(
      join(dir, 'test-vm-go.sh'),
      `#!/bin/bash\nprintf 'vm\\ta[$(touch ${ ran })]\\n' >"$TEST_VM_GO_REPORT"\necho 'ok  \tx\t1s'\n`,
    );

    const got = run(whole);

    expect(got.status, got.stderr).toBe(0);
    expect(existsSync(ran)).toBe(false);
    expect(Number(rows()[ 0 ]?.[ 3 ])).toBeLessThan(5);
  });
});

describe('the worker cap', () => {
  test('a whole run on this mac takes 5 workers', () => {
    const { goArgs, run } = fixture({ budget: '9999\t2026-11-07\tno red' });

    run(whole);

    expect(goArgs()).toBe('test -count=1 ./... -parallel 5');
  });

  test('a run in ci keeps the runner default', () => {
    const { goArgs, run } = fixture();

    run(whole, { CI: 'true' });

    expect(goArgs()).toBe('test -count=1 ./...');
  });
});

describe('a whole run past its line', () => {
  test('goes red naming the suite, the number, the budget and how to raise it', () => {
    const { rows, run } = fixture();

    const got = run(whole);

    expect(got.status, got.stderr).toBe(1);
    expect(got.stderr).toMatch(
      /x-go used [0-9]+\.[0-9] cpu-s, its budget is 0 cpu-s/,
    );
    expect(got.stderr).toContain('script/test-cpu-budget.tsv');
    expect(got.stderr).toContain('a later lane may read a cost');
    expect(rows()).toHaveLength(1);
  });

  test.each([
    [ 'CI set', whole, { CI: 'true' }],
    [ '--log-only', [ '--log-only', ...whole ], {}],
  ])('with %s it logs its row and exits 0', (_name, args, extra) => {
    const { rows, run } = fixture();

    const got = run(args, extra);

    expect(got.status, got.stderr).toBe(0);
    expect(rows()).toHaveLength(1);
    expect(rows()[ 0 ]?.[ 2 ]).toBe('x-go');
  });
});

describe('a whole run keys the code it ran on', () => {
  const realGit = dirname(
    spawnSync('sh', [ '-c', 'command -v git' ], {
      encoding: 'utf8',
      timeout:  10_000,
    }).stdout.trim(),
  );
  const git = (cwd: string, ...args: string[]) =>
    spawnSync(join(realGit, 'git'), args, {
      cwd,
      encoding: 'utf8',
      timeout:  10_000,
    });

  test('the same bytes keep one key, an edit reads dirty, a staged edit moves the key', () => {
    const { dir, rows, run } = fixture({
      budget: '60\t2026-11-07\troomy',
    });
    const code = join(dir, 'code');
    mkdirSync(code);
    git(code, 'init', '-q');
    writeFileSync(join(code, 'a.go'), 'package a\n');
    git(code, 'add', '.');
    const keyed = () => run(whole, {}, realGit, code);

    keyed();
    keyed();
    writeFileSync(join(code, 'a.go'), 'package a // edited\n');
    keyed();
    git(code, 'add', '.');
    keyed();

    const [ first, again, edited, staged ] = rows().map((row) => row.slice(7, 9));
    expect(first?.[ 0 ]).toMatch(/^[0-9a-f]{12}$/);
    expect(first?.[ 1 ]).toBe('clean');
    expect(again).toEqual(first);
    expect(edited).toEqual([ first?.[ 0 ], 'dirty' ]);
    expect(staged?.[ 0 ]).not.toBe(first?.[ 0 ]);
    expect(staged?.[ 1 ]).toBe('clean');
  });

  test('a file the suite reads from outside its dir moves the key, a file it does not read keeps it', () => {
    const { dir, rows, run } = fixture({
      budget: '60\t2026-11-07\troomy',
    });
    mkdirSync(join(dir, 'lib'));
    writeFileSync(join(dir, 'lib/x-go-reads.txt'), '# reads\nshared/\n');
    const code = join(dir, 'code');
    mkdirSync(join(code, 'x/go'), { recursive: true });
    mkdirSync(join(code, 'shared'));
    git(code, 'init', '-q');
    writeFileSync(join(code, 'x/go/a.go'), 'package a\n');
    writeFileSync(join(code, 'shared/read.md'), 'a\n');
    writeFileSync(join(code, 'other.md'), 'a\n');
    git(code, 'add', '.');
    const keyed = () => run(whole, {}, realGit, join(code, 'x/go'));

    keyed();
    writeFileSync(join(code, 'other.md'), 'b\n');
    git(code, 'add', '.');
    keyed();
    writeFileSync(join(code, 'shared/read.md'), 'b\n');
    git(code, 'add', '.');
    keyed();

    const [ first, unread, read ] = rows().map((row) => row[ 7 ]);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
    expect(unread).toBe(first);
    expect(read).not.toBe(first);
  });
});

describe('a whole run asked for again on bytes it was green on', () => {
  const realGit = dirname(
    spawnSync('sh', [ '-c', 'command -v git' ], {
      encoding: 'utf8',
      timeout:  10_000,
    }).stdout.trim(),
  );
  const doors = { hand: whole, turbo: [ '--log-only', ...whole ] };

  // a repo with a lockfile and a read file, a turbo.sh that names its versions and a runner that counts its suites
  function asked(budget = '60\t2026-11-07\troomy') {
    const { dir, rows, run } = fixture({ budget });
    const code = join(dir, 'code');
    const at = (path: string) => join(code, path);
    const git = (...args: string[]) =>
      spawnSync(join(realGit, 'git'), args, { cwd: code, timeout: 10_000 });
    mkdirSync(at('x/go'), { recursive: true });
    mkdirSync(join(dir, 'lib'));
    writeFileSync(join(dir, 'lib/x-go-reads.txt'), 'read.md\n');

    for (const path of [ 'x/go/a.go', 'read.md', 'bun.lock', 'other.md' ]) {
      writeFileSync(at(path), 'a\n');
    }
    git('init', '-q');
    git('add', '.');
    const tools = join(dir, 'tools');
    const keys = join(dir, 'keys');
    const report = join(dir, 'report');
    writeFileSync(tools, 'vm\nv26\n');
    writeFileSync(
      keys,
      'X_TURBO_GIT=1\nX_TURBO_GO=1\nX_TURBO_BUN=1\nX_TURBO_CLAUDE=1\nX_TURBO_STAGED=1\n',
    );
    // a trailing space: the runner adds the tree it sent
    writeFileSync(report, 'vm\t5000\twarm ');
    writeFileSync(join(dir, 'turbo.sh'), `#!/bin/bash\ncat '${ keys }'\n`);
    chmodSync(join(dir, 'turbo.sh'), 0o755);
    writeFileSync(
      join(dir, 'test-vm-go.sh'),
      `#!/bin/bash
[ "$1" != --tools ] || exec cat '${ tools }'
echo "$*" >>'${ join(dir, 'ran') }'
case "$*" in *' -run '*) exit "\${WHOLE_REPO_EXIT:-0}" ;; esac
[ -z "\${BEFORE_SYNC:-}" ] || { echo edited >>"$BEFORE_SYNC"; git add "$BEFORE_SYNC"; }
[ "$(tail -c1 '${ report }')" = ' ' ] && echo "$(cat '${ report }')$(printf '\t')$(git write-tree)" >"$TEST_VM_GO_REPORT" || cat '${ report }' >"$TEST_VM_GO_REPORT"
[ -z "\${EDITS:-}" ] || echo edited >>"$EDITS"
exit "\${GO_EXIT:-0}"
`,
    );

    const ran = () => readFileSync(join(dir, 'ran'), 'utf8').trim().split('\n');

    return {
      at,
      git,
      keys,
      log:   join(dir, 'state/test-cpu-budget.log'),
      report,
      rows,
      suite: (
        door: keyof typeof doors = 'hand',
        extra: NodeJS.ProcessEnv = {},
      ) => run(doors[ door ], extra, realGit, at('x/go')),
      suites:    () => ran().filter((args) => !args.includes(' -run ')).length,
      wholeRepo: () => ran().filter((args) => args.includes(' -run ')),
      tools,
    };
  }
  type Asked = ReturnType<typeof asked>;
  const staged = (path: string) => (it: Asked) => {
    writeFileSync(it.at(path), 'b\n');
    it.git('add', '.');
  };

  test('by hand, then by turbo, it says when the green was and runs nothing', () => {
    const it = asked();

    it.suite();
    const again = it.suite('turbo');

    expect(again.status, again.stderr).toBe(0);
    expect(again.stdout).toContain(`green at ${ it.rows()[ 0 ]?.[ 0 ] }`);
    expect(it.suites()).toBe(1);
    expect(it.rows()).toHaveLength(1);
  });

  test.each([ 0, 1 ])(
    'a file only the whole-repo tests read, staged, runs those alone and keeps their exit %i',
    (status) => {
      const it = asked();

      it.suite('turbo');
      staged('other.md')(it);
      const again = it.suite('turbo', { WHOLE_REPO_EXIT: `${ status }` });

      expect(again.status, again.stderr).toBe(status);
      expect(it.suites()).toBe(1);
      expect(it.wholeRepo()).toHaveLength(1);
      expect(it.wholeRepo()[ 0 ]).toContain('TestNoKeyLivesInARepoFile');
      expect(it.rows()).toHaveLength(1);
    },
  );

  test('past its line it answers turbo and runs again by hand', () => {
    const it = asked('1\t2026-11-07\ttight');

    it.suite('turbo');
    it.suite('turbo');
    expect(it.suites()).toBe(1);
    it.suite('hand');

    expect(it.suites()).toBe(2);
  });

  test.each<[string, (it: Asked) => void, NodeJS.ProcessEnv?]>([
    [ 'an edited file', (it) => writeFileSync(it.at('x/go/a.go'), 'b\n') ],
    [ 'an edited file it reads', (it) => writeFileSync(it.at('read.md'), 'b\n') ],
    [ 'an untracked file', (it) => writeFileSync(it.at('x/go/b.go'), 'b\n') ],
    [ 'a staged edit', staged('x/go/a.go') ],
    [ 'another lockfile', staged('bun.lock') ],
    [
      'another go',
      (it) =>
        writeFileSync(
          it.keys,
          readFileSync(it.keys, 'utf8').replace('GO=1', 'GO=2'),
        ),
    ],
    [ 'another node in the vm', (it) => writeFileSync(it.tools, 'vm\nv27\n') ],
    [ 'the vm down', (it) => writeFileSync(it.tools, 'mac\nv26\n') ],
    [
      'a green a day old',
      (it) =>
        writeFileSync(
          it.log,
          readFileSync(it.log, 'utf8').replace(/^\d{4}/, '2025'),
        ),
    ],
    [
      'a red on these bytes since, under other tools',
      (it) => {
        const row = readFileSync(it.log, 'utf8').trimEnd().split('\t');
        row[ 5 ] = '1';
        row[ 11 ] = '-';
        writeFileSync(
          it.log,
          `${ readFileSync(it.log, 'utf8') }${ row.join('\t') }\n`,
        );
      },
    ],
    [
      'a red on these bytes since, under another git',
      (it) => {
        const row = readFileSync(it.log, 'utf8').trimEnd().split('\t');
        row[ 5 ] = '1';
        row[ 6 ] = '/usr/bin/git';
        writeFileSync(
          it.log,
          `${ readFileSync(it.log, 'utf8') }${ row.join('\t') }\n`,
        );
      },
    ],
    [ 'other GOFLAGS', () => {}, { GOFLAGS: '-race' }],
    [ 'TEST_CPU_BUDGET_AGAIN', () => {}, { TEST_CPU_BUDGET_AGAIN: '1' }],
    [ 'CI', () => {}, { CI: 'true' }],
  ])('%s runs it again', (_name, change, extra) => {
    const it = asked();

    it.suite('turbo');
    change(it);
    it.suite('turbo', extra);

    expect(it.suites()).toBe(2);
  });

  test.each<[string, (it: Asked) => NodeJS.ProcessEnv]>([
    [ 'a red', () => ({ GO_EXIT: '1' }) ],
    [
      'a vm cut mid-run, ended on the mac',
      (it) => {
        writeFileSync(it.report, 'vm-cut\t5000\twarm\n');

        return {};
      },
    ],
    [
      'a run on the mac with an edit saved under it',
      (it) => {
        writeFileSync(it.tools, 'mac\nv26\n');
        writeFileSync(it.report, 'mac\t0\t-\n');

        return { EDITS: it.at('x/go/a.go') };
      },
    ],
    [
      'a vm that got an edit saved after the key was read',
      (it) => ({ BEFORE_SYNC: it.at('x/go/a.go') }),
    ],
    [
      'a version turbo keys on unread',
      (it) => {
        writeFileSync(
          it.keys,
          'X_TURBO_GIT=1\nX_TURBO_GO=1\nX_TURBO_BUN=1\nX_TURBO_CLAUDE=\n',
        );

        return {};
      },
    ],
  ])('%s answers for no later run', (_name, first) => {
    const it = asked();

    it.suite('turbo', first(it));
    writeFileSync(it.at('x/go/a.go'), 'a\n');
    it.git('add', '.');
    it.suite('turbo');

    expect(it.suites()).toBe(2);
  });
});

describe('a whole run reads its git', () => {
  test('prints and logs the git path it found', () => {
    const { rows, run, slimBin } = fixture({
      budget: '60\t2026-11-07\troomy',
    });

    const got = run(whole);

    expect(got.status, got.stderr).toBe(0);
    expect(rows()[ 0 ]?.[ 6 ]).toBe(join(slimBin, 'git'));
    expect(got.stderr).toContain(join(slimBin, 'git'));
    expect(got.stderr).not.toContain('script/git-slim.sh');
  });

  test('past its line on another git it logs, names the rebuild and never reds', () => {
    const { brewBin, rows, run } = fixture();

    const got = run(whole, {}, brewBin);

    expect(got.status, got.stderr).toBe(0);
    expect(rows()[ 0 ]?.[ 6 ]).toBe(join(brewBin, 'git'));
    expect(got.stderr).toContain('script/git-slim.sh');
    expect(got.stderr).not.toContain('its budget is');
  });

  test('with CI set it never asks for the rebuild', () => {
    const { brewBin, run } = fixture();

    const got = run(whole, { CI: 'true' }, brewBin);

    expect(got.status, got.stderr).toBe(0);
    expect(got.stderr).not.toContain('script/git-slim.sh');
  });
});

describe('a run under its line', () => {
  test('stays green and logs the cpu its children spent', () => {
    const { rows, run } = fixture({ budget: '60\t2026-11-07\troomy' });

    const got = run(whole);

    expect(got.status, got.stderr).toBe(0);
    expect(got.stdout).toContain('ok  \tx');
    const cpu = Number(rows()[ 0 ]?.[ 3 ]);
    expect(cpu).toBeGreaterThanOrEqual(0.1);
    expect(cpu).toBeLessThan(30);
    expect(rows()[ 0 ]?.[ 4 ]).toBe('60');
  });

  test.each([
    [ 'on this mac', {}, 'vm-down' ],
    [ 'in ci', { CI: 'true' }, '-' ],
  ])('names the leg it ran on %s in its 10th column', (_name, extra, leg) => {
    const { rows, run } = fixture({ budget: '60\t2026-11-07\troomy' });

    run(whole, extra);

    expect(rows()[ 0 ]).toHaveLength(12);
    expect(rows()[ 0 ]?.[ 9 ]).toBe(leg);
  });
});

describe('a run that is not whole never counts', () => {
  test.each([
    [ 'a -run filter', [ 'x-go', 'go', 'test', '-run', 'TestOne', './...' ]],
    [ 'a -run= filter', [ 'x-go', 'go', 'test', '-run=TestOne', './...' ]],
    [ 'a -skip', [ 'x-go', 'go', 'test', '-skip=TestOne', './...' ]],
    [ 'many runs', [ 'x-go', 'go', 'test', '-count=5', './...' ]],
    [ 'a tag', [ 'x-go', 'go', 'test', '-tags', 'nostacks', './...' ]],
    [ 'one test file', [ 'x-go', 'go', 'test', 'a_test.go' ]],
  ])('%s logs no row and never reds', (_name, args) => {
    const { rows, run } = fixture();

    const got = run(args);

    expect(got.status, got.stderr).toBe(0);
    expect(rows()).toEqual([]);
  });

  test('a cached run logs no row and never reds', () => {
    const { rows, run } = fixture({ printed: 'ok  \tx\t(cached)' });

    const got = run([ 'x-go', 'go', 'test', './...' ]);

    expect(got.status, got.stderr).toBe(0);
    expect(rows()).toEqual([]);
  });
});

test('a red suite keeps its own exit and its budget stays quiet', () => {
  const { run } = fixture({ code: 3 });

  const got = run(whole);

  expect(got.status).toBe(3);
  expect(got.stderr).not.toContain('its budget is');
});

test('a row that is no whole number says so and never reds', () => {
  const { rows, run } = fixture({ budget: '370.5\t2026-11-07\ta typo' });

  const got = run(whole);

  expect(got.status, got.stderr).toBe(0);
  expect(got.stderr).toContain("reads '370.5'");
  expect(rows()).toHaveLength(1);
});

test('a suite with no row logs and never reds', () => {
  const { rows, run } = fixture();

  const got = run([ 'sline', 'go', 'test', './...' ]);

  expect(got.status, got.stderr).toBe(0);
  expect(rows()[ 0 ]?.[ 4 ]).toBe('-');
});

test('a command that is not go test passes through, its exit kept', () => {
  const { rows, run } = fixture();

  const got = run([ 'x-go', 'sh', '-c', 'exit 4' ]);

  expect(got.status).toBe(4);
  expect(rows()).toEqual([]);
});
