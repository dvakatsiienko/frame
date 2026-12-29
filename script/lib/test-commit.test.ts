import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { gitEnv, strayFixture } from './git-fixture.ts';

const script = join(import.meta.dirname, '../test-commit.sh');

function fixture(files: Record<string, string> = { 'old.ts': 'old\n' }) {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'test-commit-'));
  const repo = join(dir, 'repo');
  const bin = join(dir, 'bin');
  mkdirSync(repo);
  mkdirSync(bin);
  const git = (...args: string[]) =>
    spawnSync('git', args, {
      cwd:      repo,
      encoding: 'utf8',
      env:      gitEnv(),
      timeout:  10_000,
    });
  git('init', '-q');

  for (const [ path, body ] of Object.entries(files)) write(repo, path, body);
  git('add', '-A');
  git('commit', '-q', '--no-verify', '-m', 'base');
  // a stub on PATH: the suite is never really run
  writeFileSync(
    join(bin, 'bun'),
    `#!/bin/sh\nIFS='|'; printf '%s\\n' "$*" >>"${ dir }/calls"\n[ -z "\${STUB_OUT:-}" ] || echo "$STUB_OUT"\nexit "\${STUB_EXIT:-0}"\n`,
  );
  chmodSync(join(bin, 'bun'), 0o755);

  return { bin, dir, git, repo };
}

function write(repo: string, path: string, body: string) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), body);
}

function runGate(
  { bin, dir, repo }: ReturnType<typeof fixture>,
  branch: string,
  stubExit = '0',
  extra: NodeJS.ProcessEnv = {},
  gateDir = dirname(script),
) {
  const got = spawnSync(
    join(gateDir, 'test-commit.sh'),
    [ 'bun', 'run', 'test' ],
    {
      cwd:      repo,
      encoding: 'utf8',
      env:      {
        ...gitEnv(),
        INDEX_RUN_BRANCH:     branch,
        // a commit's own gate run, which picks this test, would be marked whole by the fixture's
        INDEX_RUN_WHOLE_MARK: '',
        PATH:                 `${ bin }:${ process.env.PATH }`,
        STUB_EXIT:            stubExit,
        X_STATE:              join(dir, 'state'),
        X_TEST:               '',
        ...extra,
      },
      timeout: 10_000,
    },
  );
  const callsFile = join(dir, 'calls');
  const calls = existsSync(callsFile) ? readFileSync(callsFile, 'utf8') : '';
  const row = (
    readFileSync(join(dir, 'state/test-commit.log'), 'utf8')
      .trimEnd()
      .split('\n')
      .at(-1) ?? ''
  ).split('\t');

  return {
    calls:  calls.trimEnd(),
    // branch, mode, staged, commit, seconds, exit, source, paths by kind, the mode before 2026-11-10
    fields: row.slice(2),
    status: got.status,
    stdout: got.stdout,
  };
}

// the related call as the stub records it
const related = 'run|test|--changed';

const noneLine =
  "test-commit: no related tests, the piece's end and ci run the suite";

// what the import graph cannot judge runs nothing at commit, says so once, and leaves the suite to the piece's end and ci
function expectNone(got: ReturnType<typeof runGate>) {
  expect(got.calls).toBe('');
  expect(got.stdout.split(noneLine)).toHaveLength(2);
  expect(got.fields[ 1 ]).toBe('none');
  expect(got.fields.at(-1)).toBe('whole');
  expect(got.status).toBe(0);
}

function staged(files: Record<string, string>, base?: Record<string, string>) {
  const context = fixture(base);

  for (const [ path, body ] of Object.entries(files))
    write(context.repo, path, body);
  context.git('add', '-A');

  return context;
}

const branchKinds = [
  'main',
  'clio-wing-1',
  'worktree-fork-x',
  'codie/FRM-1-x',
  'scratch/x',
];

