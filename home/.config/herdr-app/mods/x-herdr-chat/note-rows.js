// one card under a message for each of his notes, whatever its state, as T7 draws them (dima, 11 Dec 16:26, which
// reverses his 26 Nov «i do not need this» for a note still his): the list's item click opens the note (a press handler
// in a list row blanks the list, herdr-app#894)

import { isEmpty, toneOf } from './note-states.js';
import { NO_WHY, THUMBS } from './note-text.js';
import { pitchOf } from './pitcher.js';
import { noteRowId, unsendRowId } from './row-id.js';
import { blankRow } from './row-model.js';

/** @typedef {import('./note-states.js').Note} Note */
/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {Note & { queued?: Row }} ShownNote `queued`: its message in Claude Code's queue, not taken yet */

/**
 * the cards of a message's notes, in the order he made them, the ↩️ under one still in Claude Code's queue; the last row
 * knows it, so the reply's strip ends on it
 * @param {Row} row @param {readonly ShownNote[]} notes
 * @returns {Row[]}
 */
export const noteRows = (row, notes) =>
  notes
    .map((note, i) => ({ i, note }))
    .filter(({ note }) => !isEmpty(note))
    .flatMap(({ i, note }, at, all) => {
      const isLast = at === all.length - 1;
      const card = blankRow(noteRowId(row.id, note.id), 'note', {
        at:   row.at,
        note: {
          isFirst: at === 0,
          isLast:  isLast && !note.queued,
          isMine:  row.kind === 'mine',
          // a reply-grade says so by its thumb (FRM-630)
          mark:    note.grade ? THUMBS[ note.grade ] : null,
          // T7 numbers a message's notes in the order he made them, the same number its words carry
          number:  i + 1,
          // T7's cards say where a note stands in the bell's words
          pitch:   pitchOf(note.state),
          tone:    toneOf(note),
        },
        text: note.text.replace(/\s+/g, ' ').trim() || NO_WHY,
      });
      if (!note.queued || !card.note) return [ card ];
      const back = {
        ...note.queued,
        files:    [],
        id:       unsendRowId(note.queued.id),
        kind:     /** @type {const} */ ('file'),
        note:     { ...card.note, isFirst: false, isLast },
        pictures: [],
        text:     '',
      };

      return [ card, back ];
    });

/**
 * a message's notes as everything that draws them sees them: one on its way at once is sending from his press on, as its
 * button says, not only once its record does (FRM-768:W7)
 * @param {readonly Note[]} notes @param {(id: string) => boolean} isSending @returns {readonly Note[]}
 */
export const withSending = (notes, isSending) =>
  notes.some((note) => isSending(note.id))
    ? notes.map((note) =>
        isSending(note.id) ? { ...note, state: 'sending' } : note,
      )
    : notes;

/** a row that comes under a message as its note arrives: his note, its ↩️, or a «You should know» (FRM-717) @param {Row} row */
export const isNoteRow = (row) =>
  row.kind === 'note' || row.kind === 'side' || Boolean(row.note);

/** how many note rows stand before a row, -1 when it is not there @param {readonly Row[]} rows @param {string} id */
export function notesBefore(rows, id) {
  const at = rows.findIndex((row) => row.id === id);

  return at < 0 ? -1 : rows.slice(0, at).filter(isNoteRow).length;
}

/**
 * his notes by the row they stand on now, kept while neither they nor the rows change: every row of every draw asks
 * @param {(id: string) => string} rowOf the row that holds a message's line now
 */
export function createNotesByRow(rowOf) {
  const had = {
    first:  /** @type {string | undefined} */ (undefined),
    length: 0,
    notes:  /** @type {readonly Note[]} */ ([]),
  };
  /** @type {Map<string, Note[]>} */
  const under = new Map();

  /** @param {string} id @param {readonly Note[]} notes @param {readonly Pick<Row, 'id'>[]} rows */
  return (id, notes, rows) => {
    const first = rows[ 0 ]?.id;
    if (
      notes !== had.notes ||
      rows.length !== had.length ||
      first !== had.first
    ) {
      Object.assign(had, { first, length: rows.length, notes });
      under.clear();

      for (const note of notes) {
        const row = rowOf(note.passage.row.id);
        under.set(row, [ ...(under.get(row) ?? []), note ]);
      }
    }

    return under.get(id) ?? [];
  };
}
