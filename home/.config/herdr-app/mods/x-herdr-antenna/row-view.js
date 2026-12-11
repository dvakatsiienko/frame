// a thread row's content (8 Dec): the name's line carries the model, the meter and the dot; the wait gets a line of its
// own, so it is never cut by the columns, its time and keep hot at that line's right end (dima, 23:32)

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { waitRuns } from './details.js';
import { contextBar } from './meter.js';
import { modelPill } from './parts.js';
import { SIZE, sans } from './ui-type.js';

/** @typedef {import('gpui-kit').NativeElement} NativeElement */

/** what a row's second line says when the thread names no wait @type {Record<string, string>} */
const STATE_WORDS = { working: '⚙️ working' };

/** the row's height: two lines with the wait line on, half again taller than the old one-line row (8 Dec)
 * @param {boolean} isCompact @param {boolean} hasWaitLine */
export const rowHeightOf = (isCompact, hasWaitLine, hasFoot = false) =>
    (isCompact ? 34 : 46) + (hasWaitLine ? 26 : 0) + (hasFoot ? 18 : 0);

/**
 * @param {{
 *   t: Record<string, any>,
 *   name: string,
 *   isQuiet: boolean,
 *   more: { idle: string | null, model: string[] | null, wait: string | null },
 *   hasWaitLine: boolean,
 *   state: string,
 *   look: string,
 *   model: string | null,
 *   effort: string | null,
 *   mark: (() => NativeElement) | null,
 *   hot: (() => NativeElement) | null,
 *   tail: (el: NativeElement) => NativeElement,
 *   foot?: (() => NativeElement) | null,
 * }} row `tail` adds the name line's right columns: the meter, the dot; `hot` ends the wait line, or the name line without one
 * @returns {(el: NativeElement) => NativeElement} fills a row, or the ghost of a drag: each call draws its parts anew,
 *   since herdr takes an element once
 */
