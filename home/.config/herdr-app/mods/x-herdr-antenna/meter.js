// a row's context bar (FRM-618 rider E1, FRM-591 C): how full the thread's context is, calm, then warm where the
// second wind notices and hot where it must

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { WIND, meterLevel } from './details.js';
import { SIZE } from './ui-type.js';

/** @typedef {Record<string, import('gpui-kit').Color>} Theme */

/** @typedef {import('./details.js').Wind} Wind */

/**
 * a whole row's foot as T7 draws it (FRM-591 C): a 6 px track, lilac to the second wind's notice line, amber to its
 * must line, coral past it, a notch at each line; the number at the right, red past the must line, «—» while unread
 * @param {Theme} t @param {number | null} percent @param {Wind} [wind]
 */
export function contextBar(t, percent, wind = WIND) {
    const share = Math.max(0, Math.min(percent ?? 0, 100));
    const isHot = percent !== null && meterLevel(percent, wind) === 'hot';
    const part = (
        /** @type {number} */ from,
        /** @type {number} */ to,
        /** @type {string} */ hue,
    ) =>
        div()
            .absolute()
            .top('0px')
            .h_full()
            .left(`${from}%`)
            .w(`${Math.max(0, to - from)}%`)
            .bg(t[`meter_${hue}`] ?? t.dim);
    const notch = (/** @type {number} */ at) =>
        div()
            .absolute()
            .top('0px')
            .left(`${at}%`)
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
                        .border_1()
                        .border_color(
                            /** @type {import('gpui-kit').Color} */ (
                                `${t.foreground}21`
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
                .font_semibold()
                .text_color(isHot ? t.ansi1 : t.muted)
                .child(percent === null ? '—' : `${percent}%`),
        );
}
