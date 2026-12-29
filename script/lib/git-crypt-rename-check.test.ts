/* Core */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, onTestFinished, test } from 'vitest';

import { gitEnv } from './git-fixture.ts';

const script = path.resolve(
  import.meta.dirname,
  '../git-crypt-rename-check.ts',
);

const env = gitEnv();

function git(dir: string, ...args: string[]) {
  const run = spawnSync('git', args, {
    cwd:      dir,
    encoding: 'utf8',
    env,
    timeout:  10_000,
  });
  expect(run.status, run.stderr).toBe(0);
}

// a repo whose secret.txt is git-crypt by .gitattributes, then `git mv secret.txt <to>` staged
function renamed(to: string, attributesAfter: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'crypt-rename-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  git(dir, 'init', '-q');
  writeFileSync(
    path.join(dir, '.gitattributes'),
    'secret.txt filter=git-crypt diff=git-crypt\n',
  );
  writeFileSync(path.join(dir, 'secret.txt'), 'a secret\n');
  writeFileSync(path.join(dir, 'plain.txt'), 'nothing\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  git(dir, 'mv', 'secret.txt', to);
  writeFileSync(path.join(dir, '.gitattributes'), attributesAfter);
  git(dir, 'add', '.gitattributes');

  return spawnSync(process.execPath, [ script ], {
    cwd:      dir,
    encoding: 'utf8',
    env,
    timeout:  10_000,
  });
}

test('a git-crypt file renamed to a plain path is refused, naming both paths', () => {
  const run = renamed(
    'moved.txt',
    'secret.txt filter=git-crypt diff=git-crypt\n',
  );

  expect(run.status).toBe(1);
  expect(run.stderr).toContain('secret.txt → moved.txt');
});

test('a git-crypt file renamed under a path that keeps the filter goes through', () => {
  const run = renamed(
    'moved.txt',
    'secret.txt filter=git-crypt diff=git-crypt\nmoved.txt filter=git-crypt diff=git-crypt\n',
  );

  expect(run.status, run.stderr).toBe(0);
});

// d1bddfb5's shape: a plain mv + add, which git stages as a delete and an add, never a rename
test('a git-crypt file deleted beside a plaintext add is refused', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'crypt-rename-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  git(dir, 'init', '-q');
  writeFileSync(
    path.join(dir, '.gitattributes'),
    'secret.txt filter=git-crypt diff=git-crypt\n',
  );
  writeFileSync(path.join(dir, 'secret.txt'), 'a secret\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  git(dir, 'rm', '-q', 'secret.txt');
  writeFileSync(
    path.join(dir, 'elsewhere.md'),
    'a secret, edited on the way\n',
  );
  git(dir, 'add', 'elsewhere.md');

  const run = spawnSync(process.execPath, [ script ], {
    cwd:      dir,
    encoding: 'utf8',
    env,
    timeout:  10_000,
  });

  expect(run.status).toBe(1);
  expect(run.stderr).toContain('secret.txt');
  expect(run.stderr).toContain('elsewhere.md');
});

test('a git-crypt file deleted beside an add the filter covers goes through', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'crypt-rename-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  git(dir, 'init', '-q');
  writeFileSync(
    path.join(dir, '.gitattributes'),
    'secret.txt filter=git-crypt diff=git-crypt\nvault.txt filter=git-crypt diff=git-crypt\n',
  );
  writeFileSync(path.join(dir, 'secret.txt'), 'a secret\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  git(dir, 'rm', '-q', 'secret.txt');
  writeFileSync(path.join(dir, 'vault.txt'), 'a secret, edited on the way\n');
  git(dir, 'add', 'vault.txt');

  const run = spawnSync(process.execPath, [ script ], {
    cwd:      dir,
    encoding: 'utf8',
    env,
    timeout:  10_000,
  });

  expect(run.status, run.stderr).toBe(0);
});

test('a rename that also drops the old pattern is still refused', () => {
  const run = renamed('moved.txt', '');

  expect(run.status).toBe(1);
});

test.each([
  [ 'plaintext', 'a secret\n', 1 ],
  [ 'new ciphertext', '\0GITCRYPT\0two', 0 ],
])('a file encrypted at HEAD, staged as %s', (_, staged, exit) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'crypt-edit-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  git(dir, 'init', '-q');
  writeFileSync(path.join(dir, 'secret.txt'), '\0GITCRYPT\0one');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  writeFileSync(path.join(dir, 'secret.txt'), staged);
  git(dir, 'add', '.');
  const run = spawnSync(process.execPath, [ script ], {
    cwd:      dir,
    encoding: 'utf8',
    env,
    timeout:  10_000,
  });
  expect(run.status, run.stderr).toBe(exit);
});
