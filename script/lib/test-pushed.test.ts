import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';

import { gitEnv } from './git-fixture.ts';

const root = join(import.meta.dirname, '../..');
const mod = 'home/.claude/plugin-x/mods/x-mod-a';
const zeros = '0'.repeat(40);

// a repo whose origin holds its first commit; its mods runner notes what it was asked and ends as told
function fixture(exit = 0) {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'test-pushed-'));
  const repo = join(dir, 'repo');
  const write = (path: string, text: string) => {
    mkdirSync(join(repo, dirname(path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  mkdirSync(join(repo, 'script/lib'), { recursive: true });

  for (const file of [
    'test-pushed.ts',
    'lib/commit-ledger.ts',
    'lib/commit-paths.ts',
    'lib/piece-suites.ts',
    'lib/memory-only.sh',
  ])
    copyFileSync(join(root, 'script', file), join(repo, 'script', file));
  write('turbo.json', '{"tasks":{}}');
  write('mods-test.sh', `echo "$*" >>"${ dir }/ran"\nexit ${ exit }\n`);
  write(
    'package.json',
    JSON.stringify({ scripts: { 'mods:test': 'sh mods-test.sh' } }),
  );
  write(`${ mod }/.claude-plugin/plugin.json`, '{}');
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd:      repo,
      encoding: 'utf8',
      env:      gitEnv(),
      timeout:  10_000,
    }).trim();
  const commit = (path: string) => {
    write(path, 'x\n');
    git('add', '-A');
    git('commit', '-q', '-m', path);

    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  const base = commit('base');
  git('update-ref', 'refs/remotes/origin/main', base);
  const prove = (sha: string) => {
    mkdirSync(join(dir, 'state'), { recursive: true });
    writeFileSync(
      join(dir, 'state/commit-ledger.tsv'),
      `t\t${ sha }\tproven\tA\n`,
      { flag: 'a' },
    );
  };
  const push = (sha: string, remote = base) =>
    spawnSync('bun', [ join(repo, 'script/test-pushed.ts') ], {
      cwd:      repo,
      encoding: 'utf8',
      env:      { ...gitEnv(), X_STATE: join(dir, 'state') },
      input:    `refs/heads/main ${ sha } refs/heads/main ${ remote }\n`,
      timeout:  10_000,
    });
  const ran = () =>
    existsSync(join(dir, 'ran')) ? readFileSync(join(dir, 'ran'), 'utf8') : '';

  return { commit, dir, git, prove, push, ran, repo, write };
}

test('pushed code in no green piece gets one line and goes out; proven code, prose and a deleted branch get none', () => {
  const { commit, git, prove, push } = fixture();
  const sha = commit('script/a.ts');
  // a new branch has no remote sha: what origin holds already is not counted
  const got = push(sha, zeros);
  expect(got.status, got.stderr).toBe(0);
  expect(got.stdout.trim().split('\n')).toEqual([
    expect.stringContaining(
      `1 pushed commit has no green piece, the newest ${ sha.slice(0, 8) }`,
    ),
  ]);
  prove(sha);
  expect(push(commit('docs/a.md')).stdout).toBe('');
  expect(push(zeros).stdout).toBe('');
  // a branch older than turbo.json goes out too
  git('rm', '-q', 'turbo.json');
  expect(push(commit('script/b.ts')).status).toBe(0);
});

test('a cc mod in no green piece runs alone at the pushed commit, and its red stops the push', () => {
  const { commit, prove, push, ran } = fixture(3);
  const sha = commit(`${ mod }/hooks/a.ts`);
  expect(push(sha).status).toBe(3);
  expect(ran()).toBe(`--at ${ sha } x-mod-a\n`);
  prove(sha);
  expect(push(sha).status).toBe(0);
  expect(ran().split('\n')).toHaveLength(2);
});

// lefthook counts a push's files from the checkout's HEAD: level with origin, a worktree's push once skipped every check
test("a push of another branch's commit runs its checks from a checkout level with origin", () => {
  const { dir, git, repo, write } = fixture();
  const lefthook = join(root, 'node_modules/.bin/lefthook');
  write(
    'lefthook.yaml',
    'rc: ./script/lib/lefthook-rc.sh\npre-push:\n  commands:\n    red:\n      run: exit 3\n',
  );
  copyFileSync(
    join(root, 'script/lib/lefthook-rc.sh'),
    join(repo, 'script/lib/lefthook-rc.sh'),
  );
  git('branch', '-M', 'main');
  git('init', '-q', '--bare', join(dir, 'origin'));
  git('remote', 'add', 'origin', join(dir, 'origin'));
  git('push', '-q', 'origin', 'HEAD:refs/heads/main');
  git('fetch', '-q', 'origin');
  git('branch', '-q', '-u', 'origin/main');
  const side = git('commit-tree', '-p', 'HEAD', '-m', 'side', 'HEAD^{tree}');
  const run = (command: string, ...args: string[]) =>
    spawnSync(command, args, {
      cwd:      repo,
      encoding: 'utf8',
      env:      { ...gitEnv(), LEFTHOOK_BIN: lefthook },
      timeout:  10_000,
    });
  run(lefthook, 'install');
  expect(run('git', 'push', 'origin', `${ side }:refs/heads/side`).status).toBe(
    1,
  );
});
