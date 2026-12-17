// orbit's, phases' and glide's drawing primitives: the font, the type scale, a meter bar, a one-line row, selectable prose

import { TextView } from 'gpui-base';
import { Background, PathBuilder, div } from 'gpui-kit';
import { settings } from 'herdr';

/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {import('./deck-types.js').Theme} Theme */

import { HEADER_HEIGHT, SIZE } from './ui-type.js';

export { SIZE };

/**
 * @param {Theme} t
 * @param {number} pct
 * @param {number | `${number}%`} width
 * @param {Color} color
 */
export function bar(t, pct, width, color, soft = color) {
    const fill = Math.max(0, Math.min(100, Math.round(pct)));
    // T7's glide bar: a 5 px track in ink 7 % with a 13 % edge under the fill; the fill a gradient from its soft tone,
    // a 30 % ink edge, a 1.5 px white light on top, its left end round; herdr fills a box with one plain colour, so the
    // gradient is painted as a path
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
            el.child(
                div()
                    .absolute()
                    .top(0)
                    .left(0)
                    .h_full()
                    .w(`${fill}%`)
                    .child(
                        globalThis.window
                            .paint_path(
                                PathBuilder.fill()
                                    .move_to(2.5, '0%')
                                    .line_to('100%', '0%')
                                    .line_to('100%', '100%')
                                    .line_to(2.5, '100%')
                                    .arc_to(2.5, 2.5, 0, false, true, 2.5, '0%')
                                    .close()
                                    .build(),
                                Background.linear_gradient(90, soft, color),
                            )
                            .absolute()
                            .top(0)
                            .left(0)
                            .size_full(),
                    )
                    .child(
                        div()
                            .absolute()
                            .top(0)
                            .left(2.5)
                            .right(0)
                            .h(1.5)
                            .bg(
                                t.bar_top_light ??
                                    /** @type {import('gpui-kit').Color} */ (
                                        '#ffffff61'
                                    ),
                            ),
                    )
                    .child(
                        div()
                            .absolute()
                            .top(0)
                            .left(0)
                            .size_full()
                            .rounded_l(2.5)
                            .border_1()
                            .border_color(edge('4d')),
                    ),
            ),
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

/** a column's first head: its emoji and name as T7 draws them (17 px icon, 8 px gap, 16 px semibold name), a hairline
 * under it at the height every column shares @param {Theme} t @param {string} icon @param {string} name */
export const panelHeader = (t, icon, name) =>
    div()
        .h(HEADER_HEIGHT)
        .flex_none()
        .flex()
        .items_center()
        .gap(8)
        .px(12)
        .border_b_1()
        // T7: a head's line is ink at 12 % over the glass
        .border_color(
            /** @type {import('gpui-kit').Color} */ (`${t.foreground}1f`),
        )
        .child(
            div()
                .flex_none()
                .text_size(SIZE.heading)
                .line_height(`${SIZE.heading}px`)
                .child(icon),
        )
        .child(
            div()
                .text_size(SIZE.heading - 1)
                .font_semibold()
                .text_color(t.foreground)
                .child(name),
        );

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
