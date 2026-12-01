// the deck's old name, the only code that spells it (FRM-709): herdr keeps each mod's saved store apart, so a block
// that leaves the deck carries its saved part over once, from the deck's store files in herdr's data dir

/** the mod the blocks left */
export const LEGACY_DECK = 'x-herdr-deck';

/**
 * a value the deck saved under `key`, read from its store files (one per copy's props), or null when none holds it
 * @param {string} key
 * @param {{ appHome: () => string, readdir: (dir: string) => Promise<string[]>, readTextFile: (path: string) => Promise<string | null> }} io
 */
export async function legacyDeckValue(key, io) {
    const dir = `${io.appHome()}/data/${LEGACY_DECK}`;
    const names = await io.readdir(dir).catch(() => []);
    for (const name of names.filter((n) =>
        /^store(-[0-9a-f]+)?\.json$/.test(n),
    )) {
        const text = await io.readTextFile(`${dir}/${name}`).catch(() => null);
        try {
            const value = JSON.parse(text ?? '{}')?.[key];
            if (typeof value === 'string') return value;
        } catch {
            // a store file half-written or not json holds nothing to carry
        }
    }
    return null;
}

/**
 * the deck's saved value under `key` copied into `store` once: a store that already holds the key keeps its own
 * @param {string} key @param {{ getItem(k: string): string | null, setItem(k: string, v: string): void }} store
 * @param {Parameters<typeof legacyDeckValue>[1]} io
 * @returns {Promise<boolean>} whether a value was carried
 */
export async function carryDeckValue(key, store, io) {
    if (store.getItem(key) !== null) return false;
    const value = await legacyDeckValue(key, io);
    // a value saved during the read (his drag) is his newer word: it stays
    if (value === null || store.getItem(key) !== null) return false;
    store.setItem(key, value);
    return true;
}
