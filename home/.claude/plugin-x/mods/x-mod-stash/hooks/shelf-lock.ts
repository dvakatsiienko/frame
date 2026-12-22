// 🔒 a lock dir beside a shelf file or a store key that several sessions, and herdr, write

import type { EngineInterface } from 'claude-code';

import { identity } from './session-identity.ts';

// a lock dir this old was left by a crash, never by a live writer (each holds it for well under a second): broken and
// taken. herdr's chat reads the same age (`JOIN_LOCK_STALE_MS` in x-herdr-chat/joins.js), and breaks one by the same steps
const LOCK_STALE_MS = 30 * 1000;
export async function takeShelfLock($: EngineInterface, lock: string) {
    if ((await $.process.run(['mkdir', lock])).exitCode === 0) return true;
    if (!(await isLockStale($, lock))) return false;
    // one breaker at a time, the age read again under it: two waiters that both read the lock stale once both broke it,
    // the second removing the first's fresh lock (FRM-555 step 130); a breaker lock a crash left is stale the same way
    const breaker = `${lock}.break`;
    if ((await $.process.run(['mkdir', breaker])).exitCode !== 0) {
        if (!(await isLockStale($, breaker))) return false;
        // moved aside under a name of its own: a second waiter's move then fails, never removing a fresh breaker
        const aside = `${breaker}.${identity.proc?.pid ?? 0}.${await $.clock.now()}`;
        if ((await $.process.run(['mv', breaker, aside])).exitCode === 0)
            await $.process.run(['rmdir', aside]);
        return false;
    }
    try {
        if (!(await isLockStale($, lock))) return false;
        await $.process.run(['rmdir', lock]);
        return (await $.process.run(['mkdir', lock])).exitCode === 0;
    } finally {
        await $.process.run(['rmdir', breaker]);
    }
}
async function isLockStale($: EngineInterface, lock: string) {
    const at = (await $.fs.stat(lock).catch(() => undefined))?.mtimeMs;
    return at !== undefined && (await $.clock.now()) - at >= LOCK_STALE_MS;
}
// a live holder waited out for 2 s, false once it still holds
export async function waitForShelfLock($: EngineInterface, lock: string) {
    for (let tries = 0; !(await takeShelfLock($, lock)); tries++) {
        if (tries === 20) return false;
        // a process sleep spends none of the hook's 10 s budget, where $.clock.sleep would (engine.md)
        await $.process.run(['sleep', '0.1']);
    }
    return true;
}
// one job under a lock dir several sessions take, a throw when a live holder keeps it
export async function whileLocked<T>(
    $: EngineInterface,
    lock: string,
    job: () => Promise<T>,
) {
    if (!(await waitForShelfLock($, lock)))
        throw new Error('another session holds its lock');
    try {
        return await job();
    } finally {
        await $.process.run(['rmdir', lock]);
    }
}
