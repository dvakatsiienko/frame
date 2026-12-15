// a «You should know» note's bubble (FRM-717): folded, one line; open, a head that folds it back over the note's words,
// which wrap inside the bubble (W8, W9). a click folds and opens it; it takes no keyboard focus (dima, 8 Dec 14:54)
import { h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';

import { ICONS } from './icons.js';
import { tint } from './tint.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').Element} Element */

// a press on an open note's head, the one place that folds it: a press in its words selects them
export const SIDE_FOLD = 'side-fold';
/**
 * what the bubble holds: folded, its mark, tag and line on one line; open, a head that folds it over its words
 * @param {Row} row @param {Theme} t @param {Element | null} words its text views, open only
 * @param {(head: Element) => Element} pressed the head as he presses it
 */
export function sideFace(row, t, words, pressed) {
    const hue = t.working;
    const head = h_flex()
        .w_full()
        .min_w(0)
        .gap(6)
        .items_center()
        .cursor_pointer()
        // no board draws it: T7's tool fold gives the line, 13 px words and a 13 px chevron
        .text_size(SIZE.secondary)
        .text_color(t.muted)
        .child(
            div()
                .flex_none()
                .text_size(13 / 1.2)
                .child('💡'),
        )
        .child(
            div()
                .flex_none()
                .text_color(hue)
                .child(row.side?.tag ?? 'heads up'),
        );
    if (!words)
        return pressed(
            head.child(div().min_w(0).truncate().child(`· ${row.text}`)),
        );
    return v_flex()
        .w_full()
        .min_w(0)
        .gap(6)
        .child(
            pressed(
                head.child(
                    svg(ICONS.fold).flex_none().size(13).text_color(t.dim),
                ),
            ),
        )
        .child(words);
}

/**
 * the bubble: open, a column whose words wrap inside its right edge, never a row that lets them run past it (W8)
 * @param {Row} row @param {Theme} t @param {number} most the widest a bubble may be
 * @param {Element | import('gpui-kit').Entity} inside
 */
export function sideFrame(row, t, most, inside) {
    const hue = t.working;
    const isOpen = row.look !== 'fold';
    return (
        (isOpen ? v_flex() : h_flex())
            .max_w(most)
            .min_w(0)
            .rounded(8)
            .bg(tint(hue, '14'))
            .border_l_3()
            .border_color(tint(hue, 'b3'))
            // open, a set width: sized by its words alone, the bubble took their one-line width and clipped them (W10)
            .when(isOpen, (el) => el.w_full().px(10).py(6))
            .when(!isOpen, (el) =>
                el
                    .px(8)
                    .py(1)
                    .hover((st) => st.bg(tint(hue, '24'))),
            )
            .child(inside)
    );
}
