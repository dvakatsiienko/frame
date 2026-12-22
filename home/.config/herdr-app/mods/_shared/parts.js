// the small parts every herdr block draws the same way (FRM-591 B): the model with its effort as five dots, and a
// hotkey as key caps, a chord joined by «+» (dima, 11 Dec); colours come from theme(), sizes from ui-type
import { h_flex, v_flex } from 'gpui-base';
import { PathBuilder, div } from 'gpui-kit';
import { keys } from 'herdr';

import { SIZE, sans } from './ui-type.js';

const EFFORT_STEPS = ['low', 'medium', 'high', 'xhigh', 'max'];

/**
 * the model's name and five ink dots filled to its effort, one width at every level
 * @param {Record<string, any>} t @param {string} model @param {string | null} effort
 */
export function modelPill(t, model, effort) {
    const level = effort ? EFFORT_STEPS.indexOf(effort) + 1 : 0;
    return (
        h_flex()
            .flex_none()
            // T7: 22 px, 8 in, 6 between the name and the dots, an ink 16 % edge on white at 72 % (dark: at 8 %), 12 px muted words
            .h(22)
            .px(8)
            .gap(6)
            .items_center()
            .rounded(11)
            .border_1()
            .border_color(t.model_pill_edge ?? `${t.foreground}29`)
            .bg(t.model_pill ?? t.surface)
            .font_family(sans())
            .text_size(SIZE.small)
            .text_color(t.muted)
            .tooltip(effort ? `${model}, ${effort} effort` : model)
            .child(model)
            .when(level > 0, (pill) => pill.child(effortDots(t, effort)))
    );
}

/**
 * the effort as five ink dots, filled to its level: the antenna's model pill and the quill's picker (T7, T11)
 * @param {Record<string, any>} t @param {string | null} effort
 */
export function effortDots(t, effort) {
    const level = effort ? EFFORT_STEPS.indexOf(effort) + 1 : 0;
    return h_flex()
        .flex_none()
        .gap(2.5)
        .items_center()
        .children(
            EFFORT_STEPS.map((_, i) =>
                div()
                    .size(5)
                    .rounded_full()
                    .bg(
                        i < level
                            ? t.foreground
                            : /** @type {import('gpui-kit').Color} */ (
                                  `${t.foreground}33`
                              ),
                    ),
            ),
        );
}

// a small pop-up's head, no board draws it (dima, 15 Dec 16:42: «the heading for settings should be bold at least and
// slightly bigger … separated from the actual settings content, maybe by a line»): 14 px semibold ink over the rows'
// 13, then an ink 12 % line across the whole pop-up, as the panels' heads end. it takes this many px
export const POPUP_HEAD_HEIGHT = 39;

/**
 * @param {Record<string, any>} t @param {string} title
 * @param {import('gpui-kit').Element} [trailing] a small action at its right end (the chat look's «reset»)
 */
export function popupHead(t, title, trailing) {
    return div()
        .flex_none()
        .child(
            h_flex()
                .h(34)
                .px(10)
                .pt(2)
                .items_center()
                .justify_between()
                .child(
                    div()
                        .text_size(SIZE.secondary + 1)
                        .line_height('20px')
                        .font_semibold()
                        .text_color(t.foreground)
                        .child(title),
                )
                .when(Boolean(trailing), (el) =>
                    trailing ? el.child(trailing) : el,
                ),
        )
        .child(
            div()
                .h(1)
                .mx(-6)
                .mb(4)
                .bg(
                    /** @type {import('gpui-kit').Color} */ (
                        `${t.foreground}1f`
                    ),
                ),
        );
}

/**
 * a word button at a pop-up head's end («reset»): muted, inked and tinted 6 % under the pointer (T20)
 * @param {Record<string, any>} t @param {string} id @param {string} label @param {(cx: any) => void} press
 */
export function popupHeadAction(t, id, label, press) {
    return div()
        .id(id)
        .h(24)
        .px(8)
        .mr(-8)
        .flex()
        .items_center()
        .rounded(6)
        .text_size(SIZE.secondary)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((style) =>
            style
                .bg(
                    /** @type {import('gpui-kit').Color} */ (
                        `${t.foreground}0f`
                    ),
                )
                .text_color(t.foreground),
        )
        .on_click((/** @type {unknown} */ _event, /** @type {any} */ cx) =>
            press(cx),
        )
        .child(label);
}

