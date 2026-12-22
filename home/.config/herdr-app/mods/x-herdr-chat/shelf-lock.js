// a shelf file two chats and x-mod-stash write, edited under the lock dir beside it (`<file>.lock`, a mkdir). the stash
// takes and breaks the same lock by the same steps (its shelf-lock.ts)

// how long an edit waits for a lock held elsewhere before it gives up
const LOCK_WAIT_MS = 2000;
const LOCK_RETRY_MS = 100;
// a lock dir this old was left by a crash, never by a live writer (each holds it for well under a second)
export const LOCK_STALE_MS = 30 * 1000;

/**
 * breaks a stale lock dir and takes it, one breaker at a time: the breaker's own lock is the kernel's, on the open
 * folder, so it ends with its process and a breaker that dies midway leaves nothing behind. the age is read again under
 * it. `$1` the lock dir, `$2` now and `$3` the stale age, both in seconds
 */
export const BREAK_LOCK = `exec 9<"\${1%/*}" && /usr/bin/lockf -s -t 0 9 && at=$(/usr/bin/stat -f %m "$1") && [ $(($2 - at)) -ge "$3" ] && rmdir "$1" && mkdir "$1"`;

/** @param {string} lock @param {number} now @returns {string[]} the arguments of `sh` */
export const breakLockArgs = (lock, now) => [
    '-c',
    BREAK_LOCK,
    'sh',
    lock,
    String(Math.floor(now / 1000)),
    String(LOCK_STALE_MS / 1000),
];

/**
 * @typedef {{ lock: (path: string) => Promise<boolean>, unlock: (path: string) => Promise<void>,
 *   lockAge: (path: string) => Promise<number | null>, breakLock: (path: string) => Promise<boolean>,
 *   read: (path: string) => Promise<string | null>,
 *   write: (path: string, text: string, expected: string | null) => Promise<unknown>,
 *   sleep: (ms: number) => Promise<void>, now: () => number }} LockIo `breakLock`: a stale one broken and taken
 */

/** @param {LockIo} io @param {string} lock */
async function takeStaleLock(io, lock) {
    const age = await io.lockAge(lock);
    return age !== null && age >= LOCK_STALE_MS && (await io.breakLock(lock));
}

/**
 * a file rewritten under its lock dir: «none» when there is nothing to write; «held» when the lock stays held past ~2 s
 * or the write fails, nothing written then
 * @param {LockIo} io @param {string} path @param {(was: string | null) => string | null} edit null: nothing to write
 * @returns {Promise<'written' | 'none' | 'held'>}
 */
export async function editLocked(io, path, edit) {
    const lock = `${path}.lock`;
    const until = io.now() + LOCK_WAIT_MS;
    while (!(await io.lock(lock)) && !(await takeStaleLock(io, lock))) {
        if (io.now() >= until) return 'held';
        await io.sleep(LOCK_RETRY_MS);
    }
    try {
        // herdr writes only over the text it read, null for a new file
        const was = await io.read(path);
        const next = edit(was);
        if (next === null) return 'none';
        await io.write(path, next, was);
        return 'written';
    } catch {
        return 'held';
    } finally {
        await io.unlock(lock).catch(() => {});
    }
}
