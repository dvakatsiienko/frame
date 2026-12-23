import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { gitEnv } from './git-fixture.ts';

const root = join(import.meta.dirname, '../..');

// a repo whose HEAD sits past the tested commit; turbo is the body given, run in the clone
function run(turbo: (dir: string) => string, extra: NodeJS.ProcessEnv = {}) {
  const dir = realpathSync(
    mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'suites-clone-test-')),
  );
  const repo = join(dir, 'repo');
  mkdirSync(join(repo, 'script'), { recursive: true });
  mkdirSync(join(repo, 'node_modules/turbo'), { recursive: true });
  const cpu = process.arch === 'arm64' ? 'arm64' : '64';
  const bin = join(repo, `node_modules/@turbo/${ process.platform }-${ cpu }/bin`);
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(dir, 'scratch'));

  for (const script of [ 'suites-in-clean-clone.sh', 'turbo.sh' ])
    copyFileSync(join(root, 'script', script), join(repo, 'script', script));
  writeFileSync(join(repo, 'package.json'), '{}');
  writeFileSync(join(repo, '.gitignore'), 'node_modules\n');
  writeFileSync(join(bin, 'turbo'), `#!/bin/sh\n${ turbo(dir) }\n`);
  chmodSync(join(bin, 'turbo'), 0o755);
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd:      repo,
      encoding: 'utf8',
      env:      gitEnv(),
      timeout:  10_000,
    }).trim();
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'tested');
  const sha = git('rev-parse', 'HEAD');
  git('commit', '-q', '--allow-empty', '-m', 'later');
  const got = spawnSync(
    'bash',
    [ join(repo, 'script/suites-in-clean-clone.sh'), sha, 'gate:a', 'gate:b' ],
    {
      cwd:      repo,
      encoding: 'utf8',
      // the versions turbo keys on are set, so no test spawns go, bun, node or claude to read them
      env:      {
        ...gitEnv(),
        PATH:            process.env.PATH,
        TMPDIR:          join(dir, 'scratch'),
        TURBO_CACHE_DIR: '',
        X_STATE:         join(dir, 'state'),
        X_TEST:          '',
        X_TURBO_BUN:     'b',
        X_TURBO_CLAUDE:  'c',
        X_TURBO_GIT:     'git',
        X_TURBO_GO:      'g',
        X_TURBO_NODE:    'n',
        ...extra,
      },
      timeout: 10_000,
    },
  );

  return { dir, got, repo, sha };
}

test("the named commit's tasks run in a clean clone on the checkout's one cache, and the clone is gone after", () => {
  const { dir, got, repo, sha } = run(
    (dir) =>
      `{ echo "$*"; git rev-parse HEAD; echo "$TURBO_CACHE_DIR"; ls "${ dir }/scratch"; } >"${ dir }/seen"`,
  );
  expect(got.status, got.stderr).toBe(0);
  const [ args, tested, cache, clone ] = readFileSync(
    join(dir, 'seen'),
    'utf8',
  ).split('\n');
  expect({ args, cache, tested }).toEqual({
    args:   'run gate:a gate:b --continue --output-logs=errors-only --concurrency=2 --summarize',
    cache:  join(repo, '.turbo/cache'),
    tested: sha,
  });
  expect(clone).toMatch(/^clean-clone\./);
  expect(readdirSync(join(dir, 'scratch'))).toEqual([]);
});

test("a hook's GIT_DIR never reaches the clone or its tests", () => {
  const { dir, got } = run(
    (dir) => `printf %s "\${GIT_DIR:-unset}" >"${ dir }/git-dir"`,
    { GIT_DIR: '.git' },
  );
  expect(got.status, got.stderr).toBe(0);
  expect(readFileSync(join(dir, 'git-dir'), 'utf8')).toBe('unset');
});

test("a red keeps its exit and turbo's summary, named by the tested commit", () => {
  const { dir, got, sha } = run(
    () => 'mkdir -p .turbo/runs; echo {} >.turbo/runs/run.json; exit 4',
  );
  expect(got.status).toBe(4);
  expect(readdirSync(join(dir, 'state/turbo-runs'))).toEqual([
    expect.stringMatching(new RegExp(`-${ sha.slice(0, 7) }.*\\.json$`)),
  ]);
});
