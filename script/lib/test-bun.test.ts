import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { gitEnv } from './git-fixture.ts';
import { changedTests } from './test-files.ts';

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

  test('a broken timings file never stops a run', () => {
    const state = mkdtempSync(join(tmpdir(), 'test-bun-state-'));
    const timings = join(state, 'bun-test-timings.json');
    writeFileSync(timings, '{"a');
    const r = run([ 'script/test-bun.ts', 'script/lib/agent-trailer.test.ts' ], {
      ...process.env,
      X_STATE: state,
    });
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(timings) && readFileSync(timings, 'utf8')).not.toBe(
      '{"a',
    );
  });

  // bun's own `--changed` asks no plugin, so a change in `_shared` missed every mod that imports it beside itself
  test('a changed file picks each test its imports reach, through a mod, a dynamic import and a new file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'test-bun-changed-'));
    const mods = 'home/.config/herdr-app/mods';
    const write = (path: string, body: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), body);
    };
    const git = (...args: string[]) =>
      spawnSync('git', args, { cwd: dir, env: gitEnv(), timeout: 10_000 });
    write(`${ mods }/_shared/shelf.js`, "import './deep.js';\n");
    write(`${ mods }/_shared/deep.js`, '');
    write(`${ mods }/m/view.js`, "import './shelf.js';\n");
    write('late.ts', 'export const x = <T>(a: T) => a;\n');
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '--no-verify', '-m', 'base');
    const files = [ `${ mods }/m/view.test.ts`, 'late.test.ts', 'other.test.ts' ];
    write(files[ 0 ] ?? '', "import './view.js';\n");
    write(files[ 1 ] ?? '', "const { x } = await import('./late.ts');\nx(1);\n");
    write(files[ 2 ] ?? '', '');
    git('add', '-A');
    git('commit', '-q', '--no-verify', '-m', 'tests');

    write(`${ mods }/_shared/deep.js`, '// changed\n');
    expect(changedTests(dir, files)).toEqual({
      changed: 1,
      tests:   [ files[ 0 ] ],
    });
    write('late.ts', 'export const x = 1;\n');
    write('new.ts', '');
    expect(changedTests(dir, files)).toEqual({
      changed: 3,
      tests:   files.slice(0, 2),
    });
  });
});
