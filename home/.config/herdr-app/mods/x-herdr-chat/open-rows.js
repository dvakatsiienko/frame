// the rows he opened, by id as they stood at his press: an older page may give a message another id since, so each is
// looked up under its message's id now

import { rowIdNow } from './row-id.js';

/** @param {(id: string) => string} idNow the id of the row that holds a message's line now */
export function createOpenRows(idNow) {
    /** @type {Set<string>} */
    const open = new Set();
    /** @param {string} id the id it was opened by */
    const openedAs = (id) =>
        open.has(id)
            ? id
            : [...open].find((was) => rowIdNow(was, idNow) === id);
    return {
        clear: () => open.clear(),
        /** @param {string} id */
        close(id) {
            const was = openedAs(id);
            return was !== undefined && open.delete(was);
        },
        /** @param {string} id */
        has: (id) => openedAs(id) !== undefined,
        /** @param {string} id */
        open: (id) => open.add(id),
    };
}
