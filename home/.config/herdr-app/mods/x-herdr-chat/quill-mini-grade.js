// the quill-mini's grade row (FRM-630): 👍🏼 👎🏼 and «cite | full» beside the join and send; one thumb lit at a time,
// the note a reply-grade while one is. under a lit 👎🏼 a draft shows its level, halt, siesta or hot (FRM-722). the box's
// own Tab walks its text and every part of the row, the level one stop, then the loop

import { div } from 'gpui-kit';

import { focusBorder } from './focus-ring.js';
import { LEVELS, THUMBS } from './note-text.js';
import { pressButton } from './press-button.js';

/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./note-states.js').Grade} Grade */
/** @typedef {import('./note-text.js').Level} Level */

/** the box's Tab order after its text; past the last, or before the text, the loop's next stop */
export const PARTS = /** @type {const} */ ([
    'good',
    'bad',
    'level',
    'whole',
    'join',
    'send',
]);
/** @typedef {(typeof PARTS)[number]} Part */

/**
 * where Tab goes from a part, or from the text: `out`, the loop's next stop; the level only while it shows
 * @param {Part | 'text'} at @param {boolean} isBack @param {boolean} [hasLevel] @returns {Part | 'text' | 'out'}
 */
export function partAfter(at, isBack, hasLevel = false) {
    const ring = /** @type {const} */ ([
        'text',
        ...PARTS.filter((part) => hasLevel || part !== 'level'),
    ]);
    const next = ring.indexOf(at) + (isBack ? -1 : 1);
    return ring[next] ?? 'out';
}

/**
 * @param {Theme} t
 * @param {object} it
 * @param {{ grade?: Grade | null, isWhole?: boolean }} it.note
 * @param {boolean} it.isLocked the thread has it: nothing in the row changes it
 * @param {(part: Part) => import('gpui-kit').FocusHandle | null} it.keysOf
 * @param {(part: Part) => boolean} it.isFocused
 * @param {(grade: Grade, cx: Context) => void} it.onGrade
 * @param {(isWhole: boolean, cx: Context) => void} it.onWhole
 */
export function gradeParts(
    t,
    { isFocused, isLocked, keysOf, note, onGrade, onWhole },
) {
    /** @param {Grade} grade */
    const thumb = (grade) =>
        withKeys(
            pressButton(t, {
                id: `chat-mini-${grade}`,
                isFocused: isFocused(grade),
                isLocked,
                label: THUMBS[grade],
                name: grade === 'good' ? 'grade it good' : 'grade it bad',
                onClick: (cx) => onGrade(grade, cx),
                size: 'sm',
                variant: thumbVariant(note, grade),
            }),
            keysOf(grade),
        );
    const isWhole = Boolean(note.isWhole);
    return [
        thumb('good'),
        thumb('bad'),
        withKeys(
            div()
                .flex()
                .flex_none()
                .items_center()
                .gap(4)
                .children(
                    SPANS.map(({ isFull, label, tip }) =>
                        pressButton(t, {
                            id: `chat-mini-${label}`,
                            isFocused: isFocused('whole') && isFull === isWhole,
                            isLocked,
                            label,
                            name: tip,
                            onClick: (cx) => onWhole(isFull, cx),
                            size: 'sm',
                            tip,
                            variant: isFull === isWhole ? 'primary' : 'outline',
                        }),
                    ),
                ),
            keysOf('whole'),
        ),
    ];
}

/** «cite | full», the grade's reach: the cited words, or the whole message (FRM-753:W7); one Tab stop, Enter flips it */
const SPANS = /** @type {const} */ ([
    { isFull: false, label: 'cite', tip: 'the grade is of the cited words' },
    { isFull: true, label: 'full', tip: 'the grade is of the whole message' },
]);

/** the lit thumb is filled, the other plain @param {{ grade?: Grade | null }} note @param {Grade} grade @returns {'primary' | 'outline'} */
export const thumbVariant = (note, grade) =>
    note.grade === grade ? 'primary' : 'outline';

/**
 * a part the box's Tab reaches: a plain wrapper holds the keyboard, never the control in it, so a gpui-base Button or
 * Checkbox's own Enter and space never press it a second time beside the box's (the 🔎's question, 26 Nov)
 * @param {import('gpui-kit').NativeElement} el @param {import('gpui-kit').FocusHandle | null} keys
 */
export const withKeys = (el, keys) =>
    keys
        ? div()
              .flex_none()
              .track_focus(keys)
              .key_context('XChatQuillMiniPart')
              .child(el)
        : el;

/** a stop's word: «hot» is stored and sent as is, he reads it as «now» (dima, 17 Dec 17:13) */
const LEVEL_LABELS = /** @type {const} */ ({
    halt: 'halt',
    hot: 'now',
    siesta: 'siesta',
});

/** when each level is fixed, the comms log's meanings, as its stop's tooltip says */
const LEVEL_TIPS = /** @type {const} */ ({
    halt: 'halt: fixed at the halt, the default',
    hot: 'now: wakes the thread, fixed the turn it lands',
    siesta: 'siesta: fixed at the next pause',
});

/** the level row shows under a lit 👎🏼 on a note he still writes @param {{ grade?: Grade | null, state: string }} note */
export const isLevelShown = (note) =>
    note.grade === 'bad' && note.state === 'draft';

/** a 👎🏼's level, halt when none was picked @param {{ level?: Level | null }} note @returns {Level} */
export const levelOf = (note) => note.level ?? 'halt';

/** the level an arrow key lights, round the three @param {Level} level @param {1 | -1} step @returns {Level} */
export const levelStep = (level, step) =>
    LEVELS[(LEVELS.indexOf(level) + step + LEVELS.length) % LEVELS.length] ??
    'halt';

/**
 * the level row: three stops, the lit one filled; one Tab stop, its arrows move the lit stop
 * @param {Theme} t
 * @param {object} it
 * @param {{ level?: Level | null }} it.note
 * @param {boolean} it.isFocused
 * @param {boolean} it.isLocked
 * @param {import('gpui-kit').FocusHandle | null} it.keys
 * @param {(level: Level, cx: Context) => void} it.onLevel
 */
export function levelRow(t, { isFocused, isLocked, keys, note, onLevel }) {
    const lit = levelOf(note);
    return withKeys(
        div()
            .flex()
            .items_center()
            .gap(4)
            .text_size(12)
            .text_color(t.muted)
            .children(
                LEVELS.map((level) =>
                    pressButton(t, {
                        id: `chat-mini-level-${level}`,
                        isFocused: isFocused && level === lit,
                        isLocked,
                        label: LEVEL_LABELS[level],
                        name: LEVEL_TIPS[level],
                        onClick: (cx) => onLevel(level, cx),
                        size: 'sm',
                        tip: LEVEL_TIPS[level],
                        variant: level === lit ? 'primary' : 'outline',
                    }),
                ),
            ),
        keys,
    );
}
