// whole looks, small: can herdr draw the kinds dima likes? each card answers yes, or yes with its limit. the colours are
// each look's own, never the theme's, so a sample reads the same in his light and dark layouts
import { h_flex, v_flex } from 'gpui-base';
import { PathBuilder, div, image } from 'gpui-kit';

import { SIZE } from './look.js';

/** @typedef {import('gpui-kit').Color} Color */

/** @type {[string, string][]} */
const THREADS = [
    ['clio', '2m'],
    ['herdr codie', '<1m'],
    ['crow', '1h'],
];

/** rounded see-through cards on one gap, over a picture @param {string} picture @param {string} caption */
const glass = (picture, caption) => {
    const card = () =>
        v_flex()
            .p(10)
            .gap(6)
            .rounded(10)
            .bg('#1d2233b0')
            .border_1()
            .border_color('#ffffff2e');
    return div()
        .relative()
        .w(360)
        .h(202)
        .child(
            image(`mods/x-herdr-playground/${picture}`).size_full().rounded(12),
        )
        .child(
            h_flex()
                .absolute()
                .top(0)
                .left(0)
                .size_full()
                .p(10)
                .gap(10)
                .items_stretch()
                .text_size(SIZE.secondary)
                .text_color('#f1f3f8')
                .child(
                    card()
                        .w(140)
                        .flex_none()
                        .child(div().text_color('#c3c8d6').child('Agents'))
                        .children(
                            THREADS.map(([name, time], i) =>
                                h_flex()
                                    .h(26)
                                    .px(6)
                                    .rounded(6)
                                    .items_center()
                                    .justify_between()
                                    .when(i === 1, (el) => el.bg('#ffffff2e'))
                                    .child(name)
                                    .child(
                                        div()
                                            .text_size(SIZE.small)
                                            .text_color('#c3c8d6')
                                            .child(time),
                                    ),
                            ),
                        ),
                )
                .child(
                    card()
                        .flex_1()
                        .min_w(0)
                        .child(div().font_semibold().child('Claude Code'))
                        .child(div().h(1).bg('#ffffff2e'))
                        .child(div().child(caption)),
                ),
        );
};

const INK = '#12161c';
const PAPER = '#f2f1ec';
const ORANGE = '#ff8a00';

/** a light frame, ink number badges, a state bar at a row's edge, one orange */
const aperture = () => {
    /** @param {string} number @param {string} name @param {string} state @param {Color} color @param {boolean} isShown */
    const row = (number, name, state, color, isShown) =>
        h_flex()
            .h(44)
            .items_center()
            .gap(10)
            .pr(12)
            .when(isShown, (el) => el.bg('#ffffff'))
            .child(div().w(3).h_full().bg(color))
            .child(
                div()
                    .w(26)
                    .h(26)
                    .flex()
                    .items_center()
                    .justify_center()
                    .bg(isShown ? INK : '#dddcd5')
                    .text_color(isShown ? '#ffffff' : INK)
                    .font_bold()
                    .child(number),
            )
            .child(div().flex_1().font_semibold().child(name))
            .child(
                div()
                    .text_size(SIZE.small)
                    .font_semibold()
                    .text_color('#55585c')
                    .child(state),
            );
    return v_flex()
        .w(346)
        .font_family('Barlow')
        .bg(PAPER)
        .text_color(INK)
        .text_size(SIZE.main)
        .border_1()
        .border_color('#cfcec7')
        .child(
            h_flex()
                .h(40)
                .px(12)
                .gap(8)
                .items_center()
                .border_b(2)
                .border_color(ORANGE)
                .child(div().font_bold().child('TEST SUBJECTS'))
                .child(
                    div()
                        .px(5)
                        .bg(INK)
                        .text_color('#ffffff')
                        .text_size(SIZE.small)
                        .font_bold()
                        .child('03'),
                ),
        )
        .child(row('01', 'clio', 'TESTING', ORANGE, true))
        .child(row('02', 'herdr codie', 'COMPLETE', '#7fb93c', false))
        .child(row('03', 'crow', 'STANDING BY', '#9a9ca0', false))
        .child(
            div()
                .p(12)
                .bg(INK)
                .text_color('#e8eaed')
                .text_size(SIZE.secondary)
                .child('Test 01 complete. You performed adequately.'),
        );
};

