// a thread row's content (8 Dec): the name's line carries the model, the meter and the dot; the wait gets a line of its
// own, so it is never cut by the columns, its time and keep hot at that line's right end (dima, 23:32)

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { waitRuns } from './details.js';
import { contextBar } from './meter.js';
import { cornerStrip, modelPill, stateColor, stateStrip } from './parts.js';
import { SIZE, sans } from './ui-type.js';

/** @typedef {import('gpui-kit').NativeElement} NativeElement */

/** what a row's second line says when the thread names no wait @type {Record<string, string>} */
const STATE_WORDS = {
    // dima's pick, 15 Dec: the moon beside working's 🎣
    idle: '🌘 idle',
    unread: 'not read yet',
    waiting: '🔭 waiting',
    working: '🎣 working',
};

/** the row's height: two lines with the wait line on, half again taller than the old one-line row (8 Dec)
 * @param {boolean} hasWaitLine @param {boolean} hasFoot */
export const rowHeightOf = (hasWaitLine, hasFoot = false) =>
    39 + (hasWaitLine ? 22 : 0) + (hasFoot ? 18 : 0);

/**
 * @param {{
 *   t: Record<string, any>,
 *   name: string,
 *   isQuiet: boolean,
 *   more: { idle: string | null, wait: string | null },
 *   hasWaitLine: boolean,
 *   state: string,
 *   model: string | null,
 *   effort: string | null,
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
    model,
    effort,
    hot,
    tail,
    foot = null,
}) {
    // «needs you» lights only on claude code's own permission question: the blocked dot (FRM-591 C); it sits on the wait
    // line, or on the name line when that is off. T7: an orange pill with ink words
    const needsYou = () =>
        div()
            .flex_none()
            .px(6)
            .h(20)
            .flex()
            .items_center()
            .rounded(10)
            .bg(t.needs_you ?? t.blocked)
            .border_1()
            .border_color(t.blocked)
            .text_size(SIZE.label + 1)
            .font_family(sans())
            .font_semibold()
            .text_color(t.foreground)
            .child('needs you');
    const time = () =>
        div()
            .flex_none()
            .text_size(SIZE.small)
            .text_color(t.dim)
            // the state is said on the left: the time alone, «idle 25m» → «25m»
            .child((more.idle ?? '').replace(/^[a-z]+ /, ''));
    const nameLine = () =>
        tail(
            h_flex()
                .h(24)
                .gap(8)
                .items_center()
                .child(
                    div()
                        // herdr sets a line 1 px higher than the browser T7 is drawn in: the margin centres it 1 px lower
                        .mt(2)
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .text_size(SIZE.main - 1)
                        .font_family(sans())
                        .font_semibold()
                        .text_color(isQuiet ? t.muted : t.foreground)
                        .child(name),
                )
                .when(!hasWaitLine && state === 'blocked', (el) =>
                    el.child(needsYou()),
                )
                .when(!hasWaitLine && Boolean(more.idle), (el) =>
                    el.child(time()),
                )
                .when(Boolean(model), (el) =>
                    el.child(modelPill(t, model ?? '', effort)),
                )
                .when(hot !== null, (el) => el.child(hot?.() ?? '')),
        );
    // plain runs, a fleet name bold (W41), one line, clipped: a row is clicked and dragged, never selected, so no text
    // view and no I-beam here (dima, 18:34 and 18:51); a wait leads with 🔭 and idle with 🌘, his picks over T7's plain words
    const waitLine = () =>
        h_flex()
            .h(20)
            // 1 px lower, as the name: herdr sets text 1 px higher than T7's browser
            .pt(2)
            .gap(8)
            .items_center()
            .font_family(sans())
            .text_size(SIZE.secondary)
            .text_color(state === 'blocked' ? t.foreground : t.dim)
            .child(
                h_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(8)
                    .items_center()
                    .overflow_hidden()
                    .whitespace_nowrap()
                    .when(state === 'blocked', (el) => el.child(needsYou()))
                    .child(
                        h_flex()
                            .flex_1()
                            .min_w(0)
                            .gap(3)
                            .items_center()
                            .overflow_hidden()
                            .when(state === 'blocked', (w) => w.font_semibold())
                            .when(Boolean(more.wait), (w) =>
                                w.children(
                                    waitRuns(more.wait ?? '').map((run) =>
                                        div()
                                            .flex_none()
                                            .when(run.isBold, (b) =>
                                                b
                                                    .font_semibold()
                                                    .text_color(t.foreground),
                                            )
                                            .child(run.text),
                                    ),
                                ),
                            )
                            .when(
                                !more.wait && Boolean(STATE_WORDS[state]),
                                (w) => w.child(STATE_WORDS[state] ?? ''),
                            ),
                    ),
            )
            .when(Boolean(more.idle), (el) => el.child(time()));
    return (el) =>
        el
            .relative()
            .overflow_hidden()
            .child(
                div()
                    .absolute()
                    .left('0px')
                    .top('0px')
                    .child(
                        cornerStrip(
                            t,
                            state,
                            rowHeightOf(hasWaitLine, foot !== null),
                            8,
                        ),
                    ),
            )
            .child(
                v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(2)
                    .child(nameLine())
                    .when(hasWaitLine, (col) => col.child(waitLine()))
                    .when(foot !== null, (col) =>
                        col.child(
                            div()
                                .mt(2)
                                .child(foot?.() ?? ''),
                        ),
                    ),
            );
}

// «rows: auto» folds to mini past this many threads: about what whole rows fill in his antenna column
export const AUTO_FOLD_AT = 8;

/**
 * whether a thread draws as a mini row: «mini» always, «auto» past AUTO_FOLD_AT threads, «whole» never; a thread that
 * needs him keeps its whole row
 * @param {unknown} rows the «rows» knob @param {number} threadCount @param {string | undefined} dot
 */
export const isMiniRow = (rows, threadCount, dot) =>
    dot !== 'blocked' &&
    (rows === 'mini' || (rows === 'auto' && threadCount > AUTO_FOLD_AT));

/** a mini row's height: one line (FRM-591 C) */
export const MINI_HEIGHT = 28;

/**
 * a mini row (FRM-591 C, dima's «rows: mini»): the strip, the name cut, the idle time, a short context bar and its number
 * @param {{ t: Record<string, any>, name: string, isQuiet: boolean, state: string, idle: string | null,
 *   context: number | null, wind: import('./wind-lines.js').Wind }} row
 * @returns {(el: NativeElement) => NativeElement}
 */
export function miniBody({ t, name, isQuiet, state, idle, context, wind }) {
    return (el) =>
        el
            .child(stateStrip(t, state, { height: 18 }))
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
                        .child(contextBar(t, context ?? 0, wind)),
                ),
            );
}
