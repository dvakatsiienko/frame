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

    return {
        /** @param {Omit<KeptSend, 'id' | 'start'>} send @returns {string} its id */
        add(send) {
            const id = newId();
            write([...all(), { ...send, id }]);
            return id;
        },
        all,
        /** it arrived, or its words are back with him @param {string} id */
        done: (id) => write(all().filter((s) => s.id !== id)),
        /** @param {string} id @param {number | null} start */
        started: (id, start) =>
            write(all().map((s) => (s.id === id ? { ...s, start } : s))),
    };
}
