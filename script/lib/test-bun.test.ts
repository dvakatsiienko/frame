import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const root = join(import.meta.dirname, '../..');
const run = (args: string[], env: NodeJS.ProcessEnv = process.env) =>
  spawnSync('bun', args, { cwd: root, encoding: 'utf8', env, timeout: 10_000 });

describe('test-bun', () => {
  test('a path that names no test file runs nothing and says so', () => {
    const r = run([ 'script/test-bun.ts', 'no-such-file' ]);
    expect([ r.status, r.stderr ]).toEqual([
      2,
      'test-bun: no test file has no-such-file in its path\n',
    ]);
  });

  test('a bare `bun test` is refused before a test runs', () => {
    const r = run([ 'test', './script/lib/test-bun.test.ts' ], {
      ...process.env,
      X_TEST: '',
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('start tests with `bun run test [file…]`');
    expect(r.stderr).not.toMatch(/\d+ pass/);
  });
});