// in the order the boards draw them: ⌘⇧K, ⌘⌥P
const KEY_SIGNS = [
    ['cmd', '⌘'],
    ['ctrl', '⌃'],
    ['alt', '⌥'],
    ['shift', '⇧'],
];
/** @type {Record<string, string>} */
const KEY_NAMES = {
    down: '↓',
    enter: '⏎',
    escape: 'esc',
    left: '←',
    right: '→',
    up: '↑',
};

/** a chord of keys.json as its caps: `cmd-shift-k` → ⌘ ⇧ K; its key may be a dash too @param {string} chord */
export function chordCaps(chord) {
    const [, held = '', key = ''] =
        /^((?:(?:cmd|ctrl|alt|shift)-)*)(.*)$/.exec(chord) ?? [];
    const parts = held.split('-');
    return [
        ...KEY_SIGNS.flatMap(([name = '', sign = '']) =>
            parts.includes(name) ? [sign] : [],
        ),
        KEY_NAMES[key] ?? (/^(.|f\d+)$/.test(key) ? key.toUpperCase() : key),
    ];
}

/** the caps of the key an action is on now, none for one with no key: he can move any of them @param {string} action */
export function keyHint(action) {
    const bound = keys().find(
        (k) => k.section === 'global' && k.action === action,
    );
    return bound ? chordCaps(bound.keys) : [];
}

/**
 * a hotkey as key caps, as T11 and T15 draw them: an 18 px cap, an ink 30 % edge on white 70 %, 12 px in muted ink; on
 * an ink button a white 50 % edge and white words. a chord's keys joined by «+», a sequence's keys side by side
 * @param {Record<string, any>} t @param {string[]} keys @param {{ isSequence?: boolean, isOnInk?: boolean }} [opts]
 */
export function keyCaps(t, keys, { isSequence = false, isOnInk = false } = {}) {
    const cap = (/** @type {string} */ key) =>
        div()
            .flex_none()
            .min_w(18)
            .h(18)
            .px(4)
            .flex()
            .items_center()
            .justify_center()
            .rounded(5)
            .border_1()
            .border_color(
                /** @type {import('gpui-kit').Color} */ (
                    isOnInk ? `${t.solid_foreground}80` : `${t.foreground}4d`
                ),
            )
            .when(!isOnInk, (el) =>
                el.bg(
                    /** @type {import('gpui-kit').Color} */ (`${t.raised}b3`),
                ),
            )
            .font_family(sans())
            .font_normal()
            .text_size(SIZE.small)
            .line_height('18px')
            .text_color(isOnInk ? t.solid_foreground : t.muted)
            .child(key);
    return h_flex()
        .flex_none()
        .gap(3)
        .items_center()
        .children(
            keys.flatMap((key, i) =>
                i === 0 || isSequence
                    ? [cap(key)]
                    : [
                          div()
                              .text_size(SIZE.label)
                              .text_color(t.dim)
                              .child('+'),
                          cap(key),
                      ],
            ),
        );
}

/**
 * a switch of a few choices as T11's small pop-ups draw it: an ink 6 % track, radius 9, 3 px in; each choice 28 px tall
 * at 12 px, the picked one a white chip in ink, weight 500, lifted by a small shadow (herdr's nearest to the board's
 * 0 1 2 ink 18 %); a press picks it
 * @param {Record<string, any>} t @param {string} id
 * @param {readonly (readonly [string, string])[]} choices value and label, in order
 * @param {string} value the picked one @param {(value: string) => void} pick
 */
export function segmented(t, id, choices, value, pick) {
    return h_flex()
        .flex_1()
        .min_w(0)
        .gap(4)
        .p(3)
        .rounded(9)
        .bg(/** @type {import('gpui-kit').Color} */ (`${t.foreground}0f`))
        .children(
            choices.map(([choice, label]) =>
                div()
                    .id(`${id}-${choice}`)
                    .flex_auto()
                    .h(28)
                    .px(10)
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(6)
                    .text_size(SIZE.small)
                    .cursor_pointer()
                    .when(choice === value, (el) =>
                        el
                            .bg(t.popover)
                            .text_color(t.foreground)
                            .font_weight(500)
                            .shadow_sm(),
                    )
                    .when(choice !== value, (el) =>
                        el
                            .text_color(t.muted ?? t.dim)
                            .hover((st) => st.text_color(t.foreground)),
                    )
                    .on_click(() => pick(choice))
                    .child(label),
            ),
        );
}

