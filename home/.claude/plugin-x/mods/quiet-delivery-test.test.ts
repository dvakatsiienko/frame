import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { deadlineOf, deliveryTestState } from './quiet-delivery-test.ts';
import { QUIET_LOG_APPEND } from './x-mod-stash/hooks/parse.ts';

const line = (verdict: string, deliveryTest?: string) =>
    JSON.stringify({
        at: 1,
        from: 'frame-5e',
        verdict,
        ...(deliveryTest ? { deliveryTest } : {}),
    });

test('a nonce with no log line reads none', () => {
    expect(deliveryTestState(line('held'), 'c1')).toBe('none');
});

test('a held nonce reads held', () => {
    expect(deliveryTestState(line('held', 'c1'), 'c1')).toBe('held');
});

test('a flushed line beats its held one, across two days', () => {
    expect(
        deliveryTestState(
            `${line('held', 'c1')}\n\n${line('flushed', 'c1')}\n`,
            'c1',
        ),
    ).toBe('flushed');
});

test("another nonce's lines and a torn line are ignored", () => {
    expect(
        deliveryTestState(
            `${line('flushed', 'c2')}\n{"at":1,\n${line('held', 'c1')}\n`,
            'c1',
        ),
    ).toBe('held');
});

test('the deadline reads the default wait + 2 bare, n after --deadline, undefined for anything else', () => {
    expect(
        [
            [],
            ['--deadline', '3'],
            ['--nope'],
            ['--deadline'],
            ['--deadline', '0'],
            ['x', '--deadline', '3'],
        ].map(deadlineOf),
    ).toEqual([12, 3, undefined, undefined, undefined, undefined]);
});

test('a bare deadline follows the idle wait dima set, falling back to 10 outside 1–60', () => {
    expect([30, 61, 'x', undefined].map((w) => deadlineOf([], w))).toEqual([
        32, 12, 12, 12,
    ]);
});

test("the log's append makes its dir and keeps every byte of the lines before", () => {
    const home = mkdtempSync(join(tmpdir(), 'quiet-log-'));
    const file = join(home, 'a dir/2026-10-12.jsonl');
    const texts = [
        line('it\'s 5 % "x" $HOME \\n 🦉'),
        '{"at":2,"torn',
        '{"at":3}',
    ];
    for (const lines of [texts.slice(0, 1), texts.slice(1)])
        spawnSync('sh', ['-c', QUIET_LOG_APPEND, 'sh', file, ...lines], {
            timeout: 10_000,
        });
    const kept = readFileSync(file, 'utf8');
    rmSync(home, { force: true, recursive: true });
    expect(kept).toBe(texts.map((t) => `\n${t}\n`).join(''));
});
