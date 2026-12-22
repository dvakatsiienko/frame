// the theme as one string, made once for each theme object: a drawing that keys on it is drawn again whatever colour moved

/** @typedef {import('./chat-types.js').Theme} Theme */

/** @type {WeakMap<Theme, string>} */
const stamps = new WeakMap();

/** @param {Theme} t */
export function themeStamp(t) {
    const had = stamps.get(t);
    if (had !== undefined) return had;
    const stamp = JSON.stringify(t);
    stamps.set(t, stamp);
    return stamp;
}
