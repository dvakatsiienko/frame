// where each thread's tab was when the chat last showed it, so words it never read find the quill that stands for it now

import { keep, kept } from './kept-store.js';

const PLACES = 'back:places';
const KEPT = 200;

/** `address`: its terminal; `beside`: the terminals of the other Claudes in that tab while it ran @typedef {{ tab: string, name: string, address?: string, beside?: readonly string[] }} TabPlace */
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
  /** @param {Map<string, TabPlace>} places */
  const write = (places) =>
    keep(store, PLACES, JSON.stringify([ ...places ].slice(-KEPT)));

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
      write(places);
    },
    /** who runs beside each thread that still runs where it was seen @param {readonly Claude[]} claudes */
    seeBeside(claudes) {
      const places = all();
      let isNew = false;

      for (const [ sid, place ] of places) {
        const here = claudes.filter((claude) => claude.tab === place.tab);
        if (!here.some((claude) => claude.address === place.address)) continue;
        const beside = here
          .map((claude) => claude.address)
          .filter((address) => address !== place.address);
        if (beside.join() === (place.beside ?? []).join()) continue;
        places.set(sid, { ...place, beside });
        isNew = true;
      }
      if (isNew) write(places);
    },
  };
}

/**
 * the quill for an ended thread's words: its own, when the thread shown is the same one resumed or its Claude's next
 * conversation, or that of the one Claude started in its tab since. a tab not looked at, or with no Claude in it, keeps
 * them waiting; a tab that is gone, or a Claude that ran beside it, never gets them by itself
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
  const here = claudes.filter((claude) => claude.tab === place.tab);
  const isHereShown = here.some((claude) => claude.address === shownAddress);
  if (!shownFile || !isHereShown) return 'wait';

  // two Claudes in a split tab: nothing says which of them he meant
  return here.length === 1 && !place.beside?.includes(here[ 0 ]?.address ?? '')
    ? { file: shownFile }
    : 'gone';
}
