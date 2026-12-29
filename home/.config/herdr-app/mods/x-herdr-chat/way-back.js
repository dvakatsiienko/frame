// where each thread's tab was when the chat last showed it, so words it never read find the quill that stands for it now

import { keep, kept } from './kept-store.js';

const PLACES = 'back:places';
const KEPT = 200;

/** @typedef {{ tab: string, name: string }} TabPlace */

/** @param {import('./kept-store.js').KeptStore} store */
export function createTabPlaces(store) {
  /** @returns {Map<string, TabPlace>} */
  const all = () => {
    try {
      return new Map(JSON.parse(kept(store, PLACES) ?? '[]'));
    } catch {
      return new Map();
    }
  };

  return {
    /** @param {string} sid @returns {TabPlace | null} */
    of: (sid) => all().get(sid) ?? null,
    /** @param {string} sid @param {TabPlace} place */
    see(sid, place) {
      const places = all();
      const was = places.get(sid);
      if (was?.tab === place.tab && was.name === place.name) return;
      places.delete(sid);
      places.set(sid, place);
      keep(store, PLACES, JSON.stringify([ ...places ].slice(-KEPT)));
    },
  };
}

/**
 * the quill for an ended thread's words: its own, when the thread shown is the same one resumed or its Claude's next
 * conversation, or that of the one Claude in its tab. a tab not looked at, or with no Claude in it, keeps them waiting; a
 * tab that is gone never puts them into another thread's quill by itself
 * @param {object} now
 * @param {string | null} now.shownFile @param {string | null} now.shownAddress
 * @param {boolean} now.isShown the thread shown holds this conversation's quill
 * @param {TabPlace | null} now.place where the ended thread was
 * @param {readonly string[]} now.tabs every tab of the window
 * @param {readonly { address: string, tab: string }[]} now.claudes
 * @returns {import('./handed-back.js').WayBack}
 */
export function wayBackOf({
  shownFile,
  shownAddress,
  isShown,
  place,
  tabs,
  claudes,
}) {
  if (shownFile && isShown) return { file: shownFile };
  // herdr names no tab while it starts
  if (!tabs.length) return 'wait';
  if (!place || !tabs.includes(place.tab)) return 'gone';
  const here = claudes.filter((claude) => claude.tab === place.tab);
  const isHereShown = here.some((claude) => claude.address === shownAddress);
  if (!shownFile || !isHereShown) return 'wait';

  // two Claudes in a split tab: nothing says which of them he meant
  return here.length === 1 ? { file: shownFile } : 'gone';
}