describe('test-commit', () => {
  test.each(branchKinds)(
    'on «%s» staged code runs only the tests related to it',
    (branch) => {
      const got = runGate(
        staged({ 'a b.ts': 'a\n', 'c.tsx': 'c\n', 'e.png': 'e\n' }),
        branch,
      );
      expect(got.calls).toBe(related);
      expect(got.fields.slice(0, 3)).toEqual([ branch, 'related', '3' ]);
    },
  );

  test('a detached HEAD runs none and logs its kind as detached', () => {
    const got = runGate(staged({ 'a.ts': 'a\n' }), '');
    expectNone(got);
    expect(got.fields.slice(0, 3)).toEqual([ 'detached', 'none', '1' ]);
  });

  test('staged code no test imports runs none, never the whole suite', () => {
    const got = runGate(staged({ 'script/a.ts': 'a\n' }), 'main', '4');
    expect(got.status).toBe(0);
    expect(got.calls).toBe(related);
    expect(got.stdout.split(noneLine)).toHaveLength(2);
    expect(got.fields[ 1 ]).toBe('none');
    expect(got.fields.at(-1)).toBe('whole');
  });

  test('the row counts its staged paths by kind', () => {
    const got = runGate(
      staged({
        'a.ts':         'a\n',
        'b.mjs':        'b\n',
        'c.png':        'c\n',
        'd.md':         'd\n',
        'package.json': '{}\n',
      }),
      'main',
    );
    expect(got.fields.at(-2)).toBe('code=2,config=1,asset=1,other=1');
  });

  test('a kind taken off the branch-kind list runs the whole suite', () => {
    const context = staged({ 'a.ts': 'a\n' });
    const copy = join(context.dir, 'gate');
    mkdirSync(join(copy, 'lib'), { recursive: true });
    const body = readFileSync(script, 'utf8');
    const lever = body.replace(/^(related_kinds=.*) codie /m, '$1 ');
    expect(lever).not.toBe(body);
    writeFileSync(join(copy, 'test-commit.sh'), lever, { mode: 0o755 });
    writeFileSync(
      join(copy, 'lib/memory-only.sh'),
      readFileSync(join(dirname(script), 'lib/memory-only.sh')),
    );
    expect(runGate(context, 'codie/FRM-1-x', '0', {}, copy).calls).toBe(
      'run|test',
    );
    expect(runGate(context, 'main', '0', {}, copy).fields[ 1 ]).toBe('related');
  });

  test.each([ 'e.png', 'f.svg', 'g/h.jpg', 'i.gif', 'j.webp' ])(
    'a staged set wholly on the no-test list runs nothing: %s',
    (path) => {
      const got = runGate(staged({ [ path ]: 'x\n' }), 'main');
      expect(got.calls).toBe('');
      expect(got.status).toBe(0);
      expect(got.fields.slice(1, 2)).toEqual([ 'none' ]);
    },
  );

  test.each([
    [{ INDEX_RUN_SOURCE: 'commit' }, 'commit' ],
    [{ INDEX_RUN_SOURCE: 'other' }, 'other' ],
    // this test runs inside a gate at commit, whose own source it would inherit
    [{ INDEX_RUN_SOURCE: undefined }, 'other' ],
  ])('its source column: %j', (extra, source) => {
    const got = runGate(staged({ 'a.ts': 'a\n' }), 'main', '0', extra);
    expect(got.fields[ 6 ]).toBe(source);
  });

  test.each([
    'd.md',
    'x/go/a.go',
    'script/a.sh',
    'script/lib/a.sh',
    'data.json',
    'rows.tsv',
  ])('a staged path off the no-test list, alone, runs none: %s', (path) => {
    expectNone(runGate(staged({ [ path ]: 'x\n' }), 'main'));
  });

  test.each([
    [ 'an AGENTS.md', 'AGENTS.md' ],
    [ 'a .sh', 'script/a.sh' ],
    [ 'a config path', 'package.json' ],
  ])('code beside %s still runs its related tests', (_name, path) => {
    const got = runGate(staged({ [ path ]: 'x\n', 'a.ts': 'a\n' }), 'main');
    expect(got.calls).toBe(related);
    expect(got.fields[ 1 ]).toBe('related');
    expect(got.fields.at(-1)).toBe('whole');
  });

  describe('a memory-only commit', () => {
    const memory = '_clio/memory/habit-x.md';
    const skill = 'home/.claude/plugin-x/skills/a/SKILL.md';
    const manifest = '_clio/plugin-clio/.claude-plugin/plugin.json';

    test.each([ 'main', 'clio-wing-1' ])(
      'runs only the tests that read memory on «%s»',
      (branch) => {
        const got = runGate(
          staged({ [ memory ]: 'a\n', [ skill ]: 'b\n' }),
          branch,
        );
        expect(got.calls).toMatch(/^run\|test\|.*recipe-shape/);
        expect(got.status).toBe(0);
      },
    );

    test('a plugin bump alone counts as memory', () => {
      const got = runGate(staged({ [ manifest ]: '{}\n' }), 'main');
      expect(got.calls).toMatch(/^run\|test\|.*recipe-shape/);
    });

    // FRM-572: a skill edit beside code once skipped skill-size.test.ts, which only ci caught
    test('a code file beside it runs its related tests and the memory tests', () => {
      const got = runGate(staged({ [ skill ]: 'a\n', 'a.ts': 'a\n' }), 'main');
      const [ first, second ] = got.calls.split('\n');
      expect(first).toBe(related);
      expect(second).toMatch(/^run\|test\|.*skill-size\.test\.ts/);
      expect(got.fields[ 1 ]).toBe('related');
    });

    test('a memory file renamed into the pocket beside code still runs the memory tests', () => {
      const context = staged({}, { [ skill ]: 'a skill\n', 'a.ts': 'a\n' });
      write(context.repo, '_clio/pocket/archive/skill.md', 'a skill\n');
      context.git('rm', '-q', skill);
      write(context.repo, 'a.ts', 'b\n');
      context.git('add', '-A');
      const got = runGate(context, 'main');
      expect(got.calls.split('\n')[ 1 ]).toMatch(
        /^run\|test\|.*skill-size\.test\.ts/,
      );
    });

    test('a script under skills is code, never memory', () => {
      const got = runGate(
        staged({ 'home/.claude/plugin-x/skills/a/run.ts': 'a\n' }),
        'main',
      );
      expect(got.fields.slice(1, 2)).toEqual([ 'related' ]);
    });

    test('a red in the memory tests reds the commit', () => {
      const got = runGate(staged({ [ memory ]: 'a\n' }), 'main', '1');
      expect(got.status).toBe(1);
    });
  });

  describe('a pocket-only commit', () => {
    const pocket = '_clio/pocket/tasks/pk-1.md';
    const moved = '_clio/pocket/archive/pk-1.md';

    test.each([ 'main', 'clio-wing-1', 'codie/FRM-1-x', 'worktree-fork-1', '' ])(
      'on branch «%s» runs no suite',
      (branch) => {
        const got = runGate(staged({ [ pocket ]: 'a\n' }), branch);
        expect(got.calls).toBe('');
        expect(got.status).toBe(0);
        expect(got.fields.slice(1, 3)).toEqual([ 'none', '1' ]);
      },
    );

    test.each([ 'main', 'clio-wing-1' ])(
      'a rename with both ends in the pocket runs no suite on «%s»',
      (branch) => {
        const context = fixture({ [ pocket ]: 'a body long enough\n' });
        rmSync(join(context.repo, pocket));
        write(context.repo, moved, 'a body long enough\n');
        context.git('add', '-A');
        const got = runGate(context, branch);
        expect(got.calls).toBe('');
        expect(got.fields.slice(1, 2)).toEqual([ 'none' ]);
      },
    );

    test('a pocket path beside code adds no test', () => {
      const got = runGate(staged({ [ pocket ]: 'a\n', 'a.ts': 'a\n' }), 'main');
      expect(got.calls).toBe(related);
    });

    test.each([
      [ 'out of', pocket, 'docs/pk-1.md' ],
      [ 'into', 'docs/pk-1.md', pocket ],
    ])('a rename %s the pocket runs none', (_name, from, to) => {
      const context = fixture({ [ from ]: 'a body long enough\n' });
      rmSync(join(context.repo, from));
      write(context.repo, to, 'a body long enough\n');
      context.git('add', '-A');
      expectNone(runGate(context, 'main'));
    });

    test('a failed read of the staged paths runs none', () => {
      const context = staged({ [ pocket ]: 'a\n' });
      expectNone(
        runGate(context, 'main', '0', {
          GIT_DIR: join(context.dir, 'missing'),
        }),
      );
    });
  });

  test('a failed read of the staged paths runs none', () => {
    const context = staged({ 'a.ts': 'a\n' });
    expectNone(
      runGate(context, 'main', '0', {
        GIT_DIR: join(context.dir, 'missing'),
      }),
    );
  });

  test('a non-ascii code path is code', () => {
    const got = runGate(staged({ 'é.ts': 'a\n' }), 'main');
    expect(got.calls).toBe(related);
  });

  test('a deleted file runs none', () => {
    const context = fixture();
    rmSync(join(context.repo, 'old.ts'));
    context.git('add', '-A');
    expectNone(runGate(context, 'main'));
  });

  test('a renamed file runs none', () => {
    const context = fixture();
    context.git('mv', 'old.ts', 'new.ts');
    expectNone(runGate(context, 'main'));
  });

  test.each([
    'package.json',
    'bun.lock',
    'bunfig.toml',
    'tsconfig.json',
    'tsconfig.base.json',
    'lefthook.yaml',
    'script/lib/test-temp-dir.ts',
  ])('%s runs none', (path) => {
    expectNone(runGate(staged({ [ path ]: 'x\n' }), 'main'));
  });

  // the hook's own door over the real runner, copied into the fixture's repo: the inner run ends red, so turbo stores no green for it
  function realGate(
    files: Record<string, string>,
    {
      base = {},
      // a runner that hears the cap and does nothing: on Linux the KILL ends `bun run` alone, so it goes by itself after 3 s
      isDeaf = false,
      slow = '',
    }: {
      base?:   Record<string, string>;
      isDeaf?: boolean;
      slow?:   string;
    } = {},
  ) {
    const frame = join(import.meta.dirname, '../..');
    const runner = [
      'bunfig.toml',
      'script/test-bun.ts',
      'script/lib/test-bun-preload.ts',
      'script/lib/test-files.ts',
      'script/lib/test-temp-dir.ts',
    ].map((path) => {
      const text = readFileSync(join(frame, path), 'utf8');
      if (!isDeaf || path !== 'script/test-bun.ts') return [ path, text ];
      const deaf = text.replace(
        /end\(\);\s*process\.exit\(1\);/,
        'for (const end = Date.now() + 3000; Date.now() < end;);\nprocess.exit(1);',
      );
      if (deaf === text) throw new Error('the runner’s ending reads otherwise');

      return [ path, deaf ];
    });
    const context = fixture({
      ...Object.fromEntries(runner),
      ...base,
      'package.json': '{"scripts":{"test":"bun script/test-bun.ts"}}',
    });
    rmSync(join(context.bin, 'bun'));

    for (const [ path, body ] of Object.entries(files))
      write(context.repo, path, body);
    context.git('add', '-A');
    write(context.dir, 'state/slow-test-files.tsv', slow);
    const env = {
      ...gitEnv(),
      INDEX_RUN_BRANCH: 'main',
      // past bun's boot under load, so a hung test has started when the cap fires
      TEST_COMMIT_CAP:  '5',
      X_STATE:          join(context.dir, 'state'),
      X_TEST:           '',
    };
    const got = spawnSync(script, [ '--turbo', script, 'bun', 'run', 'test' ], {
      cwd:      context.repo,
      encoding: 'utf8',
      env,
      timeout:  25_000,
    });

    return { context, env, got };
  }
  const now = Math.floor(Date.now() / 1000);

  test('a test whose child never ends stops at the cap, named, and the commit passes owed', () => {
    // the call spelled in pieces, so the timeout lint never reads the fixture's own bare spawn as this file's
    const call = [ 'spawn', 'Sync(' ].join('');
    const from = Date.now();
    const { context, got } = realGate({
      'hang.test.ts': `import { ${ call.slice(0, -1) } } from 'node:child_process';\nimport { test } from 'vitest';\ntest('waits on a child', () => {\n    ${ call }'sleep', ['60']);\n});\n`,
    });

    expect(Date.now() - from).toBeLessThan(20_000);
    expect(got.status, got.stdout + got.stderr).toBe(0);
    expect(got.stdout).toContain(
      'the tests passed the 5 s cap; cut: hang.test.ts',
    );
    const tree = context.git('write-tree').stdout.trim();
    expect(readdirSync(join(context.dir, 'state/owed-trees'))).toEqual([ tree ]);
  }, 30_000);

  test.each([
    { by: 'the cap', exit: '124', isDeaf: false },
    // the KILL a second later finds a runner that has not even begun
    { by: 'the hard kill after it', exit: '137', isDeaf: true },
  ])(
    '$by ends every program the tests started, before a stand-in goes',
    async ({ exit, isDeaf }) => {
      const stray = strayFixture();
      try {
        const { context, got } = realGate(
          { 'stray.test.ts': stray.source },
          { isDeaf },
        );
        expect(got.status, got.stdout + got.stderr).toBe(0);
        expect(got.stdout).toContain(
          'the tests passed the 5 s cap; cut: stray.test.ts',
        );
        const row = readFileSync(
          join(context.dir, 'state/test-commit.log'),
          'utf8',
        ).split('\t');
        expect([ row[ 3 ], row[ 7 ] ]).toEqual([ 'related', exit ]);
        await stray.expectEnded();
      } finally {
        stray.stop();
      }
    },
    30_000,
  );

  // such a file has no failed test, so beside a slow one the cap once passed its commit; on the slow list, an edited file still starts
  test('a file red outside its tests reds the commit by name, on the slow list too', () => {
    const { got } = realGate(
      {
        'broken.test.ts': "import './missing.ts';\n",
        'hook.test.ts':
          "import { beforeAll, describe, test } from 'vitest';\ndescribe('d', () => {\n  beforeAll(() => { throw new Error('x'); });\n  test('t', () => {});\n});\n",
      },
      { slow: `broken.test.ts\t${ now }\n`.repeat(2) },
    );
    expect(got.status).not.toBe(0);
    expect(got.stdout).toMatch(/test-commit: red: .*broken\.test\.ts/);
    expect(got.stdout).toMatch(/test-commit: red: .*hook\.test\.ts/);
  }, 30_000);

  // bun ends at 0 with no count when the one file it runs calls exit, so its later tests would pass unread
  test('a lone test file that ends the process reds the commit by its name', () => {
    const { got } = realGate({
      'ends.test.ts':
        "import { expect, test } from 'vitest';\ntest('ends', () => { process.exit(0); });\ntest('is red', () => { expect(1).toBe(2); });\n",
    });
    expect(got.status).not.toBe(0);
    expect(got.stdout).toContain(
      'a test called process.exit(0) in ends.test.ts',
    );
  }, 30_000);

  test('a slow file is left out unread: the commit is owed, never passed, and a whole run still reds it', () => {
    const { context, env, got } = realGate(
      { 'limit.ts': 'export const limit = 4;\n' },
      {
        base: {
          'limit.test.ts':
            "import { expect, test } from 'vitest';\nimport { limit } from './limit.ts';\ntest('is three', () => { expect(limit).toBe(3); });\n",
          'limit.ts': 'export const limit = 3;\n',
        },
        slow: `limit.test.ts\t${ now }\n`.repeat(2),
      },
    );
    expect(got.status, got.stdout + got.stderr).toBe(0);
    expect(got.stdout).toContain(
      'left out, slower than the 5 s cap: limit.test.ts; the commit is owed',
    );
    const tree = context.git('write-tree').stdout.trim();
    expect(readdirSync(join(context.dir, 'state/owed-trees'))).toEqual([ tree ]);
    const whole = spawnSync('bun', [ 'run', 'test' ], {
      cwd:      context.repo,
      encoding: 'utf8',
      env,
      timeout:  10_000,
    });
    expect(whole.status).toBe(1);
    expect(whole.stderr).toContain('(fail) is three');
  }, 30_000);

  test.each([
    [ 'main', {}],
    [ 'clio-wing-1', {}],
  ])('on %s a red hands back its exit and logs it', (branch) => {
    const got = runGate(staged({ 'a.ts': 'a\n' }), branch, '3');
    expect(got.status).toBe(3);
    expect(got.fields[ 5 ]).toBe('3');
  });
});
