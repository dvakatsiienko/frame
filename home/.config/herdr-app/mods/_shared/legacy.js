// the deck's old name, the only code that spells it (FRM-709): herdr keeps each mod's saved store apart, so a block
// that leaves the deck carries its saved part over once, from the deck's store files in herdr's data dir

/** the mod the blocks left */
export const LEGACY_DECK = 'x-herdr-deck';
/** where the deck saved a picture pasted into a steer box, under the app dir: a carried draft still names its files there */
export const LEGACY_PASTED_DIR = `data/${LEGACY_DECK}/pasted`;

/**
 * a value the deck saved under `key`, read from its store files (one per copy's props), or null when none holds it
 * @param {string} key
 * @param {{ appHome: () => string, readdir: (dir: string) => Promise<string[]>, readTextFile: (path: string) => Promise<string | null> }} io
 */
export async function legacyDeckValue(key, io) {
    for (const saved of await deckStores(io))
        if (typeof saved[key] === 'string') return saved[key];
    return null;
}

/** the store of the deck's own block, the copy with no props: orbit's; each other copy's file is named by its props' hash */
export const LEGACY_DECK_OWN_STORE = 'store.json';

/**
 * each of the deck's store files, parsed, or only the one named; a store file half-written or not json holds nothing
 * to carry
 * @param {Parameters<typeof legacyDeckValue>[1]} io @param {string} [only]
 * @returns {Promise<Record<string, unknown>[]>}
 */
async function deckStores(io, only) {
    const dir = `${io.appHome()}/data/${LEGACY_DECK}`;
    const names = await io.readdir(dir).catch(() => []);
    const stores = [];
    for (const name of names.filter(
        (n) => /^store(-[0-9a-f]+)?\.json$/.test(n) && (!only || n === only),
    )) {
        const text = await io.readTextFile(`${dir}/${name}`).catch(() => null);
        try {
            const saved = JSON.parse(text ?? '{}');
            if (saved && typeof saved === 'object') stores.push(saved);
        } catch {}
    }
    return stores;
}

/**
 * every value the deck saved under a key `isCarried` names, each key carried once ever: the keys met are listed under
 * `doneKey` in `store`, so a draft sent and cleared here never comes back from the deck's store, which keeps it for
 * good; a key the store already holds keeps its own (his typing is his newer word), and a file the read missed is met at
 * the next load; `only` names the one store file read, so a stale copy's keys never win over the block's own
 * @param {(key: string) => boolean} isCarried @param {Parameters<typeof carryDeckValue>[1]} store
 * @param {Parameters<typeof legacyDeckValue>[1]} io @param {string} doneKey @param {string} [only]
 * @returns {Promise<string[]>} the keys carried
 */
export async function carryDeckValues(isCarried, store, io, doneKey, only) {
    /** @type {Set<string>} */
    const done = new Set(listIn(store.getItem(doneKey)));
    const was = done.size;
    const carried = [];
    for (const saved of await deckStores(io, only))
        for (const [key, value] of Object.entries(saved)) {
            if (!isCarried(key) || typeof value !== 'string' || done.has(key))
                continue;
            done.add(key);
            if (store.getItem(key) !== null) continue;
            store.setItem(key, value);
            carried.push(key);
        }
    if (done.size > was) store.setItem(doneKey, JSON.stringify([...done]));
    return carried;
}

/** the keys a list in the store names; anything else names none @param {string | null} text @returns {string[]} */
function listIn(text) {
    try {
        const list = JSON.parse(text ?? '[]');
        return Array.isArray(list)
            ? list.filter((k) => typeof k === 'string')
            : [];
    } catch {
        return [];
    }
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
