import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// reads the whole repo's import graph, so it lives outside the gate tools' cached push task, whose inputs are the gate
// scripts alone (FRM-740): a red elsewhere in the tree must reach it
test('a file no test imports picks no test in this repo', () => {
    const got = spawnSync(
        'bun',
        '--bun x --no-install vitest related --run --passWithNoTests no-such-file.ts'.split(
            ' ',
        ),
        {
            cwd: join(import.meta.dirname, '../..'),
            encoding: 'utf8',
            timeout: 25_000,
        },
    );

    expect(got.stdout + got.stderr).toContain('No affected test files found');
});
