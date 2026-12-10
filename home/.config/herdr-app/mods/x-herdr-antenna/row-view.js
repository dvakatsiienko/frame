// a thread row's content (8 Dec): the name's line carries the model, the meter and the dot; the wait gets a line of its
// own, so it is never cut by the columns, its time and keep hot at that line's right end (dima, 23:32)

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { waitRuns } from './details.js';
import { SIZE, sans } from './ui-type.js';

/** @typedef {import('gpui-kit').NativeElement} NativeElement */

/** what a row's second line says when the thread names no wait @type {Record<string, string>} */
const STATE_WORDS = { blocked: '✋ needs your answer', working: '⚙️ working' };

/** the row's height: two lines with the wait line on, half again taller than the old one-line row (8 Dec)
 * @param {boolean} isCompact @param {boolean} hasWaitLine */
export const rowHeightOf = (isCompact, hasWaitLine) =>
    (isCompact ? 34 : 46) + (hasWaitLine ? 26 : 0);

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
            // herdr's UI font ships one face, so bold drew flat in it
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
                        .w(3)
                        .h(hasWaitLine ? 42 : 20)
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
                    .when(hasWaitLine, (col) => col.child(waitLine())),
            );
}

/** a state's colour: working blue, waiting on him green, blocked orange, idle dim, as the dot's @param {Record<string, any>} t
 * @param {string} state */
export const stateColor = (t, state) =>
    (state === 'waiting' ? t.done : t[state]) ?? t.dim;

// an effort level's place on a 5-step meter and its colour, calm green to hot red (dima, 8 Dec)
const EFFORT_STEPS = ['low', 'medium', 'high', 'xhigh', 'max'];
// the theme's own colours, so a palette change reaches the meter too
const EFFORT_COLORS = ['ansi2', 'done', 'ansi3', 'blocked', 'ansi1'];

/** the model as a pill, its effort as five small steps inside it, filled to the level
 * @param {Record<string, any>} t @param {string} model @param {string | null} effort */
export function modelPill(t, model, effort) {
    const level = effort ? EFFORT_STEPS.indexOf(effort) + 1 : 0;
    const color = t[EFFORT_COLORS[Math.max(0, level - 1)]];
    return h_flex()
        .flex_none()
        .h(20)
        .px(8)
        .gap(6)
        .items_center()
        .rounded(10)
        .border_1()
        .border_color(t.border)
        .font_family(sans())
        .text_size(SIZE.label)
        .text_color(t.muted)
        .tooltip(effort ? `${model}, ${effort} effort` : model)
        .child(model)
        .when(level > 0, (pill) =>
            pill.child(
                h_flex()
                    .gap(1.5)
                    .items_end()
                    .children(
                        EFFORT_STEPS.map((_, i) =>
                            div()
                                .w(3)
                                .h(4 + i * 1.5)
                                .rounded(1)
                                .bg(i < level ? color : t.border),
                        ),
                    ),
            ),
        );
}
