// the notes he writes on words he selected, the one owner of them: each thread's kept in the mod's store, its rows in the
// thread's join file written, rewritten and taken back here. it holds no herdr call: the view hands it the doors and
// tells it what the thread's state and transcript say

import { gradeOf } from './grades.js';
import { createJoinRows, createKeyedTurns } from './join-rows.js';
import {
  hasTurn,
  JOINED_FIRST,
  joinedTexts,
  joinKindOf,
  joinStatus,
} from './joins.js';
import {
  contentOf,
  isBehind,
  isEmpty,
  isInFile,
  isLocked,
  isOverlapping,
  isUnsent,
  lineOf,
  newNote,
  nextNote,
  pastText,
} from './note-states.js';
import { GRADE_LEAD, NOTE_LEAD, quoteOf, shortId } from './note-text.js';
import { createRowEnds } from './row-ends.js';
import { joinedWords } from './row-model.js';
import { sidOf } from './thread.js';

/** @typedef {import('./note-states.js').Note} Note */
/** @typedef {import('./note-states.js').NoteEvent} NoteEvent */
/** @typedef {import('./note-states.js').Passage} Passage */
/** @typedef {import('./joins.js').Joins} Joins what the thread's state lists of its joins */

export const NOTES = 'notes:';
export const JOINS_OFF = 'joins are off for this thread: ⌘ + ⏎ sends it now';
/** why a draft he did not open is there: a turn took the note he was typing in */
export const NEW_NOTE = 'it joined first, this is a new note';
const HELD = 'its file was held, try again';
// his keys are down until they rest this long: the box writes the row itself then, a settle never under them
const TYPING_MS = 1000;
// Claude Code stamps a prompt's place in its queue later than the message the turn took it as, by moments
const QUEUE_STAMP_MS = 10_000;
// an Esc hands a joined row to his next prompt too, so its line is taken off prompts this long after the first
const HANDED_AGAIN_MS = 600_000;

/** an empty draft is drawn while its box is open, and leaves no record @param {Note} note */
const isEmptyDraft = (note) => note.state === 'draft' && isEmpty(note);

/** what the thread's row of a line holds; the reader takes the stash's «»\n«» between two for the next one's start @param {string} line */
const drawnOf = (line) => joinedWords(line.split('»\n«')[ 0 ] ?? '');

// a note's line as a paragraph folded on top of a message
const FOLDED_LEAD = new RegExp(`(?:^|\\n\\n)(?:dima on "|${ GRADE_LEAD })`, 'u');

/** the shapes a line may stand in on top of a prompt: whole, since only a prompt's own last lines read as paths, or as a row of its own holds it @param {string} line */
const foldedShapes = (line) => [ ...new Set([ line.trim(), drawnOf(line) ]) ];

/**
 * a prompt without a line the stash folded on top of it, once: a paragraph of its own, more words or his files after it
 * @param {{ text: string, files?: readonly unknown[], pictures?: readonly unknown[] }} row
 * @param {string} line @param {string} [text] what is left of the row's words
 */
function withoutFolded(row, line, text = row.text) {
  const isOnFiles = Boolean(row.files?.length || row.pictures?.length);
  const whole = `\n\n${ text }${ isOnFiles ? '\n\n' : '' }`;

  for (const shape of foldedShapes(line)) {
    const at = whole.indexOf(`\n\n${ shape }\n\n`);
    if (at >= 0)
      return (whole.slice(0, at) + whole.slice(at + shape.length + 2))
        .slice(2)
        .trimEnd();
  }

  return text;
}

/**
 * whether a message may be the note's: written since its line was; a prompt no later than the one it was found to be, so
 * the same words typed again stay his. a join has no such end, a prompt a note rode on a late one: an Esc hands the same
 * row to the next turn too; and a queued prompt a short grace
 * @param {Note} note @param {{ at: string | null, isJoin?: boolean, isWaiting?: boolean }} row
 */
const isWithin = (note, { at, isJoin, isWaiting }) =>
  at !== null &&
  Date.parse(at) >= note.writtenAt &&
  (isJoin ||
    Date.parse(at) <=
      (note.loggedAt ?? Infinity) +
        (note.state === 'joined'
          ? HANDED_AGAIN_MS
          : isWaiting
            ? QUEUE_STAMP_MS
            : 0));

