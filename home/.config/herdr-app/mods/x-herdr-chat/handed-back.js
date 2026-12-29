// the words no turn of a thread took before it ended: the stash moves their rows to `herdr-joins/back/<sid>.jsonl`
// (x-mod-stash, handBackJoins), and here they are his again, in the quill that stands for that thread, or in one line he
// presses when its tab is gone (FRM-810). a row leaves the file only after its words are kept elsewhere, so a reload or a
// death at any step shows them twice at worst, never not at all. it holds no herdr call: the view hands it the doors

import { backFileOf, createKeyedTurns } from './join-rows.js';
import { rowsIn, withoutRow } from './jsonl.js';
import { keep, kept } from './kept-store.js';
import { createRowEnds } from './row-ends.js';
import { editLocked } from './shelf-lock.js';

const BEFORE = 'back:before';
// a thread's last lines may reach its transcript after its rows are handed back
const LAST_LINES_MS = 15_000;

/**
 * what the chat's own store still holds of a row
 * @typedef {object} HeldRow
 * @property {string} said his words, a note's with the words it stood on
 * @property {string[]} files
 * @property {string} [standsIn] the thread whose quill holds the words already: marked ones never left it
 * @property {() => Promise<boolean | null>} wasRead whether the transcript shows a turn got them, its record settled then; null when it could not be searched
 * @property {(to: string | null) => void} forget the record ends: his again in that thread's quill, or dropped
 */
/** @typedef {{ id: string, text: string }} BackRow */
/** where the words go: a thread's quill, a line he presses, or nowhere yet @typedef {{ file: string } | 'gone' | 'wait'} WayBack */
/** @typedef {{ sid: string, rows: BackRow[] }} Unread */

/** @param {any} row */
const isWords = (row) =>
  typeof row?.id === 'string' && typeof row.text === 'string';

