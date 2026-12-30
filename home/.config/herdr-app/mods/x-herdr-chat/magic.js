// the magic send's marks (FRM-564): a click on send marks the quill's words to join the thread's turn, the running one
// or its next. the words stay in the quill, as one row in the thread's join file (joins.js), until a turn takes them;
// a second click takes the mark off; what he types on rides the same row. one mark per thread, held by the quill
// (quill.js) with its words. it holds no herdr call: the view hands it the join file's doors and does what each
// answer says.

import { withPaths } from './attach.js';
import { createJoinRows } from './join-rows.js';
import { hasTurn, JOINED_FIRST, joinStatus, pushReason } from './joins.js';

/** @typedef {import('./joins.js').JoinIo} JoinIo */
/** @typedef {import('./joins.js').Joins} Joins what the thread's state lists of its joins */
/** @typedef {import('./quill.js').Mark} Mark */
/** @typedef {{ act: 'marked' | 'unmarked' | 'push' | 'none', note: string | null }} Clicked */
/** @typedef {{ id: string, note: string | null, files?: string[], taken?: Mark }} Settled a mark that settled: shown in the chat with the files its row carried, or not taken; `taken`: the turn took its row and is not known to have the words yet */

/**
 * the turn took these words of the mark: all of them, or the words before a retext of what he typed on that lost the
 * race to the turn (dima's wisp, 15:50)
 * @param {string} said @param {string} text
 */
const tookOf = (said, text) =>
  text !== '' &&
  (said === text ||
    (said.startsWith(text) && /^\s/.test(said.slice(text.length))));

/** words typed under a mark reach its join row once his keys rest this long */
export const RETEXT_MS = 400;

/** an emptied quill unmarks at once, so 🍕 goes the moment the words do (dima, 15:34); words wait for his keys to rest @param {string} text */
export const retextWait = (text) => (text.trim() ? RETEXT_MS : 0);

/**
 * @param {object} doors
 * @param {JoinIo} doors.io
 * @param {string} doors.dir the join files' folder
 * @param {ReturnType<typeof import('./quill.js').createQuills>} doors.quills the quills, which hold each thread's mark
 * @param {() => string} doors.newId
 */