/** square edges, hairlines, columns that truly align */
const hairlines = () => {
    const line = '#3a3d42';
    /** @param {string[]} cells @param {Color} color @param {Color | null} tag */
    const row = (cells, color, tag) =>
        h_flex()
            .h(34)
            .items_center()
            .border_b_1()
            .border_color(line)
            .text_color(color)
            .children(
                cells.map((cell, i) =>
                    div()
                        .w([48, 146, 52, 98][i] ?? 56)
                        .px(10)
                        .flex()
                        .when(i === 2, (el) => el.justify_end())
                        .child(
                            tag && i === 3
                                ? div()
                                      .px(6)
                                      .border_1()
                                      .border_color(tag)
                                      .text_color(tag)
                                      .text_size(SIZE.small)
                                      .child(cell)
                                : cell,
                        ),
                ),
            );
    return v_flex()
        .w(346)
        .bg('#17191c')
        .border_1()
        .border_color(line)
        .font_family('Geist Mono')
        .text_size(SIZE.secondary)
        .child(row(['ID', 'THREAD', 'CTX', 'STATUS'], '#d3b06a', null))
        .child(row(['01', 'clio', '61', 'ACTIVE'], '#d9dbde', '#7cc38a'))
        .child(row(['02', 'herdr codie', '12', 'ACTIVE'], '#d9dbde', '#7cc38a'))
        .child(row(['03', 'crow', '23', 'HOLDING'], '#d9dbde', '#e07a72'));
};

/** one frame bent round a corner, wide on the side and thin on top, as no box can be */
const freeShape = () =>
    div()
        .relative()
        .w(346)
        .h(200)
        .bg('#000000')
        .font_family('Barlow')
        .font_bold()
        .text_size(SIZE.main)
        .child(
            window
                .paint_path(
                    PathBuilder.fill()
                        .move_to(0, 60)
                        .arc_to(60, 60, 0, false, true, 60, 0)
                        .line_to(236, 0)
                        .line_to(236, 22)
                        .line_to(144, 22)
                        .arc_to(28, 28, 0, false, false, 116, 50)
                        .line_to(116, 112)
                        .line_to(0, 112)
                        .close()
                        .build(),
                    '#ff9c00',
                )
                .absolute()
                .top(0)
                .left(0)
                .size_full(),
        )
        .child(div().absolute().top(0).left(242).w(60).h(22).bg('#cc99cc'))
        .child(
            div()
                .absolute()
                .top(0)
                .left(308)
                .w(38)
                .h(22)
                .rounded_r(11)
                .bg('#99ccff'),
        )
        .child(
            div()
                .absolute()
                .top(84)
                .left(0)
                .w(108)
                .flex()
                .justify_end()
                .text_color('#000000')
                .child('BRIDGE'),
        )
        .child(div().absolute().top(118).left(0).w(116).h(82).bg('#666688'))
        .child(
            h_flex()
                .absolute()
                .top(44)
                .left(140)
                .gap(6)
                .text_color('#000000')
                .child(
                    div().px(12).py(4).rounded_full().bg('#ff9c00').child('01'),
                )
                .child(
                    div().px(12).py(4).rounded_full().bg('#9999ff').child('02'),
                ),
        )
        .child(
            window
                .paint_path(
                    PathBuilder.stroke(2)
                        .move_to('0%', '50%')
                        .cubic_bezier_to(
                            '50%',
                            '50%',
                            '20%',
                            '-40%',
                            '30%',
                            '140%',
                        )
                        .cubic_bezier_to(
                            '100%',
                            '50%',
                            '70%',
                            '-40%',
                            '80%',
                            '140%',
                        )
                        .build(),
                    '#99ccff',
                )
                .absolute()
                .top(100)
                .left(140)
                .w(186)
                .h(80),
        );

export function createLooks() {
    return {
        id: 'looks',
        parts: () => [
            {
                isWide: true,
                live: [
                    glass('soft.svg', 'a soft picture: reads as glass'),
                    glass(
                        'picture.svg',
                        'a sharp picture: its lines show through',
                    ),
                ],
                name: 'Glass',
                what: 'yes, with one limit: a card is see-through but never blurs what is under it, so the picture itself must be soft. the desktop behind the whole window can be blurred',
            },
            {
                live: [aperture()],
                name: 'Aperture panel',
                what: 'yes: a light frame, ink badges, a state bar at the edge, one orange',
            },
            {
                live: [hairlines()],
                name: 'Hairline table',
                what: 'yes: square edges, one-pixel lines, columns that align; each column’s width is set by us',
            },
            {
                live: [freeShape()],
                name: 'Free shape',
                what: 'yes, with one limit: any outline can be drawn, as freely as LCARS, but a drawn shape holds nothing; words and buttons are laid over it',
            },
        ],
        title: 'Looks',
    };
}
