// a row's context bar (FRM-618 rider E1, FRM-591 C): how full the thread's context is, calm, then warm where the
// second wind notices and hot where it must

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { WIND, meterLevel } from './details.js';
import { pearlBar } from './parts.js';
import { SIZE } from './ui-type.js';

/** @typedef {Record<string, import('gpui-kit').Color>} Theme */

/** @typedef {import('./details.js').Wind} Wind */

/** the meter hue of each level: lilac calm, amber where the second wind notices, coral where it must */
const LEVEL_HUES = /** @type {const} */ ({
    calm: 'lilac',
    hot: 'coral',
    warm: 'amber',
});

/**
 * a whole row's foot (FRM-591 C): the context as a pearl bar across the row, its number at the right, coral when hot
 * @param {Theme} t @param {number} percent @param {Wind} [wind]
 */
export function contextBar(t, percent, wind = WIND) {
    const level = meterLevel(percent, wind);
    return h_flex()
        .h(14)
        .gap(8)
        .items_center()
        .child(pearlBar(t, percent, LEVEL_HUES[level]))
        .child(
            div()
                .flex_none()
                .w(34)
                .text_right()
                .text_size(SIZE.label)
                .font_semibold()
                .text_color(level === 'hot' ? t.ansi1 : t.foreground)
                .child(`${percent}%`),
        );
}