/** @typedef {(cx: any) => void} Press a press, handed the click's context */

// a number stepped by − and +, drawn from T11's switch and T20's bare icon: the switch's track, the two ends T20's 28 px
// tint squares (hover ink 6 %), the value its picked chip
const STEPPER = {
    button: 28,
    buttonRadius: 6,
    gap: 4,
    inset: 3,
    radius: 9,
    textSize: SIZE.small,
    valueMin: 56,
};

/**
 * @param {Record<string, any>} t @param {string} id
 * @param {{ word: string, isLifted: boolean, less: Press | null, more: Press | null,
 *   tips: [string, string], valueTip: string, valuePress?: Press }} s
 *   `less` or `more` null: that end holds, drawn dim; `isLifted`: the value is set, drawn as the picked chip
 */
export function stepper(t, id, s) {
    /** @param {string} end @param {string} label @param {string} tip @param {Press | null} press */
    const end = (end, label, tip, press) =>
        div()
            .id(`${id}-${end}`)
            .size(STEPPER.button)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(STEPPER.buttonRadius)
            .text_size(SIZE.secondary)
            .text_color(press ? t.foreground : t.dim)
            .tooltip(tip)
            .when(Boolean(press), (el) =>
                el
                    .cursor_pointer()
                    .hover((st) =>
                        st.bg(
                            /** @type {import('gpui-kit').Color} */ (
                                `${t.foreground}0f`
                            ),
                        ),
                    )
                    .on_click(
                        (/** @type {any} */ _e, /** @type {any} */ cx) => {
                            cx.stop_propagation();
                            press?.(cx);
                        },
                    ),
            )
            .child(label);
    return h_flex()
        .flex_none()
        .gap(STEPPER.gap)
        .p(STEPPER.inset)
        .items_center()
        .rounded(STEPPER.radius)
        .bg(/** @type {import('gpui-kit').Color} */ (`${t.foreground}0f`))
        .child(end('less', '−', s.tips[0], s.less))
        .child(
            div()
                .id(`${id}-value`)
                .h(STEPPER.button)
                .min_w(STEPPER.valueMin)
                .px(10)
                .flex()
                .items_center()
                .justify_center()
                .rounded(STEPPER.buttonRadius)
                .text_size(STEPPER.textSize)
                .whitespace_nowrap()
                .when(s.isLifted, (el) =>
                    el
                        .bg(t.popover)
                        .text_color(t.foreground)
                        .font_weight(500)
                        .shadow_sm(),
                )
                .when(!s.isLifted, (el) => el.text_color(t.muted ?? t.dim))
                .tooltip(s.valueTip)
                .when(Boolean(s.valuePress), (el) =>
                    el
                        .cursor_pointer()
                        .on_click(
                            (/** @type {any} */ _e, /** @type {any} */ cx) => {
                                cx.stop_propagation();
                                s.valuePress?.(cx);
                            },
                        ),
                )
                .child(s.word),
        )
        .child(end('more', '+', s.tips[1], s.more));
}

/**
 * «needs you», as T7 draws it: an orange pill, 20 px, its edge the strip's orange, semibold ink 12 px; it lights only on
 * claude code's own permission question @param {Record<string, any>} t
 */
export function needsYouPill(t) {
    return div()
        .flex_none()
        .h(20)
        .px(6)
        .flex()
        .items_center()
        .rounded(10)
        .bg(t.needs_you ?? t.blocked)
        .border_1()
        .border_color(t.blocked)
        .font_family(sans())
        .text_size(SIZE.small)
        .font_semibold()
        .text_color(t.needs_you_ink ?? t.foreground)
        .whitespace_nowrap()
        .child('needs you');
}

/** a state's colour: «waiting» takes glide's wait blue, an unknown state reads as idle
 * @param {Record<string, any>} t @param {string | null | undefined} state */
export const stateColor = (t, state) =>
    (state === 'waiting' ? (t.glide_wait ?? t.done) : t[state ?? 'idle']) ??
    t.idle;

