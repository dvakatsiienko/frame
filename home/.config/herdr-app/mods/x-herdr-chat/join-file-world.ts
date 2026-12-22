// the join files and their lock dirs in memory, on a fake clock, for every test that joins: a lock held elsewhere stays
// held, a stale one is broken once, and a write over a file changed since its read is refused, as herdr's writeTextFile
// refuses it

export function joinFiles({ now = 0 } = {}) {
    const files = new Map<string, string>();
    /** the lock dirs that stand; one a test adds is another writer's */
    const locks = new Set<string>();
    const own = new Set<string>();
    const writes: string[] = [];
    const at = {
        /** every file is held by another writer */
        isHeld: false,
        isWriteRefused: false,
        /** how old another writer's lock is */
        lockAgeMs: 0,
        /** what happens as a lock is asked for */
        locking: async () => {},
        now,
        /** what happens between an edit's read and its write */
        writing: () => {},
    };
    return {
        at,
        files,
        io: {
            breakLock: async (path: string) => {
                if (!locks.has(path) || own.has(path)) return false;
                own.add(path);
                return true;
            },
            lock: async (path: string) => {
                await at.locking();
                if (at.isHeld || locks.has(path)) return false;
                locks.add(path);
                own.add(path);
                return true;
            },
            lockAge: async (path: string) =>
                locks.has(path) ? (own.has(path) ? 0 : at.lockAgeMs) : null,
            now: () => at.now,
            read: async (path: string) => files.get(path) ?? null,
            sleep: async (ms: number) => {
                at.now += ms;
            },
            unlock: async (path: string) => {
                locks.delete(path);
                own.delete(path);
            },
            write: async (
                path: string,
                text: string,
                expected: string | null,
            ) => {
                at.writing();
                if (at.isWriteRefused) throw new Error('refused');
                if ((files.get(path) ?? null) !== expected)
                    throw new Error('stale');
                writes.push(text);
                files.set(path, text);
            },
        },
        locks,
        writes,
    };
}
