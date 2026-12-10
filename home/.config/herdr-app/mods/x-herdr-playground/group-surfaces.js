// colours and surfaces: what a box can be filled, edged, rounded and lifted with
import { v_flex } from 'gpui-base';
import { Background, PathBuilder, div, image } from 'gpui-kit';

import { SIZE } from './look.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').NativeElement} NativeElement */

const COLOURS = /** @type {const} */ ([
    'background',
    'canvas',
    'chrome',
    'surface',
    'raised',
    'hover',
    'selected',
    'border',
    'input',
    'foreground',
    'muted',
    'dim',
    'accent',
    'solid',
    'working',
    'blocked',
    'idle',
    'ansi1',
    'ansi2',
    'ansi3',
    'ansi4',
    'ansi5',
    'ansi6',
]);

const whole = () =>
    PathBuilder.fill()
        .move_to('0%', '0%')
        .line_to('100%', '0%')
        .line_to('100%', '100%')
        .line_to('0%', '100%')
        .close()
        .build();

const box = () => div().w(72).h(56).flex_none();

/** a box filled with a drawn background: herdr fills a box itself with one plain colour only @param {import('gpui-kit').Background} fill */
const filled = (fill) =>
    box()
        .relative()
        .child(
            window
                .paint_path(whole(), fill)
                .absolute()
                .top(0)
                .left(0)
                .size_full(),
        );

/** @param {Theme} t @param {NativeElement} el @param {string} name */
const named = (t, el, name) =>
    v_flex()
        .gap(4)
        .child(el)
        .child(div().text_size(SIZE.small).text_color(t.muted).child(name));

export function createSurfaces() {
    return {
        id: 'surfaces',
        /** @param {Theme} t */
        parts: (t) => [
            {
                isWide: true,
                live: COLOURS.map((name) =>
                    named(
                        t,
                        div()
                            .w(84)
                            .h(40)
                            .rounded(4)
                            .border_1()
                            .border_color(t.border)
                            .bg(t[name]),
                        name,
                    ),
                ),
                name: 'Theme colours',
                what: 'the names every panel takes its colours from; a new look changes them in one place',
            },
            {
                live: [
                    named(
                        t,
                        filled(
                            Background.linear_gradient(90, t.accent, t.ansi5),
                        ),
                        'across',
                    ),
                    named(
                        t,
                        filled(
                            Background.linear_gradient(180, t.ansi4, t.ansi6),
                        ),
                        'down',
                    ),
                ],
                name: 'Gradient',
                what: 'two colours in a straight line, any angle; square corners',
            },
            {
                live: [
                    named(
                        t,
                        filled(Background.pattern_slash(t.accent, 4, 8)),
                        'stripes',
                    ),
                    named(
                        t,
                        filled(Background.checkerboard(t.dim, 8)),
                        'squares',
                    ),
                ],
                name: 'Pattern',
                what: 'stripes or a checkerboard, in one colour',
            },
            {
                live: [0, 4, 12, 32].map((r) =>
                    named(
                        t,
                        div()
                            .w(64)
                            .h(64)
                            .rounded(r)
                            .bg(t.selected)
                            .border_1()
                            .border_color(t.input),
                        String(r),
                    ),
                ),
                name: 'Corners',
                what: 'any radius, each corner on its own if needed',
            },
            {
                live: [
                    named(
                        t,
                        box().border_1().border_color(t.foreground),
                        'thin',
                    ),
                    named(t, box().border(3).border_color(t.accent), 'thick'),
                    named(
                        t,
                        box().border_1().border_dashed().border_color(t.input),
                        'dashed',
                    ),
                    named(t, box().border_l(3).border_color(t.ansi2), 'a side'),
                ],
                name: 'Border',
                what: 'any width and colour, dashed, or some sides only',
            },
            {
                live: [
                    named(
                        t,
                        box().rounded(6).bg(t.raised).shadow_sm(),
                        'small',
                    ),
                    named(
                        t,
                        box().rounded(6).bg(t.raised).shadow_md(),
                        'medium',
                    ),
                    named(
                        t,
                        box().rounded(6).bg(t.raised).shadow_xl(),
                        'large',
                    ),
                ],
                name: 'Shadow',
                what: 'seven ready sizes; its colour and place are fixed',
            },
            {
                live: [1, 0.6, 0.3].map((o) =>
                    named(
                        t,
                        box().rounded(6).bg(t.accent).opacity(o),
                        `${o * 100} %`,
                    ),
                ),
                name: 'See-through',
                what: 'a whole part fades, its words too',
            },
            {
                live: [
                    div()
                        .relative()
                        .w(220)
                        .h(124)
                        .child(
                            image('mods/x-herdr-playground/picture.svg')
                                .size_full()
                                .rounded(8),
                        )
                        .child(
                            div()
                                .absolute()
                                .bottom(8)
                                .left(8)
                                .px(8)
                                .rounded(4)
                                .bg('#000000aa')
                                .text_color('#ffffff')
                                .text_size(SIZE.secondary)
                                .child('words over a picture'),
                        ),
                ],
                name: 'Picture behind',
                what: 'a picture as a surface, anything laid over it; the picture takes the round corners itself',
            },
        ],
        title: 'Colours and surfaces',
    };
}
