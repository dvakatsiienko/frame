// a band meter as T8 draws it (FRM-591 D): a fat 10 px pill, pale track, its fill in soft pearl stretches with marks
// over them, and ⛽'s jellyfish where the pace stands

import { PathBuilder, div, image } from 'gpui-kit';

import { meterFill } from './meter-fill.js';

const HEIGHT = 10;
const RADIUS = HEIGHT / 2;
// T8's jellyfish, 17 × 24 with a row more for its stalk's round cap, its middle thread on the pace
const JELLYFISH = 'mods/x-herdr-chat/jellyfish.svg';

// herdr clips a box square, where T8's track clips its fill round: the corners outside the pill's ends are painted
// over in the card's ground, so the fill, its edge and its light end on the curve as T8's do
const CORNERS_LEFT = () =>
    PathBuilder.fill()
        .move_to(0, 0)
        .line_to(RADIUS, 0)
        .arc_to(RADIUS, RADIUS, 0, false, false, RADIUS, HEIGHT)
        .line_to(0, HEIGHT)
        .close()
        .build();
const CORNERS_RIGHT = () =>
    PathBuilder.fill()
        .move_to(RADIUS, 0)
        .line_to(0, 0)
        .arc_to(RADIUS, RADIUS, 0, false, true, 0, HEIGHT)
        .line_to(RADIUS, HEIGHT)
        .close()
        .build();

/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').Color} Color */

/**
 * @param {Theme} t
 * @param {{
 *   parts: import('./band.js').MeterPart[],
 *   marks: import('./band.js').MeterMark[],
 *   pace?: number | null,
 *   ground: Color,
 * }} meter its fill, its marks, ⛽'s pace, the card's ground under the track's round ends
 */
export function pearlMeter(t, { parts, marks, pace = null, ground }) {
    const ink = (/** @type {string} */ alpha) =>
        /** @type {Color} */ (`${t.foreground}${alpha}`);
    // each later stretch lies a pixel over the one before
    const stretch = (
        /** @type {import('./band.js').MeterPart} */ { from, to, hue },
        /** @type {number} */ i,
    ) =>
        meterFill(t, {
            color: t[`meter_${hue}`] ?? t.dim,
            from,
            soft: t[`meter_${hue}_soft`],
            to,
        }).ml(-i);
    const corners = (/** @type {'left' | 'right'} */ side) =>
        window
            .paint_path(
                side === 'left' ? CORNERS_LEFT() : CORNERS_RIGHT(),
                ground,
            )
            .absolute()
            .top(0)
            .w(RADIUS)
            .h_full()
            .when(side === 'left', (el) => el.left(0))
            .when(side === 'right', (el) => el.right(0));
    return div()
        .relative()
        .flex_1()
        .min_w(0)
        .h(HEIGHT)
        .child(
            div()
                .absolute()
                .top(0)
                .left(0)
                .size_full()
                .rounded(HEIGHT)
                .bg(ink('12'))
                // the track's 13 % ring lies under the fill, as T8's inset ring does
                .child(
                    div()
                        .absolute()
                        .top(0)
                        .left(0)
                        .size_full()
                        .rounded(HEIGHT)
                        .border_1()
                        .border_color(ink('21')),
                )
                .children(parts.map(stretch))
                .when(parts.length > 0, (el) =>
                    el.child(corners('left')).child(corners('right')),
                ),
        )
        .children(
            marks.map(({ at, ink: alpha, shift }) =>
                div()
                    .absolute()
                    .top(0)
                    .left(`${at}%`)
                    .ml(shift)
                    .w(1)
                    .h_full()
                    .bg(ink(alpha)),
            ),
        )
        .when(typeof pace === 'number', (el) =>
            el.child(
                image(JELLYFISH)
                    .absolute()
                    .top(-11)
                    .left(`${Number(pace)}%`)
                    .ml(-8.5)
                    .w(17)
                    .h(25),
            ),
        );
}
