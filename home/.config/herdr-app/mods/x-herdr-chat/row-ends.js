// the join rows whose words he has back, or dropped, by id: three owners give words back by themselves (waiting-words.js,
// magic.js, notes.js) and the stash hands the same row back when its thread ends, so each asks here and none gives twice

import { keep, kept } from './kept-store.js';

const KEY = 'back:ended';
const KEPT = 200;

/** @param {import('./kept-store.js').KeptStore} store */
export function createRowEnds(store) {
  // read each time: another chat over the same store may have ended one since
  /** @returns {string[]} */
  const all = () => {
    try {
      const ids = JSON.parse(kept(store, KEY) ?? '[]');

      return Array.isArray(ids) ? ids : [];
    } catch {
      return [];
    }
  };

  return {
    /** @param {readonly string[]} ids */
    add(ids) {
      if (ids.length)
        keep(store, KEY, JSON.stringify([ ...all(), ...ids ].slice(-KEPT)));
    },
    /** @param {string} id */
    has: (id) => all().includes(id),
  };
}
