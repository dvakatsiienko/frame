// the words he unloaded from the quill into the chat, waiting there for the thread's next turn (FRM-768:W14): each its own
// row in the thread's join file and its own record in the store. the record is kept before the words leave the quill and
// goes only once a turn has them or the quill has them back, so no reload, end or refused write loses any

import { withPaths } from './attach.js';
import { createKeyedTurns } from './join-rows.js';
import { hasTurn, JOIN_TAKE_MS, JOINED_FIRST, joinStatus } from './joins.js';
import { keep, kept } from './kept-store.js';
import { NOTE_LEAD } from './note-text.js';
import { createRowEnds } from './row-ends.js';
import { unloadedRowId } from './row-id.js';
import { createRowModel, waitingRow } from './row-model.js';

/** @typedef {import('./joins.js').Joins} Joins */

const KEY = 'joins:waiting-words';
const HELD = 'its file was held, try again';
const NOT_KEPT = 'not kept, still waiting here';

/**
 * @typedef {object} WaitingWords
 * @property {string} id its row's id in the join file
 * @property {string} sid the session, which names the join file
 * @property {string} file the thread's transcript
 * @property {string} said his words as the quill held them
 * @property {string[]} files the files that went with them
 * @property {number} at when they left the quill
 * @property {boolean} [isWritten] the row is in the join file; missing: a reload may have cut the write
 * @property {number} [twins] messages of the same words a turn had since, each another record's
 * @property {boolean} [isTaken] a turn took the row, by the thread's state
 * @property {boolean} [isShown] they stand in the transcript as his message
 */

/** the words as their join row carries them @param {Pick<WaitingWords, 'files' | 'said'>} words */
const lineOf = ({ files, said }) => withPaths(said, files);

/** the same words in the same thread @param {Pick<WaitingWords, 'file' | 'files' | 'said'>} a @param {Pick<WaitingWords, 'file' | 'files' | 'said'>} b */
const isTwin = (a, b) => a.file === b.file && lineOf(a) === lineOf(b);

/**
 * whether a message of the transcript is these words on their own, by what the chat draws of them
 * @param {{ files?: readonly string[], pictures?: readonly { path: string | null }[], text: string }} row
 * @param {string} line
 */
function isSame(row, line) {
  /** @param {typeof row} of */
  const drawnOf = ({ files, pictures, text }) =>
    JSON.stringify([ text, files ?? [], (pictures ?? []).map((p) => p.path) ]);

  return drawnOf(row) === drawnOf(waitingRow('', line, 0));
}

/**
 * whether a prompt carries the words on top, where the stash folds them: before them stand only others it folded, for a
 * paragraph further down is one he typed. past a note, whose own paragraphs are not known here, any place counts
 * @param {string} text @param {string} line @param {readonly string[]} others the lines he unloaded or marked
 */
function isFoldedOn(text, line, others) {
  let rest = `\n\n${ text }`.replaceAll('\n\nrun /', '\n\n/').slice(2);

  while (!rest.startsWith(`${ line }\n\n`)) {
    if (NOTE_LEAD.test(rest)) return rest.includes(`\n\n${ line }\n\n`);
    const other = others.find((o) => rest.startsWith(`${ o }\n\n`));
    if (!other) return false;
    rest = rest.slice(other.length + 2);
  }

  return true;
}

/**
 * whether a message of his shows the words were handed to the thread: a join of its own, or folded on top of a prompt. the
 * same words he typed as a prompt are another message
 * @param {import('./row-model.js').Row} row @param {string} line @param {readonly string[]} others
 */
const isHanded = (row, line, others) =>
  row.kind === 'mine' &&
  !row.isWaiting &&
  (row.isJoin ? isSame(row, line) : isFoldedOn(row.text, line, others));

/** what a search of the transcript asks for: the longest line of the words, as json writes it @param {string} line */
const searchOf = (line) =>
  JSON.stringify(
    line
      .split('\n')
      .reduce((a, b) => (b.length > a.length ? b : a))
      .trim(),
  ).slice(1, -1);

