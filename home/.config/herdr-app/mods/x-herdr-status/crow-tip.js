// which of crow's tips stands in the bar: today's newest, new until he opened it or had herdr in front for ten minutes,
// then settled. crew-adviser's scripts/tips.ts writes the file, by herdr/contracts/crow-tips.schema.json

import { keep, kept } from './kept-store.js';

/** @typedef {{ at: string, id: string, line: string, thread: string, tip: string }} Tip */

const SETTLED_KEY = 'crow-tip.settled';
const MINUTES_TO_SETTLE = 10;

/** @param {any} tip @returns {tip is Tip} */
const isTip = (tip) =>
  [ 'at', 'id', 'line', 'thread', 'tip' ].every(
    (key) => typeof tip?.[ key ] === 'string',
  );

/** the file's tips, null when it is not in the contract's shape @param {string} text @returns {Tip[] | null} */
function tipsIn(text) {
  try {
    const tips = JSON.parse(text)?.tips;

    return Array.isArray(tips) && tips.every(isTip) ? tips : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} deps
 * @param {() => number} deps.now
 * @param {() => boolean} deps.isActive herdr's window is in front
 * @param {(words: string) => void} deps.log
 * @param {import('./kept-store.js').KeptStore} deps.store
 */
export function createCrowTip({ isActive, log, now, store }) {
  /** @type {Tip[]} */
  let tips = [];
  /** the broken text already told in the log @type {string | null} */
  let told = null;
  let settledId = kept(store, SETTLED_KEY);
  let minutes = { id: '', inFront: 0 };

  /** `at` is written in UTC, the day is his own */
  const today = () => {
    const day = new Date(now()).toDateString();

    return tips.filter((tip) => new Date(tip.at).toDateString() === day);
  };

  /** @param {string} id */
  function settle(id) {
    settledId = id;
    keep(store, SETTLED_KEY, id);
  }

  return {
    /** he opened the card */
    opened() {
      const [ tip ] = today();
      if (tip) settle(tip.id);
    },
    /** the file as it is now, null with none @param {string | null} text */
    read(text) {
      const read = text === null ? [] : tipsIn(text);
      if (!read && told !== text)
        log('crow’s tips file is broken, no tip is drawn');
      told = read ? null : text;
      tips = read ?? [];
    },
    /** what the bar draws, null with no tip of today; the newest tip comes first */
    standing() {
      const tips = today();
      const [ tip ] = tips;

      return tip ? { isNew: tip.id !== settledId, tip, tips } : null;
    },
    /** a minute went by */
    tick() {
      const [ tip ] = today();
      if (!tip || tip.id === settledId) return;
      if (minutes.id !== tip.id) minutes = { id: tip.id, inFront: 0 };
      if (isActive()) minutes.inFront += 1;
      if (minutes.inFront >= MINUTES_TO_SETTLE) settle(tip.id);
    },
  };
}
