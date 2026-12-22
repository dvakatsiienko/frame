// orbit's, phases' and glide's drawing primitives: the font, the type scale, a meter bar, a one-line row, selectable prose

import { TextView } from 'gpui-base';
import { div } from 'gpui-kit';
import { settings } from 'herdr';

/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {import('./deck-types.js').Theme} Theme */

import { meterFill } from './meter-fill.js';
import { SIZE } from './ui-type.js';

export { SIZE };

/**
 * @param {Theme} t
 * @param {number} pct
 * @param {number | `${number}%`} width
 * @param {Color} color
 */
export function bar(t, pct, width, color, soft = color) {
    const fill = Math.max(0, Math.min(100, Math.round(pct)));
    // T7's glide bar: a 5 px track in ink 7 % with a 13 % edge under the fill, whose left end is round
    const edge = (/** @type {string} */ alpha) =>
        /** @type {import('gpui-kit').Color} */ (`${t.foreground}${alpha}`);
    return div()
        .relative()
        .w(width)
        .h(5)
        .flex_none()
        .rounded(5)
        .overflow_hidden()
        .bg(edge('12'))
        .child(
            div()
                .absolute()
                .top(0)
                .left(0)
                .size_full()
                .rounded(5)
                .border_1()
                .border_color(edge('21')),
        )
        .when(fill > 0, (el) =>
            el.child(meterFill(t, { color, roundLeft: 2.5, soft, to: fill })),
        );
}

/** @param {Color} color @param {number} size */
export const line = (color, size) =>
    div()
        .flex_1()
        .min_w(0)
        .overflow_hidden()
        .whitespace_nowrap()
        .text_ellipsis()
        .text_size(size)
        .text_color(color);

// blank room at a line's start, `width` px wide at `size` px text: em spaces, then sixth-of-an-em spaces for the rest;
// both are unicode spaces markdown keeps, where it drops leading ascii ones
/** @param {number} width @param {number} size */
export const leadingRoom = (width, size) => {
    const ems = Math.floor(width / size);
    const sixths = Math.ceil(((width - ems * size) * 6) / size);
    return ' '.repeat(ems) + ' '.repeat(sixths);
};

/** a size herdr reports in window pixels, as the pixels a view draws in @param {number} size */
export const drawnSize = (size) => size / (Number(settings().zoom) || 1);

// TextView is the one element whose text can be selected, so anything worth reading aloud goes through it. a link in
// it opens as herdr opens a mod's: http(s) alone, never on a right-click
/** @param {string} id @param {string} markdown @param {Color} color @param {number} size */
export const markdownText = (id, markdown, color, size) =>
    TextView.markdown(id, markdown)
        .selectable()
        .w_full()
        .text_size(size)
        .text_color(color);

/**
 * markdown reads `<word>` as html and drops it; a backslash keeps it, outside code spans, where a backslash would show
 * @param {string} text
 */
export const literalAngles = (text) =>
    text
        .split(/(`[^`]*`)/)
        .map((part, i) => (i % 2 ? part : part.replaceAll('<', '\\<')))
        .join('');

/** markdown as a thread writes it: a `<word>` in it is words, never html @param {string} id @param {string} markdown @param {Color} color @param {number} size */
export const prose = (id, markdown, color, size) =>
    markdownText(id, literalAngles(markdown), color, size);

/** a time as HH:MM, or HH:MM:SS with 3 parts @param {Date} at @param {2 | 3} parts */
export const clockOf = (at, parts) =>
    [at.getHours(), at.getMinutes(), at.getSeconds()]
        .slice(0, parts)
        .map((n) => String(n).padStart(2, '0'))
        .join(':');
