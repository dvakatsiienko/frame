// charts and meters: herdr has no chart of its own, each is made of boxes or drawn lines
import {
    Progress,
    ProgressIndicator,
    ProgressTrack,
    h_flex,
    v_flex,
} from 'gpui-base';
import { PathBuilder, div } from 'gpui-kit';

import { SIZE, bar } from './look.js';
import { tint } from './tint.js';

/** @typedef {import('./deck-types.js').Theme} Theme */

const DAYS = [
    ['Mon', 42],
    ['Tue', 68],
    ['Wed', 55],
    ['Thu', 90],
    ['Fri', 73],
    ['Sat', 20],
    ['Sun', 31],
];
const LINE = [30, 44, 38, 62, 58, 80, 71, 92];

/** @param {number} i @returns {`${number}%`} */
const acrossAt = (i) => `${(i / (LINE.length - 1)) * 100}%`;
/** @param {number} value @returns {`${number}%`} */
const downAt = (value) => `${100 - value}%`;

/** the line's points joined to a path @param {ReturnType<typeof PathBuilder.fill>} path */
const along = (path) =>
    LINE.slice(1).reduce(
        (p, value, i) => p.line_to(acrossAt(i + 1), downAt(value)),
        path.move_to(acrossAt(0), downAt(LINE[0] ?? 0)),
    );

export function createCharts() {
    return {
        id: 'charts',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: [
                    Progress.new('progress')
                        .value(64)
                        .w_full()
                        .child(
                            ProgressTrack.new()
                                .w_full()
                                .h(8)
                                .rounded(4)
                                .bg(t.border)
                                .child(
                                    ProgressIndicator.new()
                                        .w('64%')
                                        .h(8)
                                        .rounded(4)
                                        .bg(t.accent),
                                ),
                        ),
                ],
                name: 'Progress bar',
                what: 'how far a thing is, 64 % here',
            },
            {
                live: [
                    v_flex()
                        .w_full()
                        .gap(8)
                        .children(
                            /** @type {[string, number, `#${string}`][]} */ ([
                                ['limit', 27, t.ansi2],
                                ['week', 54, t.ansi3],
                                ['context', 88, t.ansi1],
                            ]).map(([name, pct, color]) =>
                                h_flex()
                                    .gap(8)
                                    .items_center()
                                    .text_size(SIZE.secondary)
                                    .child(div().w(60).child(name))
                                    .child(bar(t, pct, '60%', color))
                                    .child(div().child(`${pct}%`)),
                            ),
                        ),
                ],
                name: 'Meter',
                what: 'a thin bar whose colour says how close the limit is',
            },
            {
                live: [
                    h_flex()
                        .items_end()
                        .gap(8)
                        .children(
                            DAYS.map(([day, n]) =>
                                v_flex()
                                    .items_center()
                                    .gap(4)
                                    .child(
                                        div()
                                            .id(`day-${day}`)
                                            .w(28)
                                            .h(Number(n))
                                            .rounded_t(3)
                                            .bg(t.accent)
                                            .hover((s) => s.opacity(0.7))
                                            .tooltip(`${day}: ${n}`),
                                    )
                                    .child(
                                        div()
                                            .text_size(SIZE.small)
                                            .text_color(t.muted)
                                            .child(String(day)),
                                    ),
                            ),
                        ),
                ],
                name: 'Bar chart',
                what: 'boxes of different heights; a bar answers the pointer with its number',
            },
            {
                live: [
                    div()
                        .relative()
                        .w(320)
                        .h(110)
                        .border_b_1()
                        .border_l_1()
                        .border_color(t.border)
                        .child(
                            window
                                .paint_path(
                                    along(PathBuilder.fill())
                                        .line_to('100%', '100%')
                                        .line_to('0%', '100%')
                                        .close()
                                        .build(),
                                    tint(t.ansi4, '33'),
                                )
                                .absolute()
                                .top(0)
                                .left(0)
                                .size_full(),
                        )
                        .child(
                            window
                                .paint_path(
                                    along(PathBuilder.stroke(2)).build(),
                                    t.ansi4,
                                )
                                .absolute()
                                .top(0)
                                .left(0)
                                .size_full(),
                        ),
                ],
                name: 'Line and area chart',
                what: 'a drawn line, the area under it filled',
            },
            {
                live: [
                    window
                        .paint_path(
                            PathBuilder.stroke(10)
                                .move_to('50%', '10%')
                                .arc_to(
                                    '40%',
                                    '40%',
                                    0,
                                    true,
                                    true,
                                    '10%',
                                    '50%',
                                )
                                .build(),
                            t.ansi2,
                        )
                        .w(84)
                        .h(84),
                    div().text_size(SIZE.main).child('75%'),
                ],
                name: 'Ring',
                what: 'a drawn arc, for a share of a whole',
            },
            {
                live: Array.from({ length: 28 }, (_, i) =>
                    div()
                        .w(18)
                        .h(18)
                        .rounded(3)
                        .bg(
                            tint(
                                t.ansi2,
                                ['22', '55', '99', 'ff'][(i * 7) % 4] ?? '22',
                            ),
                        ),
                ),
                name: 'Heat squares',
                what: 'one small square a day, the stronger the more',
            },
        ],
        title: 'Charts and meters',
    };
}
