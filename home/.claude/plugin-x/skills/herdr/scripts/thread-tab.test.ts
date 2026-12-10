import { spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { parseThreadTabArgs } from './thread-tab.ts';

describe('parseThreadTabArgs', () => {
    it('takes a terminal and a name', () => {
        expect(parseThreadTabArgs(['t7b', '⚡ ⭐ starry | chores'])).toEqual({
            name: '⚡ ⭐ starry | chores',
            terminal: 't7b',
        });
    });

    it.each([
        [[]],
        [['t7b']],
        [['t7b', '']],
        [['', 'name']],
        [['t7b', 'name', 'extra']],
    ])('refuses %j', (argv) => {
        expect(parseThreadTabArgs(argv)).toBeNull();
    });
});

describe('thread-tab.ts as a command', () => {
    const file = fileURLToPath(new URL('./thread-tab.ts', import.meta.url));
    const dir = mkdtempSync(join(tmpdir(), 'thread-tab-'));
    const calls = join(dir, 'calls');
    writeFileSync(
        join(dir, 'herdr-app'),
        `#!/bin/sh
echo "herdr-app $@" >> "${calls}"
[ "$1" = ls ] && echo '{"spaces":[{"id":"spOther","active":false,"tabs":[]},{"id":"spShown","active":true,"tabs":[{"id":"tbClio","terminals":[{"terminal":"t1"}]}]}]}'
exit 0
`,
        { mode: 0o755 },
    );
    writeFileSync(
        join(dir, 'hc'),
        `#!/bin/sh
echo "hc $@" >> "${calls}"
[ "$STUB_LABEL" != fail ]
`,
        { mode: 0o755 },
    );
    const told = () => readFileSync(calls, 'utf8').trim().split('\n');
    beforeEach(() => rmSync(calls, { force: true }));
    const run = (args: string[], label = 'ok') =>
        spawnSync(process.execPath, args, {
            encoding: 'utf8',
            env: {
                ...process.env,
                PATH: `${dir}:${process.env.PATH}`,
                STUB_LABEL: label,
            },
            timeout: 10_000,
        });
    afterAll(() => rmSync(dir, { force: true, recursive: true }));

    it('gives the thread a new last tab in the shown space and never touches his focus', () => {
        const done = run([file, 't7b', 'a name']);
        const tab = done.stdout.trim();
        expect(done.status).toBe(0);
        expect(tab).toMatch(/^tb[0-9a-f]{32}$/);
        expect(told()).toEqual([
            'herdr-app ls',
            `hc label t7b herdr.space=spShown herdr.tab=${tab}`,
            `herdr-app do tab.rename {"id":"${tab}","name":"a name"}`,
        ]);
    });

    it('only renames the tab of a thread that has one', () => {
        const done = run([file, 't1', 'a name']);
        expect(done.stdout.trim()).toBe('tbClio');
        expect(told()).toEqual([
            'herdr-app ls',
            'herdr-app do tab.rename {"id":"tbClio","name":"a name"}',
        ]);
    });

    it('exits 1 with one line when no tab came back', () => {
        const done = run([file, 't7b', 'a name'], 'fail');
        expect(done.status).toBe(1);
        expect(done.stderr.trim().split('\n')).toHaveLength(1);
        expect(done.stdout).toBe('');
    });

    it('exits 2 with the usage on bad arguments', () => {
        const done = run([file, 't7b']);
        expect(done.status).toBe(2);
        expect(done.stderr).toContain('usage');
    });

    it('runs nothing when imported, extra arguments included', () => {
        const done = run([
            '--input-type=module',
            '-e',
            `await import(${JSON.stringify(file)}); console.log('imported')`,
            'extra',
        ]);
        expect(done.status).toBe(0);
        expect(done.stdout.trim()).toBe('imported');
        expect(existsSync(calls)).toBe(false);
    });
});
