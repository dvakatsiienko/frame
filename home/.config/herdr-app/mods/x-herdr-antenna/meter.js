// a row's context bar (FRM-618 rider E1, FRM-591 C): how full the thread's context is, calm, then warm where the
// second wind notices and hot where it must

import { h_flex } from 'gpui-base';
import { Background, PathBuilder, div } from 'gpui-kit';

import { SIZE } from './ui-type.js';
import { WIND, meterLevel } from './wind-lines.js';

// herdr fills a box with one plain colour only: a gradient is painted as a path over the whole box
const WHOLE = () =>
    PathBuilder.fill()
        .move_to('0%', '0%')
        .line_to('100%', '0%')
        .line_to('100%', '100%')
        .line_to('0%', '100%')
        .close()
        .build();

// the first segment's left end is a half circle, as the track's 6 px round end cuts T7's fill; herdr clips a box square
const ROUND_LEFT = () =>
    PathBuilder.fill()
        .move_to(3, '0%')
        .line_to('100%', '0%')
        .line_to('100%', '100%')
        .line_to(3, '100%')
        .arc_to(3, 3, 0, false, true, 3, '0%')
        .close()
        .build();

/** @typedef {Record<string, import('gpui-kit').Color>} Theme */

/** @typedef {import('./wind-lines.js').Wind} Wind */

/**
 * a whole row's foot as T7 draws it (FRM-591 C): a 6 px track, lilac to the second wind's notice line, amber to its
 * must line, coral past it, a notch at each line; the number at the right, red past the must line, «—» while unread
 * @param {Theme} t @param {number | null} percent @param {Wind} [wind]
 */
export function contextBar(t, percent, wind = WIND) {
    const share = Math.max(0, Math.min(percent ?? 0, 100));
    const isHot = percent !== null && meterLevel(percent, wind) === 'hot';
    // a segment as T7 draws it: a left-to-right gradient from its soft tone, a 1 px ink edge at 30 %, a 1.5 px white
    // light along its top at 38 %; a later one's edge shares its seam line with the one before
    const part = (
        /** @type {number} */ from,
        /** @type {number} */ to,
        /** @type {string} */ hue,
    ) => {
        const main = t[`meter_${hue}`] ?? t.dim;
        return div()
            .absolute()
            .top('0px')
            .h_full()
            .left(`${from}%`)
            .w(`${Math.max(0, to - from)}%`)
            .child(
                window
                    .paint_path(
                        from > 0 ? WHOLE() : ROUND_LEFT(),
                        Background.linear_gradient(
                            90,
                            t[`meter_${hue}_soft`] ?? main,
                            main,
                        ),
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
                    .left(from > 0 ? 0 : 3)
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
                    .bottom(0)
                    // a later segment's edge reaches 1 px back over the one before, so the two share one line at
                    // the seam, and each end's line falls on its notch
                    .left(from > 0 ? -1 : 0)
                    .right(0)
                    .when(from === 0, (edge) => edge.rounded_l(3))
                    .border_1()
                    .border_color(
                        /** @type {import('gpui-kit').Color} */ (
                            `${t.foreground}4d`
                        ),
                    ),
            );
    };
    // the notch lies on the seam where the next colour starts, the 1 px line two segments share, 1 px left of its
    // share (T7 drew it 1 px past the seam, a design wisp)
    const notch = (/** @type {number} */ at) =>
        div()
            .absolute()
            .top('0px')
            .left(`${at}%`)
            .ml(-1)
            .w('1px')
            .h_full()
            .bg(/** @type {import('gpui-kit').Color} */ (`${t.foreground}9e`));
    return h_flex()
        .h(14)
        .gap(8)
        .items_center()
        .child(
            div()
                .relative()
                .flex_1()
                .min_w(0)
                .h(6)
                .child(
                    div()
                        .absolute()
                        .left('0px')
                        .top('0px')
                        .size_full()
                        .rounded(6)
                        .overflow_hidden()
                        .bg(
                            /** @type {import('gpui-kit').Color} */ (
                                `${t.foreground}12`
                            ),
                        )
                        // the track's 13 % edge lies under the fill, as T7's inset edge does: a border on this box would
                        // clip the fill 1 px inside it
                        .child(
                            div()
                                .absolute()
                                .top(0)
                                .left(0)
                                .size_full()
                                .rounded(6)
                                .border_1()
                                .border_color(
                                    /** @type {import('gpui-kit').Color} */ (
                                        `${t.foreground}21`
                                    ),
                                ),
                        )
                        .child(part(0, Math.min(share, wind.notice), 'lilac'))
                        .when(share > wind.notice, (el) =>
                            el.child(
                                part(
                                    wind.notice,
                                    Math.min(share, wind.must),
                                    'amber',
                                ),
                            ),
                        )
                        .when(share > wind.must, (el) =>
                            el.child(part(wind.must, share, 'coral')),
                        ),
                )
                .when(percent !== null, (el) =>
                    el.child(notch(wind.notice)).child(notch(wind.must)),
                ),
        )
        .child(
            div()
                .flex_none()
                .min_w(30)
                .text_right()
                .text_size(SIZE.small)
                .when(percent !== null, (el) => el.font_semibold())
                .text_color(
                    percent === null ? t.dim : isHot ? t.ansi1 : t.muted,
                )
                .child(percent === null ? '—' : `${percent}%`),
        );
}