/**
 * @param {object} doors
 * @param {ReturnType<typeof import('./join-rows.js').createJoinRows>} doors.rows
 * @param {import('./kept-store.js').KeptStore} doors.store
 * @param {() => string} doors.newId
 * @param {() => number} doors.now
 * @param {(file: string, words: string, since: number) => Promise<string[] | null>} doors.linesOfHis the lines of a transcript since then that may be a message of his and hold the words, none for a transcript that is not there; null when it could not be searched
 * @param {(file: string, said: string[], files: string[]) => boolean} doors.giveBack words and files are the quill's again, in his order; false: it could not keep them, so it took none
 */
export function createWaitingWords({
  rows,
  store,
  newId,
  now,
  linesOfHis,
  giveBack,
}) {
  const ends = createRowEnds(store);
  /** one step at a time in each join file, so its rows stand in his order */
  const turns = createKeyedTurns();
  /** since when the thread's state lists a row nowhere @type {Map<string, number>} */
  const unlisted = new Map();
  /** the row of each, one object for as long as it waits @type {Map<string, import('./row-model.js').Row>} */
  const drawn = new Map();
  /** since when each stands in the transcript @type {Map<string, number>} */
  const shownAt = new Map();
  /** lines of his that went to a thread and may have left the store since @type {Set<string>} */
  const wentOut = new Set();
  /** looked for in the transcript now @type {Set<string>} */
  const looking = new Set();

  /** @returns {WaitingWords[]} */
  function all() {
    try {
      const words = JSON.parse(kept(store, KEY) ?? '[]');

      return Array.isArray(words)
        ? words.filter(
            (w) => typeof w?.id === 'string' && typeof w.said === 'string',
          )
        : [];
    } catch {
      return [];
    }
  }
  /** @param {WaitingWords[]} words */
  const write = (words) =>
    keep(store, KEY, words.length ? JSON.stringify(words) : '');
  /** @param {string} id */
  const find = (id) => all().find((w) => w.id === id);
  /** @param {string} id @param {Partial<WaitingWords>} change */
  const change = (id, change) =>
    write(all().map((w) => (w.id === id ? { ...w, ...change } : w)));
  /** read, his again or dropped: their thread may still hand the rows back @param {readonly WaitingWords[]} gone */
  function drop(gone) {
    const ids = gone.map((w) => w.id);
    ends.add(ids);
    write(all().filter((w) => !ids.includes(w.id)));

    for (const id of ids) {
      unlisted.delete(id);
      drawn.delete(id);
      shownAt.delete(id);
    }
  }
  /** a turn had them: the message that shows it is no proof for another record of the same words @param {WaitingWords} words */
  function delivered(words) {
    wentOut.add(lineOf(words).trim());
    drop([ words ]);
    write(
      all().map((w) =>
        isTwin(w, words) ? { ...w, twins: (w.twins ?? 0) + 1 } : w,
      ),
    );
  }
  /** the quill has them on disk before the record goes @param {readonly WaitingWords[]} words @param {string} file */
  function back(words, file) {
    const isBack = giveBack(
      file,
      words.map((w) => w.said).filter(Boolean),
      words.flatMap((w) => w.files),
    );
    if (isBack) drop(words);

    return isBack;
  }

  /**
   * the messages of his that show these words were handed over; null when the transcript could not be searched
   * @param {Pick<WaitingWords, 'at' | 'file' | 'files' | 'said'>} words
   */
  async function timesHanded(words) {
    const line = lineOf(words).trim();
    wentOut.add(line);
    const lines = await linesOfHis(words.file, searchOf(line), words.at);
    if (!lines) return null;
    // read as the chat reads them, so a peer's message or a summary that holds the words is no message of his
    const model = createRowModel();
    model.add(lines);
    // the longest first, so a short one never takes the start of another
    const others = [ ...wentOut, ...all().map((w) => lineOf(w).trim()) ]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    return model.rows.filter(
      (row) =>
        Date.parse(row.at ?? '') >= words.at && isHanded(row, line, others),
    ).length;
  }

  /** whether the transcript shows a turn got them; null when it could not be searched @param {WaitingWords} words */
  async function wasHanded(words) {
    const handed = await timesHanded(words);
    if (handed === null) return null;
    // each message is one record's, the oldest first
    const at = all()
      .filter((w) => isTwin(w, words))
      .findIndex((w) => w.id === words.id);

    return handed > at + (words.twins ?? 0);
  }

  /**
   * a row no turn is known to have: gone when the transcript shows one did, else out of the file, so it never joins late
   * @param {WaitingWords} words @param {() => boolean} isStill asked again after each wait
   * @returns {Promise<boolean>} whether the words are his again
   */
  const isLost = (words, isStill) =>
    turns.run(words.sid, async () => {
      const isHad = await wasHanded(find(words.id) ?? words);
      if (isHad === null || !find(words.id) || !isStill()) return false;
      if (isHad) {
        delivered(words);

        return false;
      }

      return (
        (await rows.drop(words.sid, words.id)) &&
        !(await rows.isHandedBack(words.sid, words.id)) &&
        Boolean(find(words.id)) &&
        isStill()
      );
    });

  /** @param {WaitingWords} words */
  function rowOf(words) {
    const row =
      drawn.get(words.id) ??
      waitingRow(unloadedRowId(words.id), lineOf(words), words.at);
    drawn.set(words.id, row);

    return row;
  }

  return {
    /**
     * his messages the transcript just added: each that is one of the waiting ones stops being drawn as waiting in that
     * same draw. the record stays until the thread's state says the turn completed
     * @param {string} file @param {readonly { at: string | null, files?: readonly string[], isJoin?: boolean, pictures?: readonly { path: string | null }[], text: string }[]} arrived
     */
    arrived(file, arrived) {
      const left = arrived.filter((row) => row.isJoin && row.at !== null);
      let isChanged = false;

      for (const words of left.length ? all() : []) {
        if (words.file !== file || words.isShown) continue;
        const n = left.findIndex(
          (row) =>
            Date.parse(row.at ?? '') >= words.at && isSame(row, lineOf(words)),
        );
        if (n < 0) continue;
        // each message is one record's, so the same words sent twice need two
        left.splice(n, 1);
        change(words.id, { isShown: true });
        shownAt.set(words.id, now());
        isChanged = true;
      }

      return isChanged;
    },
    /** what is kept of a row its ended thread handed back @param {string} id @returns {import('./handed-back.js').HeldRow | null} */
    heldRow(id) {
      const words = find(id);

      return words
        ? {
            files:   words.files,
            forget:  () => drop([ words ]),
            said:    words.said,
            wasRead: async () => {
              const isHad = await wasHanded(words);
              if (isHad && find(id)) delivered(words);

              return isHad;
            },
          }
        : null;
    },
    /** another thread is shown: what its state did not list says nothing of this one */
    forgetListing: () => unlisted.clear(),
    /**
     * the words on disk, before they leave the quill
     * @param {{ file: string, files: string[], said: string, sid: string }} words
     * @returns {string | null} the record's id; null: the store refused it, so the quill must keep them
     */
    keep(words) {
      const id = newId();
      write([ ...all(), { ...words, at: now(), id }]);

      return find(id) ? id : null;
    },
    /** the records whose write a reload may have cut, oldest first */
    unwritten: () => all().filter((w) => !w.isWritten),
    /**
     * the row into the join file, once by its id however often it is asked for
     * @param {string} id
     * @param {{ fileNow: () => string, isLive: () => boolean, isRetry: boolean }} asked the transcript whose quill takes
     *   the words when the file is held; a build that is gone leaves them to the next one; a write asked for again may
     *   have landed the first time, so its words stay where they are
     * @returns {Promise<'in' | 'back' | 'held'>} `held`: ask again
     */
    async put(id, { fileNow, isLive, isRetry }) {
      const words = find(id);
      if (!words) return 'in';

      return turns.run(words.sid, async () => {
        if (!find(id)) return 'in';
        const isIn = await rows.put(words.sid, id, lineOf(words));
        // taken back meanwhile by the build after a reload: a row with no record would join behind his back
        if (!find(id)) {
          await rows.drop(words.sid, id);

          return 'in';
        }
        if (isIn) {
          change(id, { isWritten: true });

          return 'in';
        }
        if (isRetry || !isLive()) return 'held';

        return back([ words ], fileNow()) ? 'back' : 'held';
      });
    },
    /** whether a turn got the marked words of a quill, past the same words unloaded into the chat @param {import('./row-ends.js').TakenMark} mark */
    async wasMarkHanded({ at, files = [], said, thread }) {
      const words = { at, file: thread, files, said };
      const handed = await timesHanded(words);

      return handed === null
        ? null
        : handed > all().filter((w) => isTwin(w, words)).length;
    },
    /**
     * where a thread's words stand, by its state: joined ones leave the store; ones it lists nowhere for a minute, or
     * left behind by a /clear, are looked for in the transcript and are his again when no turn had them
     * @param {string} file the transcript shown @param {(file: string) => string} fileNow
     * @param {() => Joins | null | undefined} joinsNow undefined: another thread is shown by now, or a reload replaced this build, whose quill he no longer sees
     * @returns {Promise<{ isWaited: boolean, returned: number }>} `isWaited`: one is newly listed nowhere, ask again in a minute
     */
    async settle(file, fileNow, joinsNow) {
      /** @type {WaitingWords[]} */
      const lost = [];
      let isWaited = false;

      for (const words of all()) {
        const { at, id } = words;
        const isLeft = words.file !== file;
        if (isLeft && fileNow(words.file) !== file) continue;
        const joins = joinsNow();
        if (joins === undefined) break;
        if (looking.has(id)) continue;
        const isGone = () => {
          const joins = joinsNow();
          if (isLeft)
            return (
              joins !== undefined &&
              now() - (unlisted.get(id) ?? now()) >= JOIN_TAKE_MS
            );

          return (
            joins !== undefined &&
            joinStatus(
              joins,
              id,
              Math.max(at, unlisted.get(id) ?? now()),
              now(),
            ) === 'not taken'
          );
        };
        const status = joinStatus(joins, id, at, now());
        if (!isLeft && status === 'joined') {
          delivered(words);
          continue;
        }
        if (!isLeft && (status === 'taken' || status === 'waiting')) {
          unlisted.delete(id);
          if (status === 'taken' && !words.isTaken)
            change(id, { isTaken: true });
          // an Esc gave the row back: it waits for the next turn, as new as if he had just left it. a message shown for a
          // minute with the row still waiting was another one of the same words
          const isOther =
            words.isShown && now() - (shownAt.get(id) ?? 0) > JOIN_TAKE_MS;
          if (status === 'waiting' && (words.isTaken || isOther)) {
            change(id, { at: now(), isShown: false, isTaken: false });
            drawn.delete(id);
          }
          continue;
        }
        // the rows a /clear left are handed back first, with the notes among them, in his order (handed-back.js)
        if (!unlisted.has(id)) {
          unlisted.set(id, now());
          isWaited = true;
        }
        if (!isGone()) continue;
        looking.add(id);
        try {
          if (await isLost(words, isGone)) lost.push(words);
        } finally {
          looking.delete(id);
        }
      }
      // one of them may have come back by its ↩️ meanwhile; in one go, so they stand in his order
      const own = lost.filter((w) => find(w.id));
      if (!own.length || joinsNow() === undefined)
        return { isWaited, returned: 0 };

      return { isWaited, returned: back(own, file) ? own.length : 0 };
    },
    /**
     * ↩️: the words are the quill's again, unless a turn has them
     * @param {string} id @param {(file: string) => string} fileNow @param {() => Joins | null | undefined} joinsNow
     * @param {() => boolean} isLive false once a reload replaced this build: the next one finds the row gone and gives them back
     * @returns {Promise<string | null>} why they stay
     */
    async takeBack(id, fileNow, joinsNow, isLive) {
      const asked = find(id);
      if (!asked) return null;

      return turns.run(asked.sid, async () => {
        const answer = await rows.takeBack(asked.sid, id, joinsNow);
        if (answer === 'held') return HELD;
        if (hasTurn(joinsNow(), id)) return JOINED_FIRST;
        // a row that is only missing is no proof: a thread's end or restart moves it out too
        const isHad = answer === 'out' ? false : await wasHanded(asked);
        if (isHad === null) return HELD;
        if (isHad) return JOINED_FIRST;
        const words = find(id);
        if (!words || !isLive() || back([ words ], fileNow(words.file)))
          return null;
        // its row left the file for the quill: back in, or the bubble would wait for nothing
        if (answer === 'out' && !(await rows.put(words.sid, id, lineOf(words))))
          change(id, { isWritten: false });

        return NOT_KEPT;
      });
    },
    /** the rows of the words still waiting in a thread, oldest first @param {string | null} file @param {Joins | null | undefined} joins */
    rowsIn: (file, joins) =>
      all()
        .filter((w) => w.file === file && !w.isShown && !hasTurn(joins, w.id))
        .map(rowOf),
  };
}
