// a row's context meter (FRM-618 rider E1): how full the thread's context is, calm, then warm where the second wind
// notices and hot where it must; colours from the theme's ansi green, yellow and red

import { h_flex } from 'gpui-base';
import { PathBuilder, div } from 'gpui-kit';

import { WIND, meterLevel } from './details.js';
import { pearlBar } from './parts.js';
import { SIZE } from './ui-type.js';

/** @typedef {Record<string, import('gpui-kit').Color>} Theme */

/** @typedef {import('./details.js').Wind} Wind */

/** @param {Theme} t @param {number} percent @param {Wind} wind */
const levelColor = (t, percent, wind) =>
    ({ calm: t.ansi2, hot: t.ansi1, warm: t.ansi3 })[meterLevel(percent, wind)];

/** @param {Theme} t @param {number} percent */
const label = (t, percent) =>
    div()
        .flex_none()
        .w(28)
        .text_right()
        .text_size(SIZE.label)
        .text_color(t.dim)
        .child(`${percent}%`);

const RING = 16;
const RADIUS = 6;

/** an arc from twelve o'clock, clockwise over `share` of the circle @param {number} share */
function arc(share) {
    const c = RING / 2;
    const at = (/** @type {number} */ s) => {
        const a = s * 2 * Math.PI;
        return /** @type {const} */ ([
            c + RADIUS * Math.sin(a),
            c - RADIUS * Math.cos(a),
        ]);
    };
    const path = PathBuilder.stroke(2.5).move_to(...at(0));
    // a whole circle is two halves: an arc to its own start draws nothing
    const half = Math.min(share, 0.5);
    path.arc_to(RADIUS, RADIUS, 0, false, true, ...at(half));
    if (share > 0.5)
        path.arc_to(
            RADIUS,
            RADIUS,
            0,
            false,
            true,
            ...at(Math.min(share, 0.9999)),
        );
    return path.build();
}

/** a ring filling clockwise, the number beside it @param {Theme} t @param {number} percent @param {Wind} [wind] */
export function meterRing(t, percent, wind = WIND) {
    const paint = (
        /** @type {number} */ share,
        /** @type {import('gpui-kit').Color} */ color,
    ) => globalThis.window.paint_path(arc(share), color).absolute().size(RING);
    return h_flex()
        .flex_none()
        .gap(4)
        .items_center()
        .child(
            div()
                .relative()
                .size(RING)
                .flex_none()
                .child(
                    paint(
                        1,
                        /** @type {import('gpui-kit').Color} */ (
                            `${t.foreground}26`
                        ),
                    ),
                )
                .when(percent > 0, (el) =>
                    el.child(
                        paint(percent / 100, levelColor(t, percent, wind)),
                    ),
                ),
        )
        .child(label(t, percent));
}

/** five slim segments, each a fifth, lit in the level's colour @param {Theme} t @param {number} percent @param {Wind} [wind] */
export function meterBars(t, percent, wind = WIND) {
    const lit = Math.ceil(percent / 20);
    return h_flex()
        .flex_none()
        .gap(5)
        .items_center()
        .child(
            h_flex()
                .gap(2)
                .items_center()
                .children(
                    [0, 1, 2, 3, 4].map((i) =>
                        div()
                            .w(4)
                            .h(9)
                            .rounded(1.5)
                            .bg(
                                i < lit
                                    ? levelColor(t, percent, wind)
                                    : t.border,
                            ),
                    ),
                ),
        )
        .child(label(t, percent));
}

/** the number in a pill tinted by the level @param {Theme} t @param {number} percent @param {Wind} [wind] */
export function meterPill(t, percent, wind = WIND) {
    const color = levelColor(t, percent, wind);
    return div()
        .flex_none()
        .px(6)
        .h(17)
        .rounded(9)
        .flex()
        .items_center()
        .bg(/** @type {import('gpui-kit').Color} */ (`${color}24`))
        .text_size(SIZE.label)
        .font_semibold()
        .text_color(color)
        .child(`${percent}%`);
}

/** one slim line, filled to the share in the level's colour @param {Theme} t @param {number} percent
 * @param {Wind} [wind] */
export function meterLine(t, percent, wind = WIND) {
    return h_flex()
        .flex_none()
        .gap(5)
        .items_center()
        .child(
            div()
                .relative()
                .w(28)
                .h(3)
                .rounded(2)
                .bg(
                    /** @type {import('gpui-kit').Color} */ (
                        `${t.foreground}26`
                    ),
                )
                .child(
                    div()
                        .absolute()
                        .left(0)
                        .top(0)
                        .h(3)
                        .rounded(2)
                        .w(Math.round((28 * Math.min(percent, 100)) / 100))
                        .bg(levelColor(t, percent, wind)),
                ),
        )
        .child(label(t, percent));
}

/** each look's width, a number as wide as «100%» included, so every row's columns line up */
const WIDTHS = { bars: 61, line: 61, pill: 42, ring: 48 };

/**
 * the meter in his picked look, the ring for any other value; a thread whose context was never read keeps the column
 * empty
 * @param {Theme} t @param {number | null} percent @param {unknown} look the «Context meter» knob @param {Wind} wind
 */
export function contextMeter(t, percent, look, wind) {
    const key =
        look === 'bars' || look === 'line' || look === 'pill' ? look : 'ring';
    const draw = {
        bars: meterBars,
        line: meterLine,
        pill: meterPill,
        ring: meterRing,
    }[key];
    return h_flex()
        .flex_none()
        .w(WIDTHS[key])
        .justify_end()
        .when(percent !== null, (el) => el.child(draw(t, percent ?? 0, wind)));
}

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
