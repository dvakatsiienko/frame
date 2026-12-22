// a working thread's step line shimmers: a soft patch of the ledge's own ground drifts over the words, always left to right,
// resting past either end (PK-422:W4, W5; FRM-758 E; dima, 22 Dec 11:27: «animate in one direction instead»). herdr's `loop`
// only swings there and back, so each pass is one native transition, and a view of its own asks for its two draws: the chat
// round it is not drawn again

import { h_flex } from 'gpui-base';
import { Background, PathBuilder, View, div } from 'gpui-kit';

/** @typedef {import('gpui-kit').Color} Color */
/** the words it crosses: their width in px, the ledge's colour `#rrggbb`, and whether it moves now @typedef {{ width: number, ground: string, isMoving: boolean }} Words */

const PATCH = 140;
/** one pass: slow enough to be felt, never watched (PK-422:W3, W9) */
export const PASS_MS = 2250;
// the patch waits out of sight between two passes; its first draw there has to land before it can move
export const REST_MS = 350;

const whole = () =>
    PathBuilder.fill()
        .move_to('0%', '0%')
        .line_to('100%', '0%')
        .line_to('100%', '100%')
        .line_to('0%', '100%')
        .close()
        .build();

export class StepShimmer extends View {
    /** @type {Words} */
    words = { ground: '#000000', isMoving: false, width: 0 };
    /** each pass is an element of its own, so the patch is back at the left with no way back drawn */
    pass = 0;
    isCrossing = false;

    /** @param {{ words: Words }} props the band's own record, written at each draw @param {import('gpui-kit').Context} cx */
    init(props, cx) {
        this.words = props.words;
        this.rest(cx);
    }

    /** @param {Pick<import('gpui-kit').Context, 'timer'>} cx */
    rest(cx) {
        cx.timer.after(REST_MS, (later) => {
            // a still line asks for no draw
            if (!this.words.isMoving) return this.rest(later);
            this.isCrossing = true;
            later.notify();
            later.timer.after(PASS_MS, (done) => {
                this.isCrossing = false;
                this.pass += 1;
                done.notify();
                this.rest(done);
            });
        });
    }

    render() {
        const { ground, width } = this.words;
        const clear = /** @type {Color} */ (`${ground}00`);
        const veil = /** @type {Color} */ (`${ground}b8`);
        /** @param {Color} from @param {Color} to */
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
            .id(`chat-bar-shimmer-${this.pass}`)
            .absolute()
            .top(0)
            .h_full()
            .w(PATCH)
            .left(this.isCrossing ? width : -PATCH)
            .transition('left', { duration: PASS_MS, easing: 'linear' })
            .child(half(clear, veil))
            .child(half(veil, clear));
    }
}
