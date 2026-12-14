import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const root = join(import.meta.dirname, '../..');
const keys = {
    X_TURBO_BUN: 'b',
    X_TURBO_CLAUDE: 'c',
    X_TURBO_GIT: 'git',
    X_TURBO_GO: 'g',
    X_TURBO_NODE: 'n',
};

function run(task: string, env: NodeJS.ProcessEnv) {
    return spawnSync('bun', [join(root, 'script/turbo-vitest.ts'), task], {
        cwd: root,
        encoding: 'utf8',
        env: { PATH: process.env.PATH, ...env },
        timeout: 10_000,
    });
}

test('a version turbo keys on, unset, refuses the run and names it', () => {
    const got = run('gate:test-gate-tools', { ...keys, X_TURBO_CLAUDE: '' });
    expect([got.status, got.stderr.trim()]).toEqual([
        2,
        'turbo-vitest: X_TURBO_CLAUDE unset; run through `bun run turbo`, which keys the cache on them',
    ]);
});

test('a task no package.json script names refuses, listing the tasks', () => {
    const got = run('gate:test-none', keys);
    expect([got.status, got.stderr]).toEqual([
        2,
        'turbo-vitest: name a task: gate:test-gate-tools, gate:test-herdr, gate:test-clio, gate:test-mods, gate:test-rest\n',
    ]);
});

test('a task whose globs match no file refuses, never running the whole suite under its name', () => {
    const root = mkdtempSync(
        join(process.env.TMPDIR ?? tmpdir(), 'turbo-vitest-'),
    );
    writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({
            scripts: {
                'gate:test-x':
                    "bun script/turbo-vitest.ts gate:test-x 'gone/*.test.ts'",
            },
        }),
    );
    const got = spawnSync(
        'bun',
        [join(import.meta.dirname, '../turbo-vitest.ts'), 'gate:test-x'],
        {
            cwd: root,
            encoding: 'utf8',
            env: { PATH: process.env.PATH, ...keys },
            timeout: 10_000,
        },
    );
    rmSync(root, { force: true, recursive: true });
    expect([got.status, got.stderr]).toEqual([
        2,
        'turbo-vitest: gate:test-x names no test file; fix its globs in package.json\n',
    ]);
});
