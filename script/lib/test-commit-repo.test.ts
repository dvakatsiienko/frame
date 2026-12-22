import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// reads the whole repo's import graph, so it lives outside the gate tools' cached push task, whose inputs are the gate
// scripts alone (FRM-740): a red elsewhere in the tree must reach it
test('a changed file no test imports picks no test in this repo', () => {
  const bin = mkdtempSync(join(tmpdir(), 'test-commit-repo-'));
  // bun asks git what changed: one script here, whatever this tree holds
  writeFileSync(
    join(bin, 'git'),
    `#!/bin/sh\ncase "$*" in\n*'diff --name-only'*) echo script/turbo-proof.ts ;;\n*'ls-files --others'*) ;;\n*) exec ${ Bun.which('git') } "$@" ;;\nesac\n`,
    { mode: 0o755 },
  );
  const got = spawnSync('bun', [ 'run', 'test', '--changed' ], {
    cwd:      join(import.meta.dirname, '../..'),
    encoding: 'utf8',
    env:      { ...process.env, PATH: `${ bin }:${ process.env.PATH }` },
    timeout:  25_000,
  });

  expect(got.stdout + got.stderr).toContain(
    '1 changed file, but no test files are affected',
  );
});