export function rowBody({
    t,
    name,
    isQuiet,
    more,
    hasWaitLine,
    state,
    look,
    model,
    effort,
    mark,
    hot,
    tail,
    foot = null,
}) {
    const isSignage = look === 'signage';
    const nameLine = () =>
        tail(
            h_flex()
                .h(22)
                .gap(9)
                .items_center()
                // the name, its status dot right after it (dima, 22:53), then room: the columns right of it keep their place
                .child(
                    h_flex()
                        .flex_1()
                        .min_w(0)
                        .gap(7)
                        .items_center()
                        .child(
                            div()
                                .min_w(0)
                                .truncate()
                                .text_size(SIZE.main)
                                .when(isSignage, (n) =>
                                    n.font_family(sans()).font_semibold(),
                                )
                                .when(!isSignage, (n) => n.font_medium())
                                .text_color(isQuiet ? t.muted : t.foreground)
                                .child(name),
                        )
                        .when(mark !== null, (n) => n.child(mark?.() ?? '')),
                )
                .when(!hasWaitLine && Boolean(more.idle), (el) =>
                    el.child(
                        div()
                            .flex_none()
                            .text_size(SIZE.label)
                            .text_color(t.dim)
                            .child(more.idle ?? ''),
                    ),
                )
                .when(Boolean(more.model) && !isSignage, (el) =>
                    el.child(
                        div()
                            .flex_none()
                            .text_size(SIZE.label)
                            .text_color(t.dim)
                            .child((more.model ?? []).join(' ')),
                    ),
                )
                .when(
                    Boolean(more.model) && isSignage && Boolean(model),
                    (el) => el.child(modelPill(t, model ?? '', effort)),
                )
                .when(!hasWaitLine && hot !== null, (el) =>
                    el.child(hot?.() ?? ''),
                ),
        );
    // plain runs, a fleet name bold (W41), one line, clipped: a row is clicked and dragged, never selected, so no text
    // view and no I-beam here (dima, 18:34 and 18:51)
    const waitLine = () =>
        h_flex()
            .h(18)
            .gap(6)
            .items_center()
            .font_family(sans())
            .text_size(SIZE.small)
            .text_color(t.dim)
            .child(
                h_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(3)
                    .items_center()
                    .overflow_hidden()
                    .whitespace_nowrap()
                    // «needs you» lights only on claude code's own permission question: the blocked dot (FRM-591 C)
                    .when(state === 'blocked', (el) =>
                        el.child(
                            div()
                                .flex_none()
                                .px(7)
                                .h(18)
                                .flex()
                                .items_center()
                                .rounded_full()
                                .bg(t.blocked)
                                .text_color(t.solid_foreground)
                                .font_semibold()
                                .child('needs you'),
                        ),
                    )
                    .when(Boolean(more.wait), (el) =>
                        el
                            .child(
                                div()
                                    .flex_none()
                                    .text_size(SIZE.small)
                                    .child('🔭'),
                            )
                            .children(
                                waitRuns(more.wait ?? '').map((run) =>
                                    div()
                                        .flex_none()
                                        .when(run.isBold, (b) =>
                                            b.font_semibold(),
                                        )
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
                        .text_size(SIZE.label)
                        .when(isSignage, (d) =>
                            d
                                .font_semibold()
                                .text_color(stateColor(t, state))
                                .child((more.idle ?? '').toUpperCase()),
                        )
                        .when(!isSignage, (d) => d.child(more.idle ?? '')),
                ),
            )
            .when(hot !== null, (el) => el.child(hot?.() ?? ''));
    return (el) =>
        el
            .when(isSignage, (row) =>
                row.child(
                    div()
                        .w(state === 'idle' ? 2 : 4)
                        .h_full()
                        .flex_none()
                        .rounded(2)
                        .bg(stateColor(t, state))
                        .when(state === 'working', (bar) =>
                            bar.loop('opacity', {
                                from: 0.35,
                                period: 2000,
                                to: 1,
                            }),
                        ),
                ),
            )
            .child(
                v_flex()
                    .flex_1()
                    .min_w(0)
                    .justify_center()
                    .gap(3)
                    .child(nameLine())
                    .when(hasWaitLine, (col) => col.child(waitLine()))
                    .when(foot !== null, (col) => col.child(foot?.() ?? '')),
            );
}

/** a state's colour: working blue, waiting on him green, blocked orange, idle dim, as the dot's @param {Record<string, any>} t
 * @param {string} state */
export const stateColor = (t, state) =>
    (state === 'waiting' ? t.done : t[state]) ?? t.dim;

/** a mini row's height: one line (FRM-591 C) */
export const MINI_HEIGHT = 28;

/**
 * a mini row (FRM-591 C, dima's «rows: mini»): the strip, the name cut, the idle time, a short context bar and its number
 * @param {{ t: Record<string, any>, name: string, isQuiet: boolean, state: string, idle: string | null,
 *   context: number | null }} row
 * @returns {(el: NativeElement) => NativeElement}
 */
export function miniBody({ t, name, isQuiet, state, idle, context }) {
    return (el) =>
        el
            .child(
                div()
                    .w(state === 'idle' ? 2 : 4)
                    .h(18)
                    .flex_none()
                    .rounded(2)
                    .bg(stateColor(t, state)),
            )
            .child(
                div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_size(SIZE.main)
                    .font_family(sans())
                    .font_semibold()
                    .text_color(isQuiet ? t.muted : t.foreground)
                    .child(name),
            )
            .when(Boolean(idle), (row) =>
                row.child(
                    div()
                        .flex_none()
                        .text_size(SIZE.label)
                        .text_color(t.dim)
                        .child(idle ?? ''),
                ),
            )
            .when(context !== null, (row) =>
                row.child(
                    h_flex()
                        .flex_none()
                        .w(86)
                        .child(contextBar(t, context ?? 0)),
                ),
            );
}
