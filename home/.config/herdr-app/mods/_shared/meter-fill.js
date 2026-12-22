// the glossy fill every meter of ours paints on its own track, as T7 and T8 draw it: a left-to-right gradient from its soft
// tone, a 1.5 px white light along its top at 38 %, a 1 px ink edge at 30 %. tracks, notches and marks stay with each meter

import { Background, PathBuilder, div } from 'gpui-kit';

/** @typedef {import('gpui-kit').Color} Color */

// herdr fills a box with one plain colour and clips a box square: a gradient, and a round left end, are painted as a path
/** @param {number} round the left end's radius, half the track's height; 0: square */
const shape = (round) => {
    const path = PathBuilder.fill()
        .move_to(round || '0%', '0%')
        .line_to('100%', '0%')
        .line_to('100%', '100%')
        .line_to(round || '0%', '100%');
    return (
        round ? path.arc_to(round, round, 0, false, true, round, '0%') : path
    )
        .close()
        .build();
};

/**
 * @param {{ foreground: Color, bar_top_light?: Color }} t
 * @param {{ from?: number, to: number, color: Color, soft?: Color, roundLeft?: number, seam?: number }} fill
 *   `from` and `to` in percent of the track, `seam` how many px its edge reaches back over the stretch before
 */
export const meterFill = (
    t,
    { color, from = 0, roundLeft = 0, seam = 0, soft = color, to },
) =>
    div()
        .absolute()
        .top(0)
        .h_full()
        .left(`${from}%`)
        .w(`${Math.max(0, to - from)}%`)
        .child(
            globalThis.window
                .paint_path(
                    shape(roundLeft),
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
                .left(roundLeft)
                .right(0)
                .h(1.5)
                .bg(t.bar_top_light ?? /** @type {Color} */ ('#ffffff61')),
        )
        .child(
            div()
                .absolute()
                .top(0)
                .bottom(0)
                .left(-seam)
                .right(0)
                .when(roundLeft > 0, (el) => el.rounded_l(roundLeft))
                .border_1()
                .border_color(/** @type {Color} */ (`${t.foreground}4d`)),
        );
