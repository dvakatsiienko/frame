// edits of one shelf file asked for close together, landing in the order he made them. no edit waits for another: herdr
// drops what a copy awaits when it closes or reloads, while this module lives on, so a queue behind a dropped write would
// stand still for good. each write carries the fresh edits not in the file yet instead, and one that lands late has the
// later ones run again after it

const TRIES = 3;
/** how often a file is read again for the answer of a write beside this one, on its way still or lost with its copy */
const LOOKS = 3;
/** an edit this much older than the one now asked for was given up by its copy: his button took it back by then */
const GOES_ALONG_MS = 10_000;

/** @typedef {{ read: () => Promise<string | null>, write: (text: string, expected: string | null) => Promise<unknown> }} FileDoor `write` refuses a file that is not `expected` any more */
/** @typedef {(text: string | null) => string} Edit */
/** @typedef {{ next: string, over: string | null }} Sent a write herdr has not answered: the text it puts there, over which */
/** @typedef {{ at: number, edit: Edit, landed: string | null, sent: Set<Sent> }} Asked `landed` the file's text once it was in */

/**
 * where an edit is, by the file's text now: `in` the file, `out` of it, or `unsure`: a write that held it went over another
 * text, so it is in the file or was refused, and only its answer says which
 * @param {Asked} one @param {string | null} text @returns {'in' | 'out' | 'unsure'}
 */
function whereIs({ sent }, text) {
    if ([...sent].some(({ next }) => next === text)) return 'in';
    return [...sent].every(({ over }) => over === text) ? 'out' : 'unsure';
}

/** the one keeper of a file's edits; one a dropped copy left goes with the next */
export function createFileEdits() {
    /** in the order he asked: those not in the file yet, and the landed ones an earlier one may still go under @type {Set<Asked>} */
    const asked = new Set();
    /** when the newest edit so far was asked for: the idle clock dates its press back */
    let newestAt = Number.NEGATIVE_INFINITY;
    /** @param {Asked} one */
    const isFresh = (one) => newestAt - one.at <= GOES_ALONG_MS;

    /** a landed one goes once no earlier one waits, or none fresh enough to matter */
    function forgetLanded() {
        let isEarlierWaiting = false;
        for (const one of asked) {
            if (one.landed === null) isEarlierWaiting = true;
            else if (!isEarlierWaiting || !isFresh(one)) asked.delete(one);
        }
    }

    /**
     * what one write runs, in his order: `own`, the fresh ones out of the file, and each fresh one asked for after the
     * first of those, in the file or not, so an earlier value never ends on top of a later one
     * @param {Asked} own @param {string | null} text
     */
    function goingWith(own, text) {
        let isUnder = false;
        return [...asked].filter((one) => {
            const isOut = one.landed === null && whereIs(one, text) === 'out';
            const isGoing = one === own || (isFresh(one) && (isOut || isUnder));
            isUnder ||= isGoing;
            return isGoing;
        });
    }

    /**
     * @param {FileDoor} file @param {Edit} edit @param {number} [at] when he asked for it
     * @returns {Promise<string>} the file's text with the edit in it
     */
    return async (file, edit, at = Date.now()) => {
        /** @type {Asked} */
        const own = { at, edit, landed: null, sent: new Set() };
        asked.add(own);
        newestAt = Math.max(newestAt, at);
        let looks = LOOKS;
        let tries = TRIES;
        try {
            for (;;) {
                const text = await file.read();
                // a write beside this one took it along
                if (own.landed !== null) return own.landed;
                if (text !== null && whereIs(own, text) === 'in') {
                    own.landed = text;
                    return text;
                }
                const isUnsure = [...asked].some(
                    (one) =>
                        one.landed === null &&
                        (one === own || isFresh(one)) &&
                        whereIs(one, text) === 'unsure',
                );
                if (looks > 0 && isUnsure) {
                    looks -= 1;
                    continue;
                }
                const going = goingWith(own, text);
                const next =
                    going.reduce(
                        (now, one) => one.edit(now),
                        /** @type {string | null} */ (text),
                    ) ?? '';
                const sent = { next, over: text };
                try {
                    if (next !== text) {
                        for (const one of going) one.sent.add(sent);
                        await file.write(next, text);
                    }
                    for (const one of going) one.landed = next;
                    return next;
                } catch (error) {
                    for (const one of going) one.sent.delete(sent);
                    if (own.landed !== null) return own.landed;
                    tries -= 1;
                    if (tries < 1) throw error;
                }
            }
        } finally {
            if (own.landed === null) asked.delete(own);
            forgetLanded();
        }
    };
}
