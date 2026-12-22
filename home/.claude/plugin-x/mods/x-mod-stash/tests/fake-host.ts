import type { On } from 'claude-code';

// the parts of Claude Code every test world answers for the same way: the mod's store, a command's answer, a folder's
// file. a world keeps only what is its own; a store that refuses is a word in `refuse`, never a second store

type StoreOp = 'delete' | 'get' | 'keys' | 'set';

/**
 * the mod's store in memory, a Map or the record a test reads back. `refuse` hears each call before it runs: a reason it
 * returns fails that call, as a full or busy store would, and a promise holds it
 */
export function hostStore<
    S extends Map<string, unknown> | Record<string, unknown>,
>(
    on: On,
    store: S,
    refuse: (
        op: StoreOp,
        key: string,
    ) => Promise<string | undefined> | string | undefined = () => undefined,
) {
    const map = store instanceof Map ? store : undefined;
    const record = store as Record<string, unknown>;
    // no wait of its own: a test that counts a send's steps counts the mod's alone
    const answer = <T>(op: StoreOp, key: string, run: () => T) => {
        const then = (why: string | undefined) =>
            why ? { deny: why } : { value: run() };
        const why = refuse(op, key);
        return why instanceof Promise ? why.then(then) : then(why);
    };
    on('store.get', (_$, e) =>
        answer('get', e.key, () => (map ? map.get(e.key) : record[e.key])),
    );
    on('store.set', (_$, e) =>
        answer('set', e.key, () => {
            if (map) map.set(e.key, e.value);
            else record[e.key] = e.value;
            return undefined;
        }),
    );
    on('store.keys', () =>
        answer('keys', '', () => (map ? [...map.keys()] : Object.keys(record))),
    );
    on('store.delete', (_$, e) =>
        answer('delete', e.key, () => {
            if (map) map.delete(e.key);
            else delete record[e.key];
            return undefined;
        }),
    );
    return store;
}

/** what a command answers `$.process.run` */
export const processAnswer = (stdout: string, exitCode = 0, stderr = '') => ({
    value: {
        exitCode,
        isStderrTruncated: false,
        isStdoutTruncated: false,
        stderr,
        stdout,
    },
});

/** a file as `$.fs.list` names it in its folder */
export const fileRow = (name: string, mtimeMs = 0) => ({
    isLink: false,
    kind: 'file' as const,
    mtimeMs,
    name,
    size: 1,
});
