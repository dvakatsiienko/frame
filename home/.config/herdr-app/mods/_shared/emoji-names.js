// the fleet's emoji by name, as the store read last (emoji.js reads it), so a pure module and its test ask it with no herdr
// (FRM-759). a list built at import asks inside a getter: asked at the import it would hold a blank for good

/** @type {Record<string, string> | null} */
let store = null;
let isRead = false;
const logged = new Set();

/** what emoji.js read; `null` is a read that failed: it keeps the last, and a store never read draws «?», so a broken
 * path shows instead of a blank @param {Record<string, string> | null} read */
export function holdEmoji(read) {
    store = read ?? store ?? {};
    isRead ||= read !== null;
}

export const isEmojiRead = () => isRead;

/** the emoji the store holds for a name; one it lacks draws «?» and logs once, one asked before the first read nothing
 * yet @param {string} name */
export function emoji(name) {
    if (!store) return '';
    const found = store[name];
    if (typeof found === 'string') return found;
    if (!logged.has(name)) {
        logged.add(name);
        console.log(`emoji: «${name}» is not in the store`);
    }
    return '?';
}
