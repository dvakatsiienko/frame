// edits of one shelf file asked for close together, landing in the order he made them. no edit waits for another: herdr
// drops what a copy awaits when it closes or reloads, while this module lives on, so a queue behind a dropped write would
// stand still for good. each write carries every edit not in the file yet instead

const TRIES = 3;

/** @typedef {{ read: () => Promise<string | null>, write: (text: string, expected: string | null) => Promise<unknown> }} FileDoor `write` refuses a file that is not `expected` any more */
/** @typedef {(text: string | null) => string} Edit */

/** the one keeper of a file's edits; one a dropped copy left goes with the next */
export function createFileEdits() {
    /** asked for and not in the file yet, oldest first @type {Set<Edit>} */
    const waiting = new Set();
    /**
     * @param {FileDoor} file @param {Edit} edit
     * @returns {Promise<string>} the file's text with the edit in it
     */
    return async (file, edit) => {
        waiting.add(edit);
        try {
            for (let tries = TRIES; ; tries--) {
                const text = await file.read();
                // none of its own left: a write beside this one took it along
                const going = [...waiting];
                const next = going.reduce(
                    (now, one) => one(now),
                    /** @type {string | null} */ (text),
                );
                try {
                    if (next !== text) await file.write(next ?? '', text);
                    for (const one of going) waiting.delete(one);
                    return next ?? '';
                } catch (error) {
                    if (tries <= 1) throw error;
                }
            }
        } finally {
            waiting.delete(edit);
        }
    };
}
