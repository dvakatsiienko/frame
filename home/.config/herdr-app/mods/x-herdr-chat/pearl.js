// his message's pearl ground as T7 paints it: a 115° gradient between the palette's two stops, inside the bubble's edge.
// herdr fills a box with one plain colour and clips a painted path square, so the gradient runs between the round ends
// and each 14 px end takes its own stop's flat colour, the seam lost in two colours this close

import { Background, PathBuilder, div } from 'gpui-kit';

const RADIUS = 14;

const whole = () =>
    PathBuilder.fill()
        .move_to('0%', '0%')
        .line_to('100%', '0%')
        .line_to('100%', '100%')
        .line_to('0%', '100%')
        .close()
        .build();

/**
 * the layers under his words, the bubble's first children; null where the theme has no pearl stops
 * @param {Record<string, any>} t
 * @returns {import('gpui-kit').NativeElement[] | null}
 */
export function pearlLayers(t) {
    const from = t.mine_from;
    const to = t.mine_to;
    if (!from || !to) return null;
    const layer = () => div().absolute().top(0).bottom(0);
    return [
        layer()
            .left(0)
            .w(RADIUS)
            .rounded_l(RADIUS - 1)
            .bg(from),
        layer()
            .right(0)
            .w(RADIUS)
            .rounded_r(RADIUS - 1)
            .bg(to),
        layer()
            .left(RADIUS)
            .right(RADIUS)
            .child(
                globalThis.window
                    .paint_path(
                        whole(),
                        Background.linear_gradient(115, from, to),
                    )
                    .absolute()
                    .top(0)
                    .left(0)
                    .size_full(),
            ),
    ];
}
