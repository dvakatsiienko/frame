// a value kept in the copy's store (herdr's localStorage), read and written without a throw

/** @typedef {{ getItem: (key: string) => string | null, setItem: (key: string, value: string) => void, removeItem: (key: string) => void }} KeptStore */

/** a value kept in the copy's store (herdr's localStorage, which outlives a reload); null when missing or refused @param {KeptStore} store @param {string} key */
export function kept(store, key) {
    try {
        return store.getItem(key);
    } catch {
        return null;
    }
}
/** @param {KeptStore} store @param {string} key @param {string} value an empty value removes it */
export function keep(store, key, value) {
    try {
        if (value) store.setItem(key, value);
        else store.removeItem(key);
    } catch {}
}