/**
 * a thread's state strip at a row's or card's left edge: 4 px in its state colour, a 2 px grey line when it idles,
 * breathing while it works (STYLE.md § shapes)
 * @param {Record<string, any>} t @param {string | null | undefined} state
 * @param {{ height?: import('gpui-kit').Length, isOnSelected?: boolean }} [size] `isOnSelected`: on the selected wash the
 *   idle grey reads 2.6:1 in dark, so it takes the muted words' grey
 */
export function stateStrip(
    t,
    state,
    { height = '100%', isOnSelected = false } = {},
) {
    const isIdle = !state || state === 'idle';
    return (
        div()
            .flex_none()
            .w(isIdle ? 2 : 4)
            .h(height)
            // a full-height strip is square, cut only by its row's or card's corners, as T7 draws it
            .when(height !== '100%', (bar) => bar.rounded(2))
            .bg(
                isIdle
                    ? isOnSelected
                        ? t.muted
                        : `${t.foreground}4d`
                    : stateColor(t, state),
            )
            .when(state === 'working', (bar) =>
                bar.loop('opacity', { from: 0.35, period: 2000, to: 1 }),
            )
    );
}

/**
 * a round corner's curve at each half px across a strip: how far down from the box's top it starts
 * @param {number} width @param {number} radius @returns {[number, number][]}
 */
const cornerCurve = (width, radius) =>
    Array.from({ length: width * 2 + 1 }, (_, i) => {
        const x = i / 2;
        return [
            x,
            radius - Math.sqrt(Math.max(0, radius ** 2 - (radius - x) ** 2)),
        ];
    });

/**
 * `cornerStrip` for a box whose height its words decide: the curve at each end, a plain bar between, placed over the
 * box's left edge
 * @param {Record<string, any>} t @param {string} state @param {number} radius the box's corner inside its border, px
 */
export function stretchedCornerStrip(t, state, radius) {
    const width = 4;
    const color = stateColor(t, state);
    /** @param {boolean} isTop */
    const end = (isTop) => {
        const curve = cornerCurve(width, radius);
        /** @type {[number, number][]} */
        const points = [
            ...curve.map(
                ([x, y]) =>
                    /** @type {[number, number]} */ ([
                        x,
                        isTop ? y : radius - y,
                    ]),
            ),
            [width, isTop ? radius : 0],
            [0, isTop ? radius : 0],
        ];
        return div()
            .flex_none()
            .w(width)
            .h(radius)
            .child(
                globalThis.window
                    .paint_path(
                        PathBuilder.fill().add_polygon(points, true).build(),
                        color,
                    )
                    .size_full(),
            );
    };
    return v_flex()
        .absolute()
        .top(0)
        .bottom(0)
        .left(0)
        .w(width)
        .child(end(true))
        .child(div().flex_1().w(width).bg(color))
        .child(end(false));
}

/**
 * a full-height strip cut by its box's round corners, as T7's strip is clipped by its card or row (overflow hidden):
 * herdr clips a box square, so the strip is painted as the box's own left edge
 * @param {Record<string, any>} t @param {string | null | undefined} state @param {number} height the box's, px
 * @param {number} radius the box's corner, px
 * @param {{ width?: number, breath?: { from: number, period: number } | null }} [opts] wider than a state's own, or
 *   a working strip's breath as its board draws it: none where it stands still
 */
export function cornerStrip(
    t,
    state,
    height,
    radius,
    {
        width = !state || state === 'idle' ? 2 : 4,
        breath = { from: 0.35, period: 2000 },
    } = {},
) {
    const top = cornerCurve(width, radius);
    /** @type {[number, number][]} */
    const points = [
        ...top,
        ...top
            .slice()
            .reverse()
            .map(([x, y]) => /** @type {[number, number]} */ ([x, height - y])),
    ];
    return div()
        .flex_none()
        .w(width)
        .h(height)
        .when(breath !== null && state === 'working', (bar) =>
            bar.loop('opacity', {
                from: breath?.from ?? 0.35,
                period: breath?.period ?? 2000,
                to: 1,
            }),
        )
        .child(
            globalThis.window
                .paint_path(
                    PathBuilder.fill().add_polygon(points, true).build(),
                    stateColor(t, state),
                )
                .size_full(),
        );
}
