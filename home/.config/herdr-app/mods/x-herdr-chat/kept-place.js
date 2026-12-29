// where he was in a text box of the chat, kept past a reload of the mod (FRM-784): herdr swaps the whole mod at a land and
// calls nothing on the old one first, so a place is written as it changes, never at the end

/** @typedef {{ start: number, end: number }} Range */
/** @typedef {{ getItem: (key: string) => string | null, removeItem: (key: string) => void, setItem: (key: string, text: string) => void }} PlaceStore */

/** a box tells no change of its cursor, so it is read this often; a typed letter is written at once */
export const PLACE_READ_MS = 100;

/**
 * one place in the mod's own store, written only when it differs from what is there
 * @template T
 * @param {string} key @param {PlaceStore} store
 */
export function createKeptPlace(key, store) {
  let last = '';
  /** what stood there before this load @type {T | null} */
  let was = null;
  try {
    last = store.getItem(key) ?? '';
    was = last ? JSON.parse(last) : null;
  } catch {
    // a place that cannot be read is a box opened at its end, as before
  }

  return {
    /** @param {T | null} place */
    keep(place) {
      const now = place === null ? '' : JSON.stringify(place);
      if (now === last) return;
      last = now;
      try {
        if (now) store.setItem(key, now);
        else store.removeItem(key);
      } catch {
        // a store that refuses loses the place across a reload, never now
      }
    },
    was,
  };
}
