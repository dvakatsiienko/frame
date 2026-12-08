// a thread row's content (8 Dec): the name's line carries the model, the meter, keep hot and the dot; the wait gets a
// line of its own, so it is never cut by the columns, and its time sits at that line's right end

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { waitRuns } from './details.js';

/** @typedef {import('gpui-kit').NativeElement} NativeElement */

/** what a row's second line says when the thread names no wait @type {Record<string, string>} */
const STATE_WORDS = { blocked: '✋ needs your answer', working: '⚙️ working' };

/** the row's height: two lines with the wait line on, half again taller than the old one-line row (8 Dec)
 * @param {boolean} isCompact @param {boolean} hasWaitLine */
export const rowHeightOf = (isCompact, hasWaitLine) =>
    (isCompact ? 32 : 40) + (hasWaitLine ? 22 : 0);

/**
 * @param {{
 *   t: Record<string, any>,
 *   name: string,
 *   isQuiet: boolean,
 *   more: { idle: string | null, model: string[] | null, wait: string | null },
 *   hasWaitLine: boolean,
 *   state: string,
 *   tail: (el: NativeElement) => NativeElement,
 * }} row `tail` adds the name line's right columns: the meter, keep hot, the dot
 * @returns {(el: NativeElement) => NativeElement}
 */
export function rowBody({ t, name, isQuiet, more, hasWaitLine, state, tail }) {
    const nameLine = tail(
        h_flex()
            .h(22)
            .gap(9)
            .items_center()
            .child(
                div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_size(14)
                    .font_medium()
                    .text_color(isQuiet ? t.muted : t.foreground)
                    .child(name),
            )
            .when(!hasWaitLine && Boolean(more.idle), (el) =>
                el.child(
                    div()
                        .flex_none()
                        .text_size(11)
                        .text_color(t.dim)
                        .child(more.idle ?? ''),
                ),
            )
            .when(Boolean(more.model), (el) =>
                el.child(
                    div()
                        .flex_none()
                        .text_size(11)
                        .text_color(t.dim)
                        .child((more.model ?? []).join(' ')),
                ),
            ),
    );
    // plain runs, a fleet name bold (W41), one line, clipped: a row is clicked and dragged, never selected, so no text
    // view and no I-beam here (dima, 18:34 and 18:51)
    const waitLine = h_flex()
        .h(18)
        .gap(6)
        .items_center()
        // herdr's UI font ships one face, so bold drew flat in it
        .font_family('.AppleSystemUIFont')
        .text_size(11.5)
        .text_color(t.dim)
        .child(
            h_flex()
                .flex_1()
                .min_w(0)
                .gap(3)
                .items_center()
                .overflow_hidden()
                .whitespace_nowrap()
                .when(Boolean(more.wait), (el) =>
                    el
                        .child(div().flex_none().text_size(12).child('🔭'))
                        .children(
                            waitRuns(more.wait ?? '').map((run) =>
                                div()
                                    .flex_none()
                                    .when(run.isBold, (b) => b.font_semibold())
                                    .child(run.text),
                            ),
                        ),
                )
                // no wait line: the line still says what the thread does, so every row reads the same height
                .when(!more.wait && Boolean(STATE_WORDS[state]), (el) =>
                    el.child(div().child(STATE_WORDS[state] ?? '')),
                ),
        )
        .when(Boolean(more.idle), (el) =>
            el.child(
                div()
                    .flex_none()
                    .text_size(11)
                    .child(more.idle ?? ''),
            ),
        );
    return (el) =>
        el.child(
            v_flex()
                .flex_1()
                .min_w(0)
                .justify_center()
                .child(nameLine)
                .when(hasWaitLine, (col) => col.child(waitLine)),
        );
}
