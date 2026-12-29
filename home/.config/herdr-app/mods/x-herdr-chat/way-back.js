// where each thread's tab was when the chat last showed it, so words it never read find the quill that stands for it now

import { keep, kept } from './kept-store.js';

const PLACES = 'back:places';
const KEPT = 200;

/** `address`: its terminal @typedef {{ tab: string, name: string, address: string }} TabPlace */
/** @typedef {{ address: string, tab: string }} Claude */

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
      if (
        was?.tab === place.tab &&
        was.name === place.name &&
        was.address === place.address
      )
        return;
      places.delete(sid);
      places.set(sid, place);
      keep(store, PLACES, JSON.stringify([ ...places ].slice(-KEPT)));
    },
  };
}

/**
 * the quill for an ended thread's words: its own, when the thread shown is the same one resumed or its Claude's next
 * conversation, or that of a Claude started in its terminal since. a tab not looked at, or with no Claude in it, keeps
 * them waiting; a tab that is gone, or a Claude in another terminal of a split, never gets them by itself: nothing says
 * whether that one ran beside it
 * @param {object} now
 * @param {string | null} now.shownFile @param {string | null} now.shownAddress
 * @param {boolean} now.isShown the thread shown holds this conversation's quill
 * @param {boolean} now.isEnding the thread shown is the ended one, and its Claude may still be on its way out
 * @param {TabPlace | null} now.place where the ended thread was
 * @param {readonly string[]} now.tabs every tab of the window
 * @param {readonly Claude[]} now.claudes
 * @returns {import('./handed-back.js').WayBack}
 */
export function wayBackOf({
  shownFile,
  shownAddress,
  isShown,
  isEnding,
  place,
  tabs,
  claudes,
}) {
  if (shownFile && isShown && !isEnding) return { file: shownFile };
  // herdr names no tab while it starts
  if (!tabs.length) return 'wait';
  if (place ? !tabs.includes(place.tab) : !isEnding) return 'gone';
  if (!place || isEnding) return 'wait';
  const isHereShown = claudes.some(
    (claude) => claude.tab === place.tab && claude.address === shownAddress,
  );
  if (!shownFile || !isHereShown) return 'wait';

  return shownAddress === place.address ? { file: shownFile } : 'gone';
}
