import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const script = join(import.meta.dirname, '../turbo-report.ts');

// two pushes as the twin keeps them: one ran the mods task, one replayed it
function stateWithTwoPushes() {
    const state = mkdtempSync(
        join(process.env.TMPDIR ?? tmpdir(), 'turbo-report-'),
    );
    mkdirSync(join(state, 'turbo-runs'));
    const push = (file: string, sha: string, status: string, secs: number) =>
        writeFileSync(
            join(state, 'turbo-runs', file),
            JSON.stringify({
                scm: { sha },
                tasks: [
                    {
                        cache: { status },
                        execution: { endTime: secs * 1000, startTime: 0 },
                        taskId: '//#gate:test-mods',
                    },
                ],
            }),
        );
    push('20261214T100000-aaaa.json', 'aaaa1111', 'MISS', 30);
    push('20261214T110000-bbbb.json', 'bbbb2222', 'HIT', 1);
    return state;
}

const report = (state: string, ...args: string[]) =>
    spawnSync('bun', [script, ...args], {
        encoding: 'utf8',
        env: { ...process.env, X_STATE: state },
        timeout: 10_000,
    });

test('per task it prints its hits of its runs and its seconds', () => {
    const got = report(stateWithTwoPushes());
    expect(got.status, got.stderr).toBe(0);
    expect(got.stdout).toContain(
        'gate:test-mods: 1 of 2 hits (50 %), median 15.5 s, 31 s in all',
    );
});

test('for a sha it names which tasks were hits', () => {
    const got = report(stateWithTwoPushes(), '--sha', 'bbbb');
    expect(got.status, got.stderr).toBe(0);
    expect(got.stdout).toContain('hit  gate:test-mods 1.0 s');
    expect(got.stdout).not.toContain('aaaa');
});

test('a summary that fails to parse or holds no task is named and left out', () => {
    const state = stateWithTwoPushes();
    writeFileSync(
        join(state, 'turbo-runs', '20261214T120000-cut.json'),
        '{"tas',
    );
    writeFileSync(join(state, 'turbo-runs', '20261214T130000-old.json'), '{}');
    const got = report(state);
    expect(got.status, got.stderr).toBe(0);
    expect(got.stderr).toContain(
        '20261214T120000-cut.json holds no run summary',
    );
    expect(got.stdout).toContain('gate:test-mods: 1 of 2 hits');
});
