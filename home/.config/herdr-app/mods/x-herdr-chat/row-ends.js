// what is kept of join rows past their own record. the join rows whose words he has back, or dropped, by id: three owners give words back by themselves (waiting-words.js,
// magic.js, notes.js) and the stash hands the same row back when its thread ends, so each asks here and none gives twice

import { keep, kept } from './kept-store.js';

const KEY = 'back:ended';
const KEPT = 200;
const TAKEN_KEY = 'back:taken';
const TAKEN_KEPT = 50;
const FILES_KEY = 'back:files';

/** @typedef {{ at: number, files?: string[], id: string, said: string, thread: string }} TakenMark */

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
      const own = [ ...new Set(ids) ];
      // each once: a file whose lock stays held asks for its own again at every look
      const others = all().filter((id) => !own.includes(id));
      if (own.length)
        keep(store, KEY, JSON.stringify([ ...others, ...own ].slice(-KEPT)));
    },
    /** @param {string} id */
    has: (id) => all().includes(id),
  };
}

/**
 * the marked words a thread's state called taken: they left the quill, yet its thread may end before the turn has them, so
 * they are kept until their row is handed back and the transcript tells
 * @param {import('./kept-store.js').KeptStore} store
 */
export function createTakenMarks(store) {
  /** @returns {TakenMark[]} */
  const all = () => {
    try {
      const marks = JSON.parse(kept(store, TAKEN_KEY) ?? '[]');

      return Array.isArray(marks) ? marks : [];
    } catch {
      return [];
    }
  };
  /** @param {TakenMark[]} marks */
  const write = (marks) =>
    keep(store, TAKEN_KEY, JSON.stringify(marks.slice(-TAKEN_KEPT)));

  return {
    /** @param {TakenMark} mark */
    add: ({ at, files, id, said, thread }) =>
      write([ ...all(), { at, files, id, said, thread }]),
    /** @param {string} id */
    drop: (id) => write(all().filter((mark) => mark.id !== id)),
    /** @param {string} id */
    of:   (id) => all().find((mark) => mark.id === id) ?? null,
  };
}

/**
 * the files on their way into a quill with his words, kept until the quill's own list of them is on disk
 * @param {import('./kept-store.js').KeptStore} store
 */
export function createKeptFiles(store) {
  /** @returns {{ file: string, files: string[] }[]} */
  const all = () => {
    try {
      const found = JSON.parse(kept(store, FILES_KEY) ?? '[]');

      return Array.isArray(found) ? found : [];
    } catch {
      return [];
    }
  };
  /** @param {{ file: string, files: string[] }[]} rows */
  const write = (rows) =>
    keep(store, FILES_KEY, rows.length ? JSON.stringify(rows) : '');

  return {
    /** @param {string} file the quill's @param {string[]} files */
    add: (file, files) => write([ ...all(), { file, files }]),
    all,
    /** @param {string} file @param {string[]} files */
    drop(file, files) {
      const rows = all();
      const at = rows.findIndex(
        (row) => row.file === file && row.files.join('\n') === files.join('\n'),
      );
      if (at >= 0) write(rows.filter((_row, i) => i !== at));
    },
  };
}
