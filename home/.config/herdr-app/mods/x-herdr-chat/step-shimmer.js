// a working thread's step line shimmers: a soft patch of the ledge's own ground drifts over the words and back, resting
// past either end (PK-422:W4, W5; FRM-758 E). one native loop, drawn only while the thread works

import { h_flex } from 'gpui-base';
import { Background, PathBuilder, div } from 'gpui-kit';

const PATCH = 140;
/** there and back: slow enough to be felt, never watched (PK-422:W3, W9) */
const PERIOD_MS = 4500;

const whole = () =>
    PathBuilder.fill()
        .move_to('0%', '0%')
        .line_to('100%', '0%')
        .line_to('100%', '100%')
        .line_to('0%', '100%')
        .close()
        .build();

/** @param {number} width the line's, px @param {string} ground the ledge's colour, `#rrggbb` */
export function stepShimmer(width, ground) {
    const clear = /** @type {import('gpui-kit').Color} */ (`${ground}00`);
    const veil = /** @type {import('gpui-kit').Color} */ (`${ground}b8`);
    /** @param {import('gpui-kit').Color} from @param {import('gpui-kit').Color} to */
    const half = (from, to) =>
        div()
            .relative()
            .flex_1()
            .h_full()
            .child(
                globalThis.window
                    .paint_path(
                        whole(),
                        Background.linear_gradient(90, from, to),
                    )
                    .absolute()
                    .top(0)
                    .left(0)
                    .size_full(),
            );
    return h_flex()
        .id('chat-bar-shimmer')
        .absolute()
        .top(0)
        .h_full()
        .w(PATCH)
        .loop('left', { from: -PATCH, period: PERIOD_MS, to: width })
        .child(half(clear, veil))
        .child(half(veil, clear));
}
