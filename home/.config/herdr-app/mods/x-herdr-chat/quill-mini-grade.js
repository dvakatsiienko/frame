// the quill-mini's grade row (FRM-630): 👍🏼 👎🏼 and «whole message» beside the join and send; one thumb lit at a time,
// the note a reply-grade while one is. under a lit 👎🏼 a draft shows its level, halt, siesta or hot (FRM-722). the box's
// own Tab walks its text and every part of the row, the level one stop, then the loop

import { Checkbox } from 'gpui-base';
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
            Checkbox.new('chat-mini-whole')
                .checked(isWhole)
                .accessibility_label('the grade is of the whole message')
                .h(24)
                .flex()
                .flex_none()
                .items_center()
                .gap(6)
                .text_size(12)
                .text_color(isLocked ? t.dim : t.muted)
                .when(!isLocked, (el) =>
                    el
                        .cursor_pointer()
                        .on_change((checked, cx) => onWhole(checked, cx)),
                )
                .child(
                    div()
                        .size(14)
                        .flex()
                        .items_center()
                        .justify_center()
                        .rounded(3)
                        .border_1()
                        .border_color(
                            focusBorder(
                                isFocused('whole'),
                                t,
                                isWhole ? t.solid : t.border,
                            ),
                        )
                        .bg(isWhole ? t.solid : t.raised)
                        .text_size(10)
                        .text_color(t.solid_foreground)
                        .child(isWhole ? '✓' : ''),
                )
                .child('whole message'),
            keysOf('whole'),
        ),
    ];
}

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

/** when each level is fixed, the comms log's meanings, as its stop's tooltip says */
const LEVEL_TIPS = /** @type {const} */ ({
    halt: 'halt: fixed at the halt, the default',
    hot: 'hot: wakes the thread, fixed the turn it lands',
    siesta: 'siesta: fixed at the next pause',
});

/** the level row shows under a lit 👎🏼 on a note he still writes @param {{ grade?: Grade | null, state: string }} note */
export const isLevelShown = (note) =>
    note.grade === 'bad' && note.state === 'draft';

/** a 👎🏼 he wants fixed the turn it lands @param {{ grade?: Grade | null, level?: Level | null }} note */
export const isHot = (note) => note.grade === 'bad' && note.level === 'hot';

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
            .child(div().mr(2).child('fix at'))
            .children(
                LEVELS.map((level) =>
                    pressButton(t, {
                        id: `chat-mini-level-${level}`,
                        isFocused: isFocused && level === lit,
                        isLocked,
                        label: level,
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
