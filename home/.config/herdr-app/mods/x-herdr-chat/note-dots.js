// his notes on a message as numbered dots and an «n notes» chip in its dim line (FRM-753 A): a dot opens its note's box.
// they sit in the line, not beside the words: herdr hovers no TextView range and shows no tooltip in a list row
// (herdr-app#598), and a press in a row is heard only through the line's own press door (herdr-app#894)

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { markColor } from './note-marks.js';
import { isEmpty, toneOf } from './note-states.js';

/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./note-states.js').Note} Note */
/** @typedef {import('./message-body.js').Pressing} Pressing */

const DOT_PRESS = 'note-dot:';

/** the note a dot's press names, null for any other press @param {string | null} pressed */
export const dotNoteOf = (pressed) =>
    pressed?.startsWith(DOT_PRESS) ? pressed.slice(DOT_PRESS.length) : null;

/**
 * his live notes, each with the number its words carry: the order he made them, the emptied ones keeping their place
 * @param {readonly Note[]} notes @returns {{ note: Note, number: number }[]}
 */
export const numberedNotes = (notes) =>
    notes
        .map((note, i) => ({ note, number: i + 1 }))
        .filter(({ note }) => !isEmpty(note));

/** @param {number} count */
export const notesWord = (count) => `${count} note${count === 1 ? '' : 's'}`;

/**
 * the dots and the chip, none for a message with no live note; with no press door (the measured copy) they keep their room
 * @param {Theme} t @param {string} rowId @param {readonly Note[]} notes @param {Pressing | null} pressing
 * @returns {import('gpui-kit').Element[]}
 */
export function noteDots(t, rowId, notes, pressing) {
    const live = numberedNotes(notes);
    if (!live.length) return [];
    const dots = live.map(({ note, number }) => {
        const dot = div()
            .id(`note-dot-${rowId}-${note.id}`)
            .size(16)
            .flex()
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(8)
            // the ground his note's words are marked with, so a dot and its words read as one (dima, 17 Dec)
            .bg(markColor(toneOf(note), t))
            .text_size(10)
            .font_medium()
            .text_color(t.foreground)
            .cursor_pointer()
            .hover((st) => st.opacity(0.8))
            .child(String(number));
        return pressing ? pressing(dot, `${DOT_PRESS}${note.id}`) : dot;
    });
    return [
        h_flex().gap(3).items_center().children(dots),
        div()
            .id(`note-chip-${rowId}`)
            .h(18)
            .px(6)
            .flex()
            .items_center()
            .rounded(9)
            .border_1()
            .border_color(t.border)
            .text_size(11)
            .text_color(t.muted)
            .child(notesWord(live.length)),
    ];
}