/**
 * @param {object} doors
 * @param {import('./joins.js').JoinIo} doors.io
 * @param {string} doors.dir the join files' folder
 * @param {{ getItem: (key: string) => string | null, setItem: (key: string, text: string) => void, removeItem: (key: string) => void }} doors.store
 * @param {() => string} doors.newId
 * @param {(thread: string) => Joins | null | undefined} doors.joinsOf what the thread's state lists of its joins now: null, joins are off for it; undefined, its state is not read
 * @param {(thread: string, words: string) => Promise<string[] | null>} doors.linesWith the lines of a transcript that hold the words, null when it could not be searched
 * @param {(line: string) => void} doors.logTrial one line of the trial's record
 * @param {(id: string, line: import('./grades.js').GradeLine | null) => Promise<boolean>} doors.keepGrade a graded note's raw line into the grades file, null out of it
 * @param {(thread: string, id: string, next: Note, cut: number) => void} doors.movedOn the words a turn did not get of a note are a new one, `cut` characters off their start
 */
export function createNotes({
  io,
  dir,
  store,
  newId,
  joinsOf,
  linesWith,
  logTrial,
  keepGrade,
  movedOn,
}) {
  /** @type {Map<string, Note[]>} */
  const threads = new Map();
  const rows = createJoinRows({ dir, io });
  const ends = createRowEnds(store);
  /** each note's work, its row's and its grade's, one after the other */
  const work = createKeyedTurns();
  /** notes looked for in their transcript now @type {Set<string>} */
  const searched = new Set();
  /** grades on their way to the grades file @type {Set<string>} */
  const keeping = new Set();
  /** threads with a grade a held file refused: any thread's settle tries them again @type {Set<string>} */
  const unkept = new Set();
  /** notes whose row would not take their words: asked again as the thread's state changes @type {Set<string>} */
  const refused = new Set();
  /** when he last typed in a note @type {Map<string, number>} */
  const typedAt = new Map();
  /** each list of a thread's notes, by the lines written for them: every draw asks for each message of his @type {WeakMap<readonly Note[], { isCut: boolean, line: string, note: Note, said: string }[]>} */
  const drawn = new WeakMap();

  /** @param {string} thread */
  function notesOf(thread) {
    const had = threads.get(thread);
    if (had) return had;
    /** @type {Note[]} */
    let read = [];
    try {
      const kept = JSON.parse(store.getItem(NOTES + thread) ?? '[]');
      if (Array.isArray(kept))
        read = kept.map((n) => nextNote(n, { type: 'reloaded' }));
    } catch {
      // a store that cannot be read shows none; the next note he keeps writes it anew
    }
    threads.set(thread, read);

    return read;
  }

  /** @param {string} thread @param {Note[]} notes */
  function keep(thread, notes) {
    threads.set(thread, notes);
    const kept = notes.filter((n) => !isEmptyDraft(n));
    try {
      if (kept.length) store.setItem(NOTES + thread, JSON.stringify(kept));
      else store.removeItem(NOTES + thread);
    } catch {
      // a store that refuses loses the note across a reload, never now
    }
  }

  /** @param {string} thread @param {string} id */
  const find = (thread, id) =>
    notesOf(thread).find((note) => note.id === id) ?? null;

  /** @param {string} thread @param {string} id @param {NoteEvent} event @returns {boolean} whether the note changed */
  function tell(thread, id, event) {
    const note = find(thread, id);
    if (!note) return false;
    const now = nextNote(note, event);
    if (now === note) return false;
    keep(
      thread,
      notesOf(thread).map((n) => (n.id === id ? now : n)),
    );
    // what he typed or pressed past what the thread got is a new note's: his words, his thumb
    const lostGrade =
      isLocked(now) && note.grade && now.grade !== note.grade
        ? note.grade
        : null;
    if (isLocked(now) && (now.text !== note.text || lostGrade))
      addAfter(thread, id, note.text, lostGrade);

    return true;
  }

  /**
   * the words he typed past a note the thread has: a draft of their own on the same passage
   * @param {string} thread @param {string} id @param {string} text all he typed
   * @param {import('./note-states.js').Grade | null} [grade] a thumb he pressed past what the thread got
   * @returns {boolean} whether there were any
   */
  function addAfter(thread, id, text, grade = null) {
    const note = find(thread, id);
    const past = note ? pastText(note.text, text) : '';
    if (!note || (!past && !grade)) return false;
    const next = {
      ...newNote(note.passage, newId(), { reason: NEW_NOTE, text: past }),
      grade,
    };
    keep(thread, [ ...notesOf(thread), next ]);
    movedOn(thread, id, next, text.length - past.length);

    return true;
  }

  /**
   * its trial line, and a grade's raw line, once the thread has it, once; `at` is when the transcript shows it joined,
   * now when only the join file's state says so @param {string} thread @param {string} id @param {number | null} [at]
   */
  function log(thread, id, at = null) {
    const note = find(thread, id);
    if (!note) return;
    const isFirst = !note.isLogged;
    tell(thread, id, { at: at ?? io.now(), type: 'logged' });
    keepGradeOf(thread, id);
    if (!isFirst) return;
    const parts = note.passage.parts.map((p) => p.words);
    const quote = quoteOf(parts);
    const line = note.said.at(-1)?.line ?? lineOf(note);
    logTrial(
      JSON.stringify({
        at:    new Date(io.now()).toISOString(),
        isCut: quote.endsWith('…') && !parts.at(-1)?.endsWith('…'),
        note:  note.text,
        quote,
        short: shortId(note.passage.row.id),
        sid:   sidOf(thread),
        size:  line.length,
      }),
    );
  }

  /**
   * a grade's raw line into the grades file once the thread has it, and again by its id when what the thread got turns
   * out other than what was written (a turn's own line read late); a held file leaves it for the next settle of any
   * thread, so none is lost (wisphunter and the 🔎, 26 Nov)
   * @param {string} thread @param {string} id
   */
  function keepGradeOf(thread, id) {
    const note = find(thread, id);
    if (!note?.isLogged || keeping.has(id)) return;
    const at = new Date(note.loggedAt ?? io.now()).toISOString();
    const grade = gradeOf(note, thread, at);
    const as = grade ? JSON.stringify(grade) : null;
    // a plain note never written leaves the file alone; one the thread got plain after all takes its line out
    if ((note.keptGrade ?? null) === as) return;
    keeping.add(id);
    work
      .run(id, async () => {
        if (await keepGrade(id, grade))
          tell(thread, id, { as, type: 'gradeKept' });
        else unkept.add(thread);
      })
      .catch(() => unkept.add(thread))
      .finally(() => keeping.delete(id));
  }

  /**
   * a waiting note's row out of the join file; not once a turn took it, before or while the file was written
   * @param {string} thread @param {Note} note @returns {Promise<string | null>} why it stays, null when it is out
   */
  async function takeRowBack(thread, note) {
    if (!note.joinId) return JOINED_FIRST;
    const answer = await rowOut(thread, note.joinId);
    if (answer === 'held') return HELD;
    const now = find(thread, note.id);

    return answer === 'out' &&
      now?.state === 'waiting' &&
      now.joinId === note.joinId
      ? null
      : JOINED_FIRST;
  }

  /** @param {string} thread @param {string} joinId */
  const rowOut = (thread, joinId) =>
    rows.takeBack(sidOf(thread), joinId, () => joinsOf(thread));

  /** it went as the send a reload cut short: its row leaves the file @param {string} thread @param {string} id */
  function sentFirst(thread, id) {
    const isChanged = tell(thread, id, { type: 'sentFirst' });
    takeSentRow(thread, id);
    log(thread, id);

    return isChanged;
  }

  /** a sent note's row out of the join file; a held file keeps its id for the next settle @param {string} thread @param {string} id */
  function takeSentRow(thread, id) {
    work
      .run(id, async () => {
        const note = find(thread, id);
        if (note?.state !== 'sent' || !note.joinId) return;
        if (await rows.drop(sidOf(thread), note.joinId))
          tell(thread, id, { type: 'rowOut' });
      })
      .catch(() => {});
  }

  /** the thread's state lists the note's row nowhere, a minute after it was written @param {string} thread @param {Note} note */
  function isLost(thread, note) {
    const now = find(thread, note.id);
    const joins = joinsOf(thread);
    // another thread is shown by now: this one's notes settle as it is opened again
    if (joins === undefined || !now?.joinId) return false;

    return (
      isInFile(now) &&
      joinStatus(joins, now.joinId, now.writtenAt, io.now()) === 'not taken'
    );
  }

  /**
   * the notes on their way or with the thread, each by a line written for it as drawn, the longest first; `isCut`: a send
   * a reload cut short, his draft or joined since, whose prompt may stand in Claude Code's queue still
   * @param {string} thread
   */
  function drawnNotes(thread) {
    const notes = notesOf(thread);
    let lines = drawn.get(notes);
    if (!lines) {
      lines = notes
        .flatMap((note) => {
          const isCut = !isLocked(note);
          const said =
            note.state === 'waiting'
              ? [ note.cutSend ]
              : note.state === 'taken'
                ? []
                : note.said;

          return said.flatMap((s) =>
            s ? [{ isCut, line: drawnOf(s.line), note, said: s.line }] : [],
          );
        })
        .sort((a, b) => b.line.length - a.line.length);
      drawn.set(notes, lines);
    }

    return lines;
  }

  /**
   * the notes a message of his may be, by the lines written for them
   * @param {string} thread @param {{ at: string | null, text: string, isJoin?: boolean, isWaiting?: boolean }} row
   */
  const notesLike = (thread, row) =>
    // asked for each message at every draw
    NOTE_LEAD.test(row.text)
      ? drawnNotes(thread)
          .filter(
            ({ isCut, line, note }) =>
              line === row.text &&
              // a join is never typed: one a turn took before he pitched the note anew is its line too
              (isCut
                ? Boolean(row.isWaiting)
                : note.state === 'joined'
                  ? Boolean(row.isJoin)
                  : !row.isJoin && isWithin(note, row)),
          )
          .map(({ note }) => note)
      : [];

  return {
    addAfter,
    /**
     * his messages the transcript just added: a note whose line is one of them, or stands folded on top of one, has
     * joined, or its prompt has landed. one older than the note is another's with the same words, and each message is
     * one note's, the longest line first, so a short note never takes the start of a longer one
     * @param {string} thread @param {readonly { at: string | null, text: string, isJoin?: boolean, files?: readonly unknown[], pictures?: readonly unknown[] }[]} rows `isJoin`: words
     *   that joined a turn, never a prompt
     * @returns {boolean} whether a note changed
     */
    arrived(thread, rows) {
      let isChanged = false;
      /** what no note has taken of each message yet @type {Map<(typeof rows)[number], string>} */
      const left = new Map(rows.map((r) => [ r, r.text ]));
      const longest = (/** @type {Note} */ n) =>
        Math.max(0, ...n.said.map((s) => s.line.length));
      const notes = [ ...notesOf(thread) ].sort(
        // of two with the same words, the one no message was found for yet
        (a, b) =>
          longest(b) - longest(a) || Number(a.isLogged) - Number(b.isLogged),
      );

      for (const note of notes) {
        if (!note.said.length) continue;
        const since = rows.filter((r) => isWithin(note, r));
        const { cutSend } = note;
        if (
          note.state === 'waiting' &&
          cutSend &&
          since.some((r) => !r.isJoin && left.get(r) === drawnOf(cutSend.line))
        ) {
          isChanged = sentFirst(thread, note.id) || isChanged;
          continue;
        }
        const isJoin = isInFile(note) || note.state === 'joined';
        /** @type {string | null} */
        let at = null;
        const said = [ ...note.said ].reverse().find((s) => {
          const line = drawnOf(s.line);

          for (const r of since) {
            const words = left.get(r) ?? '';
            const rest =
              words === line && Boolean(r.isJoin) === isJoin
                ? ''
                : isJoin && !r.isJoin
                  ? withoutFolded(r, s.line, words)
                  : words;
            if (rest === words) continue;
            left.set(r, rest);
            ({ at } = r);

            return true;
          }

          return false;
        });
        if (!said) continue;
        const isNew = tell(
          thread,
          note.id,
          isJoin ? { line: said.line, type: 'arrived' } : { type: 'landed' },
        );
        isChanged = isNew || isChanged;
        log(thread, note.id, at === null ? null : Date.parse(at));
      }

      return isChanged;
    },
    /** his thumb on a note: the lit one again is none; a waiting note's row takes it as `write` runs @param {string} thread @param {string} id @param {import('./note-states.js').Grade} grade @returns {boolean} whether the note changed */
    graded:    (thread, id, grade) => tell(thread, id, { grade, type: 'graded' }),
    /** its row has not his last words, and would not take them @param {string} id */
    isRefused: (id) => refused.has(id),
    /** @param {string} thread @param {string} id @param {number} back @returns {Promise<string | null>} why it did not join, null when it did */
    join(thread, id, back) {
      const note = find(thread, id);
      if (note?.state !== 'draft' || isEmpty(note))
        return Promise.resolve(null);
      if (joinsOf(thread) === null) return Promise.resolve(JOINS_OFF);
      const joinId = newId();
      tell(thread, id, { at: io.now(), back, joinId, type: 'queued' });
      const line = lineOf(/** @type {Note} */ (find(thread, id)));

      return work.run(id, async () => {
        if (await rows.add(sidOf(thread), joinId, line, joinKindOf(note)))
          return null;
        // a cut send that landed meanwhile made it sent: no row of it to give back
        const now = find(thread, id);
        if (now?.state !== 'waiting' || now.joinId !== joinId) return null;
        const reason = 'not joined: its file was held, try again';
        tell(thread, id, { reason, type: 'takenBack' });

        return reason;
      });
    },
    /**
     * whether a message of his is a note, by the lines written for it: its card under the message it is on is the one
     * place it shows, from his press on (FRM-768:W11); a message that only reads like one is his words as typed
     * @param {string} thread @param {{ at: string | null, text: string, isJoin?: boolean, isWaiting?: boolean }} row
     */
    isNote: (thread, row) => notesLike(thread, row).length > 0,
    /** what is kept of a row the ended thread handed back @param {string} thread @param {string} joinId @returns {import('./handed-back.js').HeldRow | null} */
    heldRow(thread, joinId) {
      const note = notesOf(thread).find((n) => n.joinId === joinId);

      return note
        ? {
            files:  [],
            forget: () =>
              keep(
                thread,
                notesOf(thread).filter((n) => n.id !== note.id),
              ),
            said: note.grade
              ? lineOf(note)
              : `on "${ quoteOf(
                  note.passage.parts.map((part) => part.words),
                  Infinity,
                ) }": ${ note.text.trim() }`,
            wasRead: async () => !isInFile(note) || hasJoined(thread, note),
          }
        : null;
    },
    /** herdr took the prompt of a note @param {string} thread @param {string} id */
    landed:   (thread, id) => tell(thread, id, { type: 'landed' }),
    /** a 👎🏼's level; halt is none @param {string} thread @param {string} id @param {import('./note-states.js').Level} level @returns {boolean} whether the note changed */
    levelSet: (thread, id, level) =>
      tell(thread, id, { level, type: 'levelSet' }),
    /**
     * the messages in Claude Code's queue that are notes, each by its note: the note's card carries the ↩️, since it draws no
     * bubble. one message a note, so the same words sent twice are two
     * @template {{ at: string | null, text: string, isWaiting?: boolean }} R
     * @param {string} thread @param {readonly R[]} rows @returns {Map<string, R>}
     */
    queued(thread, rows) {
      /** @type {Map<string, R>} */
      const queued = new Map();

      for (const row of rows) {
        const note = notesLike(thread, row).find((n) => !queued.has(n.id));
        if (row.isWaiting && note) queued.set(note.id, row);
      }

      return queued;
    },
    /** the thread's notes, in the order he made them @param {string} thread @returns {readonly Note[]} */
    of: notesOf,
    /**
     * the note on these words, or a new one: an unsent note that shares some of them comes back
     * @param {string} thread @param {Passage} passage @param {(id: string) => string} [rowOf] the row that holds a message's line now
     * @returns {Note}
     */
    open(thread, passage, rowOf) {
      // the newest, of two on the same words
      const had = [ ...notesOf(thread) ]
        .reverse()
        .find((n) => isUnsent(n) && isOverlapping(n.passage, passage, rowOf));
      if (had) return had;
      const note = newNote(passage, newId());
      keep(thread, [ ...notesOf(thread), note ]);

      return note;
    },
    /** his × pulled a sent note out of Claude Code's queue: it is his draft again @param {string} thread @param {string} line @returns {boolean} whether one was */
    pulled(thread, line) {
      const note = notesOf(thread).find(
        (n) =>
          (n.state === 'sent' || n.state === 'sending') &&
          n.said.at(-1)?.line.trim() === line.trim(),
      );

      return Boolean(note && tell(thread, note.id, { type: 'takenBack' }));
    },
    /**
     * it goes as a prompt of its own: its waiting row leaves the file first. the caller sends the line
     * @param {string} thread @param {string} id @param {number} back
     * @returns {Promise<{ line: string } | { reason: string | null }>}
     */
    release(thread, id, back) {
      return work.run(id, async () => {
        const note = find(thread, id);
        if (!note || isEmpty(note)) return { reason: null };
        if (isLocked(note)) {
          const isOwn = isInFile(note) || note.state === 'joined';

          return { reason: isOwn ? JOINED_FIRST : null };
        }
        if (note.state === 'waiting') {
          const reason = await takeRowBack(thread, note);
          if (reason) return { reason };
          tell(thread, id, { type: 'takenBack' });
        }
        tell(thread, id, { at: io.now(), back, type: 'pushed' });
        const sent = find(thread, id);

        return sent ? { line: lineOf(sent) } : { reason: null };
      });
    },
    /** the send did not go, or its × pulled it back @param {string} thread @param {string} id @param {string} [reason] */
    returned: (thread, id, reason) =>
      tell(thread, id, { reason, type: 'takenBack' }),
    /**
     * where the waiting notes stand, by the thread's state; one it lists nowhere is joined if the transcript holds its
     * line, else his draft again
     * @param {string} thread
     * @returns {Promise<boolean>} whether a note changed
     */
    async settle(thread) {
      let isChanged = false;
      /** @type {Promise<boolean>[]} */
      const writes = [];

      // oxlint-disable-next-line unicorn/no-useless-spread -- a copy: a write that fails puts its thread back
      for (const other of [ ...unkept ]) {
        unkept.delete(other);
        if (other === thread) continue;

        for (const note of notesOf(other))
          if (note.state === 'sent' || note.state === 'joined')
            keepGradeOf(other, note.id);
      }

      for (const { id } of notesOf(thread)) {
        const note = find(thread, id);
        const joins = joinsOf(thread);
        if (note?.state === 'sent' && note.joinId) takeSentRow(thread, id);
        if (note?.state === 'sent' || note?.state === 'joined')
          keepGradeOf(thread, id);
        if (!note?.joinId || !isInFile(note)) continue;
        const isRested =
          refused.has(id) || io.now() - (typedAt.get(id) ?? 0) >= TYPING_MS;
        if (isBehind(note) && isRested && !work.has(id))
          writes.push(write(thread, id));
        const state = joinStatus(joins, note.joinId, note.writtenAt, io.now());
        if (state === 'joined') {
          isChanged = tell(thread, id, { type: 'arrived' }) || isChanged;
          log(thread, id);
        } else if (state === 'taken')
          isChanged = tell(thread, id, { type: 'turnTook' }) || isChanged;
        else if (state === 'not taken' && !searched.has(id)) {
          searched.add(id);
          try {
            isChanged = (await look(thread, note)) || isChanged;
          } finally {
            searched.delete(id);
          }
        }
      }
      const written = await Promise.all(writes);

      return isChanged || written.includes(true);
    },
    /** Enter on a waiting note takes it back @param {string} thread @param {string} id @returns {Promise<string | null>} why it stays, null when it came back */
    takeBack(thread, id) {
      return work.run(id, async () => {
        const note = find(thread, id);
        if (note?.state !== 'waiting') return null;
        const reason = await takeRowBack(thread, note);
        if (!reason) tell(thread, id, { type: 'takenBack' });

        return reason;
      });
    },
    /** an empty draft leaves, its box closed @param {string} thread */
    tidy(thread) {
      const had = notesOf(thread);
      const kept = had.filter((n) => !isEmptyDraft(n));
      if (kept.length !== had.length) keep(thread, kept);
    },
    /** he typed in its box: the note keeps the words at once, `write` takes them to a waiting note's row @param {string} thread @param {string} id @param {string} text @returns {boolean} whether the note took them */
    typed(thread, id, text) {
      typedAt.set(id, io.now());

      return tell(thread, id, { text, type: 'typed' });
    },
    /** @param {string} thread @param {string} id @param {boolean} isWhole @returns {boolean} whether the note changed */
    wholeSet: (thread, id, isWhole) =>
      tell(thread, id, { isWhole, type: 'wholeSet' }),
    /**
     * a prompt of his without the joined notes the stash folded on top of it: each has a note row of its own
     * @param {string} thread @param {{ at: string | null, text: string, files?: readonly unknown[], pictures?: readonly unknown[] }} row @returns {string}
     */
    withoutNotes(thread, row) {
      const { text } = row;
      // asked for each message at every draw
      if (!FOLDED_LEAD.test(text)) return text;
      let rest = text;

      for (const { note, said } of drawnNotes(thread))
        if (note.state === 'joined' && isWithin(note, row))
          rest = withoutFolded(row, said, rest);

      return rest;
    },
    write,
  };

  /**
   * a waiting note's row takes the words it holds by now; an emptied one comes back
   * @param {string} thread @param {string} id @returns {Promise<boolean>} whether the row has them
   */
  function write(thread, id) {
    return work
      .run(id, async () => {
        const note = find(thread, id);
        if (note?.state !== 'waiting' || !note.joinId)
          return note?.state === 'draft';
        refused.delete(id);
        if (!isBehind(note)) return true;
        if (isEmpty(note)) {
          const reason = await takeRowBack(thread, note);
          if (reason) refused.add(id);

          return !reason && tell(thread, id, { type: 'takenBack' });
        }
        const content = contentOf(note);
        const isWritten = await rows.reword(sidOf(thread), note.joinId, () =>
          hasTurn(joinsOf(thread), note.joinId ?? '')
            ? null
            : { kind: joinKindOf(note), text: lineOf(note) },
        );
        if (isWritten) tell(thread, id, { ...content, type: 'rewritten' });
        else refused.add(id);

        return isWritten;
      })
      .catch(() => {
        refused.add(id);

        return false;
      });
  }

  /**
   * whether the transcript shows a turn got a note, which joins it then; null when it could not be searched
   * @param {string} thread @param {Note} note
   */
  async function hasJoined(thread, note) {
    const head = `(${ note.passage.row.kind === 'mine' ? 'message' : 'reply' } ${ shortId(note.passage.row.id) }`;
    const lines = await linesWith(thread, head);
    if (!lines) return null;
    const texts = lines.flatMap((line) => {
      try {
        const entry = JSON.parse(line);
        const at = Date.parse(entry.timestamp);

        return at >= note.writtenAt
          ? joinedTexts(entry).map((text) => ({ at, text }))
          : [];
      } catch {
        return [];
      }
    });
    /** @type {number | null} */
    let at = null;
    const said = [ ...note.said ].reverse().find((s) => {
      at = texts.find((t) => drawnOf(t.text) === drawnOf(s.line))?.at ?? null;

      return at !== null;
    });
    if (!said) return false;
    tell(thread, note.id, { line: said.line, type: 'arrived' });
    log(thread, note.id, at);

    return true;
  }

  /** a note the state lists nowhere, looked for in its transcript @param {string} thread @param {Note} note */
  async function look(thread, note) {
    const isJoined = await hasJoined(thread, note);
    if (isJoined !== false) return Boolean(isJoined);

    // its row leaves the file before his words are his again, so a stash that comes back never hands it in late
    return work.run(note.id, async () => {
      if (!note.joinId || !isLost(thread, note)) return false;
      const answer = await rowOut(thread, note.joinId);
      if (
        answer === 'held' ||
        (answer !== 'out' &&
          (await rows.isHandedBack(sidOf(thread), note.joinId))) ||
        !isLost(thread, note)
      )
        return false;
      // its thread may have ended and handed the row back already
      ends.add([ note.joinId ]);

      return tell(thread, note.id, {
        reason: 'not taken, still yours',
        type:   'takenBack',
      });
    });
  }
}
