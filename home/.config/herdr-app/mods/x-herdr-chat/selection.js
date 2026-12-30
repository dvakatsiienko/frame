// the words he selected in each message drawn, as its text views report them; read only at a right press and at F6, so a
// report asks no redraw, which could drop a selection in progress. a text view that leaves the screen loses its selection
// and never says so: `keep` drops its words here. a left press anywhere clears herdr's selection, so an act takes the one
// that stood at its press, never what stands when the chat reads it

import { LIST_MARKER } from './markdown-rules.js';
import { headOf } from './note-text.js';
import { itemRow, otherHalf } from './row-id.js';

/**
 * one text view's share of the words he selected
 * @typedef {object} Reported
 * @property {{ x: number, y: number } | null} position where the selection ended, window px; a select-all gives none
 * @property {{ start: number, end: number } | null} range the characters of `source`, null with none
 * @property {string} source the markdown that text view drew
 * @property {string} words the words, as drawn
 */
/** @typedef {Reported & { block: number }} Part `block` its place in the message */
/** @typedef {{ passage: import('./note-states.js').Passage, at: { x: number, y: number } | null }} SelectedAt what a note is written on, and where it ended, in the list's px */
/** @typedef {{ key: string, stamp: string, parts: Part[], at: { x: number, y: number } | null }} Selected `at` where it ended */

// a stand older than this is no act's: an F6 read later than 2 s is dropped (shown.js)
const STANDS_KEPT_MS = 5000;

/** @param {Map<number, Reported>} parts @returns {Part[]} */
const inOrder = (parts) =>
  [ ...parts ]
    .sort(([ a ], [ b ]) => a - b)
    .map(([ block, part ]) => ({ ...part, block }));

// a list item's markdown: two items in a row are two text views of one list (blocks.js), copied a line apart
const ITEM = new RegExp(`^\\s*${ LIST_MARKER }\\s`);

/** the words as Copy gives them @param {readonly Reported[]} parts */
export const wordsOf = (parts) =>
  parts
    .map((p, i) => {
      const before = parts[ i - 1 ];
      if (!before) return p.words;
      const isList = ITEM.test(before.source) && ITEM.test(p.source);

      return `${ isList ? '\n' : '\n\n' }${ p.words }`;
    })
    .join('');

/**
 * the passage a note is written on (FRM-585): words of a reply, or of his own message once it is the thread's
 * @param {import('./row-model.js').Row | undefined} row @param {readonly Part[] | null} parts
 * @returns {import('./note-states.js').Passage | null}
 */
export function passageOf(row, parts) {
  if (!row || row.isWaiting || !parts?.length) return null;
  const { at, id, kind, text } = row;
  if (kind !== 'mine' && kind !== 'reply') return null;

  return {
    parts: parts.map(({ block, range, source, words }) => ({
      block,
      range,
      source,
      words,
    })),
    row: { at, head: headOf(text), id, kind },
  };
}

export function createSelections() {
  /** by list item: the drawing it was reported from, its words by text view, and when herdr last told them @type {Map<string, { stamp: string, parts: Map<number, Reported>, at?: number }>} */
  const items = new Map();
  /** what stood selected, from when to when, the last one open @type {{ from: number, to: number, selected: Selected | null }[]} */
  let stands = [];

  /** @param {Selected | null} selected @param {number} now */
  const stand = (selected, now) => {
    const last = stands.at(-1);
    if (last) last.to = now;
    stands = [
      ...stands.filter((s) => s.to > now - STANDS_KEPT_MS),
      { from: now, selected, to: Number.POSITIVE_INFINITY },
    ];
  };

  /** @param {string} key @param {(key: string, stamp: string, parts: Part[]) => Part[]} nowOf @param {number} blocks */
  const partsIn = (key, nowOf, blocks) => {
    const item = items.get(key);
    if (!item) return null;
    const parts = nowOf(key, item.stamp, inOrder(item.parts)).filter(
      (p) => p.block < blocks,
    );

    return parts.length ? parts : null;
  };

  /**
   * the words selected in a list item by text view, else in the other half of its message
   * @param {string} key @param {(key: string, stamp: string, parts: Part[]) => Part[]} nowOf its words the item
   *   still draws
   * @param {number} blocks how many text views its message draws: a fold leaves the rest out, and they never say so
   */
  function partsFor(key, nowOf, blocks) {
    return (
      partsIn(key, nowOf, blocks) ?? partsIn(otherHalf(key), nowOf, blocks)
    );
  }

  return {
    /**
     * what stood selected at a time, in the item that reported last: of two messages herdr says nothing of the first
     * once its row has gone
     * @param {number} at the press's time
     */
    current: (at) =>
      [ ...stands ].reverse().find((s) => s.from <= at && at < s.to)?.selected ??
      null,
    /**
     * which text views of a message hold words he selected: while they do, their markdown stays as drawn, or herdr
     * reads it as a new text and lets the words go (FRM-585:W77) @param {string} id the message's row
     * @returns {number[]}
     */
    heldIn: (id) =>
      [ ...items.entries() ]
        .filter(([ key ]) => itemRow(key) === id)
        .flatMap(([ , item ]) => [ ...item.parts.keys() ])
        .sort((a, b) => a - b),
    /** @param {ReadonlySet<string>} keys the list items on screen @param {number} now */
    keep(keys, now) {
      for (const key of items.keys()) if (!keys.has(key)) items.delete(key);
      const last = stands.at(-1)?.selected;
      if (last && !keys.has(last.key)) stand(null, now);
    },
    partsFor,
    /**
     * @param {string} key its list item @param {string} stamp the drawing the text view stands in
     * @param {number} block its place in the message @param {Reported | null} part null: its selection is gone
     * @param {number} now
     * @param {(parts: Part[]) => Part[]} stillIn of the words an older drawing told, those this one draws still: herdr
     *   keeps them lit and tells them no second time
     */
    report(key, stamp, block, part, now, stillIn) {
      let item = items.get(key);
      if (item?.stamp !== stamp) {
        const kept = stillIn(inOrder(item?.parts ?? new Map()));
        item = {
          ...item,
          parts: new Map(kept.map((p) => [ p.block, p ])),
          stamp,
        };
        items.set(key, item);
      }
      if (part) {
        item.parts.set(block, part);
        item.at = now;
      } else item.parts.delete(block);
      const last = stands.at(-1)?.selected;
      if (!part && last?.key !== key) return;
      const parts = inOrder(item.parts);
      stand(
        parts.length
          ? {
              at: part ? part.position : (last?.at ?? null),
              key,
              parts,
              stamp,
            }
          : null,
        now,
      );
    },
    /** when herdr last told a list item's words, 0 when never (TRIPLE_COPY_UNTIL) @param {string} key */
    reportedAt: (key) => items.get(key)?.at ?? 0,
  };
}
