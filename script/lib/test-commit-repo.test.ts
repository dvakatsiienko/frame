import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// reads the whole repo's import graph, so it lives outside the gate tools' cached push task, whose inputs are the gate
// scripts alone (FRM-740): a red elsewhere in the tree must reach it
test('a changed file no test imports picks no test in this repo', () => {
  const bin = mkdtempSync(join(tmpdir(), 'test-commit-repo-'));
  // the runner asks git what changed: one script here, whatever this tree holds
  writeFileSync(
    join(bin, 'git'),
    `#!/bin/sh\ncase "$*" in\n*'diff --name-only'*) printf 'script/turbo-proof.ts\\0' ;;\n*'ls-files --others'*) ;;\n*) exec ${ Bun.which('git') } "$@" ;;\nesac\n`,
    { mode: 0o755 },
  );
  const got = spawnSync('bun', [ 'run', 'test', '--changed' ], {
    cwd:      join(import.meta.dirname, '../..'),
    encoding: 'utf8',
    env:      { ...process.env, PATH: `${ bin }:${ process.env.PATH }` },
    timeout:  25_000,
  });

  expect([ got.status, got.stderr ]).toEqual([
    4,
    'test-bun: 1 changed file, no test imports it\n',
  ]);
});
