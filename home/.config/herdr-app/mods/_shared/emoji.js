// the fleet's emoji store (FRM-753:W17, W18): one json both mod families read, so a tweak there shows everywhere. a
// name the store lacks draws «?» and logs once; a name asked before the store is read draws nothing yet

import { readFile } from 'fs/promises';
import { home } from 'herdr';

/** the live store: frame's source, where the cc mods run from too; a test passes its own fixture */
export const emojiStore = () =>
    `${home()}/frame/home/.claude/plugin-x/mods/emoji.json`;

/** @type {Record<string, string> | null} */
let store = null;
const logged = new Set();

/** reads the store, the live one unless a path is given; one that fails to read keeps the last @param {string} [path] */
export async function loadEmoji(path = emojiStore()) {
    try {
        store = JSON.parse(await readFile(path, 'utf8'));
    } catch (/** @type {any} */ e) {
        console.log(`emoji: the store did not read: ${e?.message ?? e}`);
        // a store never read draws «?», so a broken path shows instead of a blank
        store ??= {};
    }
}

/** the emoji the store holds for a name @param {string} name */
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
