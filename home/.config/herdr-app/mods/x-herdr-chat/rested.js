// an edit written once his keys rest, one per thread or note: a newer key replaces it, and leaving writes it at once, so
// no edit is lost to a quick switch (FRM-768)

/** @typedef {import('./chat-types.js').Context} Context */

export function createRested() {
    /** @type {Map<string, (cx: Context) => void>} */
    const waiting = new Map();
    /** @param {string} key @param {Context} cx */
    function now(key, cx) {
        const run = waiting.get(key);
        waiting.delete(key);
        run?.(cx);
    }
    return {
        /** the edit is written another way, or is no longer wanted @param {string} key */
        drop: (key) => waiting.delete(key),
        /** every edit still resting, written now @param {Context} cx */
        leave(cx) {
            // oxlint-disable-next-line unicorn/no-useless-spread -- a copy: a run may rest its key again
            for (const key of [...waiting.keys()]) now(key, cx);
        },
        /** @param {string} key @param {number} ms @param {(cx: Context) => void} run @param {Context} cx */
        rest(key, ms, run, cx) {
            waiting.set(key, run);
            cx.timer.after(ms, (later) => {
                if (waiting.get(key) === run) now(key, later);
            });
        },
    };
}
