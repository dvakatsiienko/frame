/// <reference types="node" />
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    utimesSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { gitEnv } from '../../../../../script/lib/git-fixture.ts';
import { BREAK_LOCK, LOCK_STALE_MS, breakLockArgs } from './shelf-lock.js';

let dir = '';
let lock = '';
const age = (ms: number) => {
    const at = new Date(Date.now() - ms);
    utimesSync(lock, at, at);
};
beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'shelf-lock-'));
    lock = join(dir, 's1.jsonl.lock');
    mkdirSync(lock);
    age(LOCK_STALE_MS * 2);
});
afterEach(() => rmSync(dir, { force: true, recursive: true }));

const env = gitEnv();
const breakNow = () =>
    spawnSync('/bin/sh', breakLockArgs(lock, Date.now()), {
        env,
        timeout: 10_000,
    }).status === 0;

// a breaker stopped midway: the script itself, waiting on its input in place of `at`
async function stoppedBreaker(at: string) {
    const script = BREAK_LOCK.replace(at, `echo here && read _ ; ${at}`);
    expect(script).not.toBe(BREAK_LOCK);
    const [, , ...args] = breakLockArgs(lock, Date.now());
    const child = spawn('/bin/sh', ['-c', script, ...args], {
        env,
        timeout: 10_000,
    });
    await once(child.stdout, 'data');
    return child;
}

test('the stash breaks a lock by the very same script', () => {
    const own = /BREAK_LOCK = `.*`;/;
    const read = (path: string) =>
        own.exec(readFileSync(new URL(path, import.meta.url), 'utf8'))?.[0];
    expect(read('./shelf-lock.js')).toMatch(own);
    expect(
        read(
            '../../../../.claude/plugin-x/mods/x-mod-stash/hooks/shelf-lock.ts',
        ),
    ).toBe(read('./shelf-lock.js'));
});

// lockf and the stat it reads are the mac's own, where herdr and the stash run
describe.skipIf(process.platform !== 'darwin')(
    'a stale lock, broken by the real shell',
    () => {
        test('is taken, and one fresh again is not', () => {
            expect(breakNow()).toBe(true);
            expect(existsSync(lock)).toBe(true);
            expect(breakNow()).toBe(false);
        });
        test('of five breakers at once, one takes it', async () => {
            const codes = await Promise.all(
                Array.from({ length: 5 }, async () => {
                    const child = spawn(
                        '/bin/sh',
                        breakLockArgs(lock, Date.now()),
                        { env, timeout: 10_000 },
                    );
                    const [code] = await once(child, 'exit');
                    return code;
                }),
            );
            expect(codes.filter((code) => code === 0)).toHaveLength(1);
            expect(existsSync(lock)).toBe(true);
        });
        test('is left alone while another breaker is midway', async () => {
            const other = await stoppedBreaker('rmdir');
            expect(breakNow()).toBe(false);
            other.stdin.write('\n');
            const [code] = await once(other, 'exit');
            expect(code).toBe(0);
            expect(breakNow()).toBe(false);
        });
        test('a breaker killed before it broke: the next one takes the lock, and one alone', async () => {
            const dead = await stoppedBreaker('rmdir');
            dead.kill('SIGKILL');
            await once(dead, 'exit');
            expect([breakNow(), breakNow()]).toEqual([true, false]);
        });
        test('a breaker killed between its two steps leaves a free lock and nothing else', async () => {
            const dead = await stoppedBreaker('mkdir');
            dead.kill('SIGKILL');
            await once(dead, 'exit');
            expect(existsSync(lock)).toBe(false);
            expect(breakNow()).toBe(false);
            mkdirSync(lock);
            expect(breakNow()).toBe(false);
        });
    },
);