export function createMagic({ io, dir, quills, newId }) {
  const rows = createJoinRows({ dir, io });

  /** @param {Mark} mark */
  const set = (mark) => quills.apply(mark.thread, { mark, type: 'marked' });

  /** by id: a late answer never drops the mark that replaced it @param {Mark} mark */
  const drop = (mark) =>
    quills.apply(mark.thread, { id: mark.id, type: 'unmarked' });

  /** @param {Mark} mark @param {Joins | null | undefined} joins @returns {Promise<Clicked>} */
  async function unmark(mark, joins) {
    if (hasTurn(joins, mark.id)) return { act: 'none', note: JOINED_FIRST };
    drop(mark);
    if ((await rows.takeBack(mark.sid, mark.id, () => joins)) === 'out')
      return { act: 'unmarked', note: null };
    if (!quills.markOf(mark.thread)) set(mark);

    return { act: 'none', note: 'still joining, try again' };
  }

  /**
   * a turn took the mark: it shows as taken, the quill keeps only what he typed after the words that went
   * @param {Mark} mark @param {boolean} isSure the turn has them, by the chat or its state; else it only took their row
   * @param {string} [said] the words the turn took, when the chat showed them @returns {Settled}
   */
  function taken(mark, isSure, said) {
    quills.apply(mark.thread, { id: mark.id, said, type: 'shown' });

    return {
      files: mark.files ?? [],
      id:    mark.id,
      note:  null,
      ...(!isSure && { taken: mark }),
    };
  }

  return {
    /**
     * his marked words just arrived in the chat as his message: the mark settles in that same draw, so the words
     * leave the quill the moment they show above it, never on the stash's later state write (dima, 12:20)
     * @param {string} thread
     * @param {{ at: string | null, text: string }[]} arrived his messages the transcript just added, with their times:
     *   only one written after the mark counts, so an older message with the same words (a re-read after a thread
     *   switch brings them all back) never settles it
     * @returns {Settled | null}
     */
    arrived(thread, arrived) {
      const mark = quills.markOf(thread);
      if (mark?.state !== 'pending') return null;
      const his = arrived.find(
        (row) =>
          tookOf(mark.said, row.text.trim()) &&
          row.at !== null &&
          Date.parse(row.at) >= mark.at,
      );

      return his ? taken(mark, true, his.text.trim()) : null;
    },
    /**
     * a click on send. the mark is set, or taken off, before the first wait: draw at once, then await the answer
     * @param {string} thread the thread's transcript file
     * @param {string | null} sid its session
     * @param {string} text the quill's words
     * @param {Joins | null | undefined} joins what the thread's state lists
     * @param {string[]} [files] the files waiting, their paths after the words in the row (FRM-638 slice 5)
     * @returns {Promise<Clicked>} `push`: nothing was marked, the words go as a plain send, `note` says why
     */
    async click(thread, sid, text, joins, files = []) {
      const had = quills.markOf(thread);
      if (had?.state === 'pending') return unmark(had, joins);
      const why = pushReason(sid ? joins : null);
      if (why || !sid) return { act: 'push', note: why };
      /** @type {Mark} */
      const mark = {
        at:    io.now(),
        files,
        id:    newId(),
        said:  text,
        sid,
        state: 'pending',
        thread,
      };
      set(mark);
      if (await rows.add(sid, mark.id, withPaths(text, files)))
        return { act: 'marked', note: null };
      drop(mark);

      return { act: 'none', note: 'not joined, still in the box' };
    },
    /** the «joined» mark has been shown long enough @param {string} thread @param {string} id */
    forget(thread, id) {
      quills.apply(thread, { id, type: 'unmarked' });
    },
    /**
     * the mark whose row its ended thread handed back; its words never left that thread's quill
     * @param {string} id @returns {Mark | null}
     */
    markById: quills.markById,
    markOf:   quills.markOf,
    /** a mark whose thread ended: `isMoved`, its words leave that quill, given to another or dropped @param {Mark} mark @param {boolean} isMoved */
    handedBack(mark, isMoved) {
      drop(mark);
      if (isMoved) quills.apply(mark.thread, { said: mark.said, type: 'sent' });
    },
    /**
     * before a push: words still marked to join leave the join file first, so they never go twice
     * @param {string} thread
     * @param {Joins | null | undefined} joins what the thread's state lists
     * @returns {Promise<string | null>} null: push; else why not
     */
    async release(thread, joins) {
      const mark = quills.markOf(thread);
      if (mark?.state !== 'pending') return null;
      // a row a turn took stays in the join file while the thread lives: only the state says it was taken
      if ((await rows.takeBack(mark.sid, mark.id, () => joins)) !== 'out')
        return JOINED_FIRST;
      drop(mark);

      return null;
    },
    /**
     * a mark no turn took in a minute comes off, its row out of the file first, so a stash that comes back never hands it
     * in late. a row its ended thread handed back is left to handed-back.js
     * @param {string} thread @param {() => Joins | null | undefined} joinsNow undefined: another thread is shown by now
     * @returns {Promise<Settled | null>} null: nothing changed
     */
    async giveUp(thread, joinsNow) {
      const mark = quills.markOf(thread);
      const isUntaken = () => {
        const now = quills.markOf(thread);
        const joins = joinsNow();

        return (
          joins !== undefined &&
          now?.id === mark?.id &&
          now?.state === 'pending' &&
          joinStatus(joins, now.id, now.at, io.now()) === 'not taken'
        );
      };
      if (!mark || !isUntaken()) return null;
      const answer = await rows.takeBack(mark.sid, mark.id, joinsNow);
      if (
        answer === 'held' ||
        (answer !== 'out' && (await rows.isHandedBack(mark.sid, mark.id))) ||
        !isUntaken()
      )
        return null;
      drop(mark);

      return { id: mark.id, note: 'not taken, still in the box' };
    },
    /**
     * the thread's mark once a turn took it, by its state
     * @param {string} thread
     * @param {Joins | null | undefined} joins
     * @returns {Settled | null} null: nothing changed
     */
    settle(thread, joins) {
      const mark = quills.markOf(thread);
      if (mark?.state !== 'pending') return null;
      const state = joinStatus(joins, mark.id, mark.at, io.now());

      return state === 'joined' || state === 'taken'
        ? taken(mark, state === 'joined')
        : null;
    },
    /**
     * he typed on, or a file came or went, under a mark: the same row carries the quill's words and files now; an
     * emptied quill takes the mark off
     * @param {string} thread
     * @param {string} text the quill's words
     * @param {Joins | null | undefined} joins
     * @param {string[]} [files] the files waiting
     * @returns {Promise<boolean>} whether the mark changed
     */
    async typed(thread, text, joins, files = []) {
      // bound to the mark it was typed under: a queued edit never lands on a mark set after it
      const mark = quills.markOf(thread);
      if (mark?.state !== 'pending' || hasTurn(joins, mark.id)) return false;
      // at once, whatever is still being written: the emptied quill drops its mark in this same draw
      if (!text && !files.length)
        return (await unmark(mark, joins)).act === 'unmarked';
      const { id } = mark;
      const body = withPaths(text, files);
      const isWritten = await rows.reword(mark.sid, id, () => {
        const now = quills.markOf(thread);

        return now?.id === id &&
          now.state === 'pending' &&
          withPaths(now.said, now.files ?? []) !== body
          ? { text: body }
          : null;
      });
      if (!isWritten) return false;
      const now = quills.apply(thread, {
        files,
        id,
        said: text,
        type: 'retexted',
      }).mark;

      return withPaths(now?.said ?? '', now?.files ?? []) === body;
    },
  };
}
