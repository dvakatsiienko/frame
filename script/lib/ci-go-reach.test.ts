import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

import { goReach, newestGreen } from './ci-go-reach.ts';
import { gitEnv } from './git-fixture.ts';

const root = join(import.meta.dirname, '../..');
const turbo = JSON.parse(readFileSync(join(root, 'turbo.json'), 'utf8'));
const sha = 'a'.repeat(40);
const run = (over: object = {}) => ({
  conclusion:  'success',
  event:       'push',
  head_branch: 'main',
  head_sha:    sha,
  run_attempt: 1,
  status:      'completed',
  ...over,
});
const answer = (...runs: unknown[]) => JSON.stringify({ workflow_runs: runs });
const night = (over: object = {}) => run({ event: 'schedule', ...over });
const red = night({ conclusion: 'failure' });
const running = night({ conclusion: null, status: 'in_progress' });
const evidence = { base: sha, changed: [], nightRuns: answer(night()), turbo };

test.each([
  [ 'x/go/main.go', 'needed' ],
  [ 'script/lib/print.ts', 'needed' ],
  [ 'x/bin/x', 'needed' ],
  [ 'x/fixtures/knowledge/models.md', 'needed' ],
  [ 'x/FTR.md', 'not needed' ],
  [ 'bun.lock', 'needed' ],
  [ '.github/workflows/ci.yml', 'needed' ],
  [ 'package.json', 'needed' ],
  [ '.node-version', 'needed' ],
  [ '_clio/pocket/PK-1.md', 'not needed' ],
  [ 'home/.claude/plugin-x/skills/notes/SKILL.md', 'not needed' ],
  [ 'home/.claude/plugin-x/mods/x-mod-guard/hooks/register.ts', 'not needed' ],
  [ 'x/go/bin/x', 'not needed' ],
])('a change of %s says «%s»', (path, go) => {
  // the pocket item beside it never decides
  const changed = [ '_clio/pocket/PK-2.md', path ];

  expect(goReach({ ...evidence, changed })).toMatchObject({
    files: go === 'needed' ? [ path ] : [],
    go,
  });
});

test.each([
  [ 'an empty compare', {}, 'not needed' ],
  [ 'no compare', { changed: undefined }, 'needed' ],
  [ 'no green check', { base: undefined }, 'needed' ],
  [ 'a list with no Go task', { turbo: { tasks: {} } }, 'needed' ],
  [
    'a list that no longer names itself',
    { changed: [ 'turbo.json' ], turbo: { ...turbo, globalDependencies: [] } },
    'needed',
  ],
  [ 'a red night', { nightRuns: answer(red, night()) }, 'needed' ],
  [
    'a cancelled night',
    { nightRuns: answer(night({ conclusion: 'cancelled' }), night()) },
    'needed',
  ],
  [
    'a night running over a red one',
    { nightRuns: answer(running, red) },
    'needed',
  ],
  [
    'a night running over a green one',
    { nightRuns: answer(running, night()) },
    'not needed',
  ],
  [
    'a fork’s pull request in a night’s place',
    { nightRuns: answer(run({ event: 'pull_request' }), red) },
    'needed',
  ],
  [
    'a night asked by hand after a red one',
    { nightRuns: answer(run({ event: 'workflow_dispatch' }), red) },
    'not needed',
  ],
  [
    'a red night run again, not over yet',
    { nightRuns: answer({ ...running, run_attempt: 2 }, night()) },
    'needed',
  ],
  [
    'a night green at its second try',
    { nightRuns: answer(night({ run_attempt: 2 }), red) },
    'not needed',
  ],
  [ 'a night that never ran', { nightRuns: answer() }, 'needed' ],
  [ 'a night answer that does not parse', { nightRuns: '<html>' }, 'needed' ],
])('%s', (_, over, go) => {
  expect(goReach({ ...evidence, ...over }).go).toBe(go);
});

test('the base is the newest green push of main, or none', () => {
  const older = run({ head_sha: 'b'.repeat(40) });
  const others = [
    run({ conclusion: 'failure' }),
    run({ event: 'pull_request' }),
    run({ head_branch: 'codie/a' }),
  ];

  expect(newestGreen(answer(...others, older, run()))).toBe('b'.repeat(40));

  for (const broken of [
    '',
    'null',
    '{"workflow_runs":7}',
    answer(null),
    answer(run({ head_sha: '--all' })),
  ])
    expect(newestGreen(broken), broken).toBeUndefined();
});

// the first job's script on a repo of three commits: a base, one that moves a Go file away, one that touches only the pocket
const dir = mkdtempSync(join(tmpdir(), 'ci-go-ask-'));
const env = gitEnv();
const commits: string[] = [];
let green = '';
let status = 200;
const server = createServer((request, response) => {
  response.statusCode = status;
  const isNight = request.url?.includes('x-go-night.yml');
  response.end(answer(isNight ? night() : run({ head_sha: green })));
  request.resume();
});

beforeAll(async () => {
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd:      dir,
      encoding: 'utf8',
      env,
      timeout:  10_000,
    }).trim();
  const commit = (path: string, text: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
    git('add', '-A');
    git('commit', '-q', '-m', path);
    commits.push(git('rev-parse', 'HEAD'));
  };
  git('init', '-q');
  git('remote', 'add', 'origin', dir);
  writeFileSync(join(dir, 'turbo.json'), JSON.stringify(turbo));
  commit('x/go/moved.go', 'package main\n');
  renameSync(join(dir, 'x/go/moved.go'), join(dir, 'moved.go'));
  commit('_clio/pocket/PK-1.md', 'one\n');
  commit('_clio/pocket/PK-1.md', 'two\n');
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
});

afterAll(() => server.close());

test.each([
  [
    'only the pocket since the green',
    () => commits[ 1 ],
    'not needed',
    'differ: 1',
  ],
  [
    'a Go file moved away two commits back',
    () => commits[ 0 ],
    'needed',
    'decided by `x/go/moved.go`',
  ],
  [ 'a green commit no fetch finds', () => sha, 'needed', 'did not finish' ],
  // its body names a good green, so the status alone decides
  [ 'GitHub answers 500', () => commits[ 1 ], 'needed', 'no green check' ],
])('the script: %s', async (name, base, go, said) => {
  green = base() ?? '';
  status = name === 'GitHub answers 500' ? 500 : 200;
  const output = join(dir, `.git/${ name }.output`);
  const summary = join(dir, `.git/${ name }.summary`);
  const { port } = server.address() as AddressInfo;
  const child = spawn('bun', [ join(root, 'script/lib/ci-go-ask.ts') ], {
    cwd: dir,
    env: {
      ...env,
      GITHUB_API_URL:      `http://127.0.0.1:${ port }`,
      GITHUB_OUTPUT:       output,
      GITHUB_REPOSITORY:   'dima/frame',
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_TOKEN:        'none',
    },
    stdio:   'ignore',
    timeout: 10_000,
  });
  const code = await new Promise((resolve) => {
    child.on('exit', resolve);
  });

  expect(code).toBe(0);
  expect(readFileSync(output, 'utf8')).toBe(`go=${ go }\n`);
  expect(readFileSync(summary, 'utf8')).toContain(said);
  expect(existsSync(join(dir, '.git/shallow')), 'history cut').toBe(false);
});
