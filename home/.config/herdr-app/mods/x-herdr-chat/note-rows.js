// one card under a message for each of his notes, whatever its state, as T7 draws them (dima, 11 Dec 16:26, which
// reverses his 26 Nov «i do not need this» for a note still his): the list's item click opens the note (a press handler
// in a list row blanks the list, herdr-app#894)

import { isEmpty, stateWord, toneOf } from './note-states.js';
import { NO_WHY, THUMBS } from './note-text.js';

/** @typedef {import('./note-states.js').Note} Note */
/** @typedef {import('./row-model.js').Row} Row */

const NOTE_ROW = /#note-(.+)$/;
// T7's cards say where a note stands in the bell's words: a draft is ready, a waiting one a pitch, a taken one a catch
/** @type {Record<string, string>} */
const CARD_WORDS = { draft: 'ready', joined: 'catch', waiting: 'pitch' };

/** the note a row stands for, null for any other @param {string} id */
export const noteIdOf = (id) => NOTE_ROW.exec(id)?.[1] ?? null;

/**
 * the cards of a message's notes, in the order he made them; the last one knows it, so the reply's strip ends on it
 * @param {Row} row @param {readonly Note[]} notes
 * @returns {Row[]}
 */
export const noteRows = (row, notes) =>
    notes
        .map((note, i) => ({ i, note }))
        .filter(({ note }) => !isEmpty(note))
        .map(({ i, note }, at, all) => ({
            at: row.at,
            delivery: null,
            files: [],
            id: `${row.id}#note-${note.id}`,
            isTurnStart: false,
            isWaiting: false,
            kind: 'note',
            note: {
                isFirst: at === 0,
                isLast: at === all.length - 1,
                isMine: row.kind === 'mine',
                // a reply-grade says so by its thumb (FRM-630)
                mark: note.grade ? THUMBS[note.grade] : '📝',
                // T7 numbers a message's notes in the order he made them, the same number its words carry
                number: i + 1,
                tone: toneOf(note),
                word: CARD_WORDS[stateWord(note)] ?? stateWord(note),
            },
            pictures: [],
            replyId: null,
            text: note.text.replace(/\s+/g, ' ').trim() || NO_WHY,
            tools: [],
            // one line, whatever it says: its height is its first
            version: 1,
        }));

/** a row that comes under a message as its note arrives: his note, or a «You should know» (FRM-717) @param {Row} row */
export const isNoteRow = (row) => row.kind === 'note' || row.kind === 'side';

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
        first: /** @type {string | undefined} */ (undefined),
        length: 0,
        notes: /** @type {readonly Note[]} */ ([]),
    };
    /** @type {Map<string, Note[]>} */
    const under = new Map();
    /** @param {string} id @param {readonly Note[]} notes @param {readonly Pick<Row, 'id'>[]} rows */
    return (id, notes, rows) => {
        const first = rows[0]?.id;
        if (
            notes !== had.notes ||
            rows.length !== had.length ||
            first !== had.first
        ) {
            Object.assign(had, { first, length: rows.length, notes });
            under.clear();
            for (const note of notes) {
                const row = rowOf(note.passage.row.id);
                under.set(row, [...(under.get(row) ?? []), note]);
            }
        }
        return under.get(id) ?? [];
    };
}
