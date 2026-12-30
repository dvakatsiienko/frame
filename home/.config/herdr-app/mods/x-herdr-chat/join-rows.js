// one row of his words in a thread's join file and its life there: written, reworded, taken back, and whether a turn has
// it. the quill's mark (magic.js) and a note (notes.js) are both such a row, by its join id (FRM-768:W9). what the words
// are, and what each answer means to him, stay theirs

import {
  appendJoin,
  hasTurn,
  putJoin,
  retextJoin,
  takeOutJoin,
} from './joins.js';
import { rowsIn } from './jsonl.js';

/** @typedef {import('./joins.js').JoinIo} JoinIo */
/** @typedef {import('./joins.js').JoinKind} JoinKind */
/** @typedef {import('./joins.js').Joins} Joins */

/**
 * work by key, one at a time in the order asked: the first starts in the same step, the next waits for it whatever came
 * of it
 */
export function createKeyedTurns() {
  /** @type {Map<string, Promise<unknown>>} */
  const under = new Map();

  return {
    /** @param {string} key */
    has: (key) => under.has(key),
    /** @template T @param {string} key @param {() => Promise<T>} run @returns {Promise<T>} */
    run(key, run) {
      const had = under.get(key);
      const next = had ? had.then(run) : run();
      const held = next.catch(() => {});
      under.set(key, held);
      held.then(() => {
        if (under.get(key) === held) under.delete(key);
      });

      return next;
    },
  };
}

/** the rows no turn took of a thread that ended, as the stash keeps them @param {string} dir @param {string} sid */
export const backFileOf = (dir, sid) => `${ dir }/back/${ sid }.jsonl`;

/** @param {{ io: JoinIo, dir: string }} doors `dir` the join files' folder */
export function createJoinRows({ io, dir }) {
  // a take-back never runs before the write it undoes
  const turns = createKeyedTurns();
  /** rows whose write did not land: there is nothing to take back @type {Set<string>} */
  const unwritten = new Set();
  /** @param {string} sid */
  const fileOf = (sid) => `${ dir }/${ sid }.jsonl`;

  return {
    /** @param {string} sid @param {string} id @param {string} text @param {JoinKind} [kind] @returns {Promise<boolean>} whether it is in the file */
    add: (sid, id, text, kind) =>
      turns.run(id, async () => {
        const isIn = await appendJoin(io, fileOf(sid), id, text, kind);
        if (!isIn) unwritten.add(id);

        return isIn;
      }),
    /** its row out of the file whatever a turn did with it: an Esc would hand it in again @param {string} sid @param {string} id @returns {Promise<boolean>} false: another writer kept the file */
    drop: (sid, id) =>
      turns.run(
        id,
        async () =>
          unwritten.delete(id) ||
          (await takeOutJoin(io, fileOf(sid), id)) !== 'held',
      ),
    /**
     * whether its thread ended and the stash handed the row back: its words come back by handed-back.js alone then, so an
     * owner that finds the row gone asks here before it calls them his again. a file that did not read says yes: ask later
     * @param {string} sid @param {string} id @returns {Promise<boolean>}
     */
    isHandedBack: (sid, id) =>
      io.read(backFileOf(dir, sid)).then(
        (text) => rowsIn(text).some((row) => row.id === id),
        () => true,
      ),
    /** its row in the file once, asked for again after a reload or not @param {string} sid @param {string} id @param {string} text @returns {Promise<boolean>} */
    put: (sid, id, text) =>
      turns.run(id, () => putJoin(io, fileOf(sid), id, text)),
    /**
     * its words replaced, asked for once its turn comes: an edit behind another one never writes what he has changed since
     * @param {string} sid @param {string} id
     * @param {() => { text: string, kind?: JoinKind } | null} wordsNow null: nothing to write
     * @returns {Promise<boolean>} whether the row was written
     */
    reword: (sid, id, wordsNow) =>
      turns.run(id, async () => {
        const words = wordsNow();

        return (
          words !== null &&
          (await retextJoin(io, fileOf(sid), id, words.text, words.kind))
        );
      }),
    /**
     * its row out of the file, unless a turn has it, before the write or while it was made
     * @param {string} sid @param {string} id @param {() => Joins | null | undefined} joinsNow
     * @returns {Promise<'out' | 'taken' | 'held'>} `held`: another writer kept the file
     */
    takeBack: (sid, id, joinsNow) =>
      turns.run(id, async () => {
        if (unwritten.delete(id)) return 'out';
        if (hasTurn(joinsNow(), id)) return 'taken';
        const answer = await takeOutJoin(io, fileOf(sid), id);
        if (answer === 'held') return 'held';

        return answer === 'written' && !hasTurn(joinsNow(), id)
          ? 'out'
          : 'taken';
      }),
  };
}