/** a row's own words, when no record of it is left; a note's line names him, and here it is his own again @param {BackRow} row */
const wordsOf = ({ text }) => text.replace(/^dima (?=on ")/, '');

/**
 * @param {object} doors
 * @param {import('./shelf-lock.js').LockIo} doors.io
 * @param {string} doors.dir the join files' folder
 * @param {() => Promise<string[] | null>} doors.list the sessions with a file in back/, none for a folder not made yet; null when it could not be read
 * @param {import('./kept-store.js').KeptStore} doors.store
 * @param {(file: string) => string} doors.fileNow the transcript that holds a conversation's quill now
 * @param {(sid: string, id: string) => HeldRow | null} doors.heldRow
 * @param {(sid: string, last: string) => WayBack} doors.wayBack `last`: the id of the newest row handed back
 * @param {(file: string, said: string[], files: string[]) => boolean} doors.give into a quill, below what stands there, on disk; false: it could not keep them, so it took none
 * @param {() => boolean} doors.isLive false once a reload replaced this build: its quills are not the ones he sees
 */
export function createHandedBack({
  io,
  dir,
  list,
  store,
  fileNow,
  heldRow,
  wayBack,
  give,
  isLive,
}) {
  const ends = createRowEnds(store);
  const turns = createKeyedTurns();
  /** looked for in their transcript and not found once it was whole: an ended thread writes no more @type {Set<string>} */
  const unread = new Set();
  /** when each row was first looked for @type {Map<string, number>} */
  const lookedAt = new Map();
  /** the threads whose tab is gone, one line each @type {Unread[]} */
  let lines = [];
  /** some words wait: for their tab, a search or a lock */
  let isWaiting = false;

  const pathOf = (/** @type {string} */ sid) => backFileOf(dir, sid);

  /**
   * the rows that stood there as this reader first started: never shown, never touched. `unread`: the sessions whose file
   * stood there and has not read yet
   * @returns {{ ids: string[], unread: string[] } | null}
   */
  function before() {
    try {
      const was = JSON.parse(kept(store, BEFORE) ?? 'null');

      return Array.isArray(was?.ids) && Array.isArray(was.unread) ? was : null;
    } catch {
      return null;
    }
  }

  /** @param {string[]} sids @param {(string | null | undefined)[]} texts @returns {string[]} the ids of the rows from before */
  function idsBefore(sids, texts) {
    const was = before();
    if (was && !was.unread.length) return was.ids;
    const isOwed = (/** @type {string} */ sid) =>
      !was || was.unread.includes(sid);
    const now = {
      ids: [
        ...(was?.ids ?? []),
        ...sids.flatMap((sid, i) =>
          isOwed(sid) ? rowsIn(texts[ i ]).map((row) => row.id) : [],
        ),
      ],
      unread: sids.filter((sid, i) => isOwed(sid) && texts[ i ] === undefined),
    };
    keep(store, BEFORE, JSON.stringify(now));

    return now.ids;
  }

  /** @param {string} sid @param {BackRow} row @returns {Promise<boolean | null>} */
  async function wasRead(sid, row) {
    if (unread.has(row.id)) return false;
    // no record, no time to search from: the same words may stand there from before
    const held = heldRow(sid, row.id);
    const isRead = held ? await held.wasRead() : false;
    // settled by another owner meanwhile: the next look finds how
    if (ends.has(row.id)) return true;
    const since = lookedAt.get(row.id) ?? io.now();
    lookedAt.set(row.id, since);
    if (isRead === false && io.now() - since >= LAST_LINES_MS)
      unread.add(row.id);

    return isRead;
  }

  /**
   * rows out of the file, their words first into a quill, or dropped with a null
   * @param {string} sid @param {readonly BackRow[]} rows
   * @param {() => string | null | undefined} toNow asked under the lock, for he may be elsewhere once it is had; undefined: nowhere yet
   * @returns {Promise<boolean>} whether they are out
   */
  async function takeOut(sid, rows, toNow) {
    const path = pathOf(sid);
    const answer = await editLocked(
      io,
      path,
      (was) => {
        if (!isLive()) return null;
        const here = rowsIn(was).filter((row) =>
          rows.some((r) => r.id === row?.id),
        );
        const to = toNow();
        if (!here.length || to === undefined) return null;
        // asked under the lock: another owner of the same words may have given them back meanwhile
        const own = here
          .filter((row) => !ends.has(row.id))
          .map((row) => ({ held: heldRow(sid, row.id), row }));
        if (to !== null) {
          const moved = own.filter(({ held }) => held?.standsIn !== to);
          const isKept =
            !moved.length ||
            give(
              to,
              moved
                .map(({ held, row }) => held?.said ?? wordsOf(row))
                .filter(Boolean),
              moved.flatMap(({ held }) => held?.files ?? []),
            );
          if (!isKept) return null;
        }
        ends.add(own.map(({ row }) => row.id));

        for (const { held } of own) held?.forget(to);

        return here.reduce((text, row) => withoutRow(text, row.id), was);
      },
      // the stash writes this file under the lock of the thread's own join file
      `${ dir }/${ sid }.jsonl.lock`,
    );

    return answer === 'written';
  }

  /** @returns {Promise<string[]>} the quills that took words */
  async function lookOnce() {
    const sids = await list();
    if (!sids) {
      isWaiting = true;

      return [];
    }
    const texts = await Promise.all(
      sids.map((sid) => io.read(pathOf(sid)).catch(() => undefined)),
    );
    const old = idsBefore(sids, texts);
    /** @type {Unread[]} */
    const gone = [];
    /** @type {string[]} */
    const taken = [];
    // one that did not read once is read again, for nothing else may change it
    let isLeft = texts.includes(undefined);

    for (const [ i, sid ] of sids.entries()) {
      const rows = rowsIn(texts[ i ]).filter(
        (row) => isWords(row) && !old.includes(row.id),
      );
      /** @type {BackRow[]} */
      const over = [];
      /** @type {BackRow[]} */
      const his = [];
      let isUnsure = false;

      for (const row of rows) {
        const isRead = ends.has(row.id) || (await wasRead(sid, row));
        if (isRead === null) isUnsure = true;
        else (isRead ? over : his).push(row);
      }
      if (over.length) {
        ends.add(over.map((row) => row.id));
        isLeft = !(await takeOut(sid, over, () => null)) || isLeft;
      }
      // all of a thread's words go together, or they would stand out of his order
      if (isUnsure) isLeft = true;
      if (isUnsure || !his.length) continue;
      const wayNow = () => wayBack(sid, his.at(-1)?.id ?? '');
      const way = wayNow();
      /** @type {string | undefined} */
      let file;
      const fileOfWay = () => {
        const way = wayNow();
        file = typeof way === 'object' ? way.file : undefined;

        return file;
      };
      if (way === 'gone') gone.push({ rows: his, sid });
      else if (way !== 'wait' && (await takeOut(sid, his, fileOfWay)) && file)
        taken.push(file);
      else isLeft = true;
    }
    lines = gone;
    isWaiting = isLeft;

    return taken;
  }

  return {
    /** whether to look again though the folder is still */
    isPending: () => isWaiting || lines.length > 0,
    /** one line at a time: a thread whose tab is gone, with its words */
    line() {
      const line = lines[ 0 ];

      return line
        ? {
            said: line.rows.map(
              (row) => heldRow(line.sid, row.id)?.said || wordsOf(row),
            ),
            sid: line.sid,
          }
        : null;
    },
    look:  () => turns.run('back', lookOnce),
    /**
     * his press on a line: its words into the quill he has open, wherever a /clear moved it since, or dropped with a null
     * @param {string} sid @param {string | null} to @returns {Promise<boolean>} false: they stay, ask again
     */
    press: (sid, to) =>
      turns.run('back', async () => {
        const line = lines.find((l) => l.sid === sid);
        if (!line) return true;
        const isOut = await takeOut(sid, line.rows, () =>
          to === null ? null : fileNow(to),
        );
        if (isOut) lines = lines.filter((l) => l !== line);

        return isOut;
      }),
  };
}
