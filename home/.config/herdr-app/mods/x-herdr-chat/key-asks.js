// a press another mod heard for the chat (the status bar's keys, an orbit preview, a drop on the header) reaches it as a time
// in herdr's shared values, read again at every draw: this record is where each is heard once

// a press the chat slept through is dropped, never acted on late
const ASK_FRESH_MS = 2000;

/** @typedef {'annotate' | 'drop' | 'effort' | 'escape' | 'find' | 'quill' | 'view'} AskName */

/**
 * @param {Partial<Record<AskName, unknown>>} [seen] what stood there before this load, for an ask that must not act again
 */
export function createAsks(seen = {}) {
    /** @type {Partial<Record<AskName, unknown>>} */
    const last = { ...seen };
    return {
        /**
         * whether the press is new, fresh and this chat's to act on. one seen while it is not stays unheard: the status bar
         * shows the chat and writes the press in one tick, so a draw can see it while the chat is still hidden
         * @param {AskName} name @param {unknown} ask the press's time
         * @param {{ isHere: boolean, isOverElsewhere?: boolean, now: number }} at
         *   `isOverElsewhere`: a press made while the chat is not there is over, it waits for no later draw
         */
        heard(name, ask, { isHere, isOverElsewhere = false, now }) {
            const isNew = ask !== last[name];
            if (isHere || isOverElsewhere) last[name] = ask;
            return (
                isHere &&
                isNew &&
                typeof ask === 'number' &&
                now - ask < ASK_FRESH_MS
            );
        },
    };
}
