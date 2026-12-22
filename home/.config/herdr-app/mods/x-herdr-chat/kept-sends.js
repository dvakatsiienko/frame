// his messages on their way, kept by thread until each is answered: a reload mid-send drops the code that waits for the
// answer, and the words live nowhere else by then (FRM-768)

import { keep, kept } from './kept-store.js';

const KEY = 'sends:going';

/**
 * @typedef {object} KeptSend
 * @property {string} id
 * @property {string} address the terminal it goes to
 * @property {string | null} file the thread's transcript
 * @property {string} said his words as the quill held them
 * @property {string[]} files the files that went with them
 * @property {string} message the line sent: the words, then each file's path
 * @property {{ isNormal: boolean }} [pull] no send: a × whose ↑ went, vim in normal mode or not; what it pulled is in Claude's box
 * @property {number | null} [start] where the transcript ended as it went; missing while it only waits its turn
 */

/** @param {import('./kept-store.js').KeptStore} store @param {() => string} newId */
export function createKeptSends(store, newId) {
    /** @returns {KeptSend[]} */
    function all() {
        try {
            const sends = JSON.parse(kept(store, KEY) ?? '[]');
            return Array.isArray(sends)
                ? sends.filter((s) => typeof s?.message === 'string')
                : [];
        } catch {
            return [];
        }
    }
    /** @param {KeptSend[]} sends */
    const write = (sends) =>
        keep(store, KEY, sends.length ? JSON.stringify(sends) : '');
    /** sends a refusing store never took: theirs to finish, no reload can see them @type {Set<string>} */
    const unkept = new Set();
    /** @param {string} id */
    const isKept = (id) => all().some((s) => s.id === id);

    return {
        /** @param {Omit<KeptSend, 'id' | 'start'>} send @returns {string} its id */
        add(send) {
            const id = newId();
            write([...all(), { ...send, id }]);
            if (!isKept(id)) unkept.add(id);
            return id;
        },
        /**
         * every send the build before a reload left, under new ids: that build's code may still run, and by its old ids
         * it owns none of them any more
         */
        claim() {
            const claimed = all().map((s) => ({ ...s, id: newId() }));
            write(claimed);
            return claimed;
        },
        /** it arrived, or its words are back with him @param {string} id */
        done(id) {
            unkept.delete(id);
            write(all().filter((s) => s.id !== id));
        },
        /** false once a reload claimed it: its words are the new build's to send or give back @param {string} id */
        isOwn: (id) => unkept.has(id) || isKept(id),
        /** @param {string} id @param {number | null} start */
        started: (id, start) =>
            write(all().map((s) => (s.id === id ? { ...s, start } : s))),
    };
}
