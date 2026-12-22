// the press button our mods draw: orbit's tick and replay, the phases' tick, the quill's bell, the quill-mini's join and send,
// the opening screen's two, the blocked card's answers, Stop, a settings note's save, so each looks and acts the same (dima, 26 Nov 17:37: «a reusable button … customizable (styles, size)»). a size and a variant, as a ui
// kit's button has; a locked one stays, still

import { Button } from 'gpui-base';
import { div } from 'gpui-kit';

import { focusBorder } from './focus-ring.js';
import { midturnStrip } from './midturn-strip.js';
import { holdable } from './pitcher-button.js';

/** @typedef {`#${string}`} Color */
/** @typedef {{ accent: Color, border: Color, foreground: Color, hover: Color, solid: Color, solid_foreground: Color, raised: Color, surface?: Color, input?: Color, background?: Color, solid_hover?: Color }} PressTheme */

/**
 * how a size draws: how tall, how wide its sides, how large its words, how round. what a size leaves out is the plain look:
 * an outline on the surface with the theme's border, a primary in semibold, 60 % while locked
 * @typedef {{ h: number | null, px: number, py?: number, radius: number, text: number, gap?: number, line?: number,
 *   w?: { outline: number, primary: number }, edge?: 'input', edgeless?: 'primary' | 'both', faded?: number,
 *   ground?: 'background' | 'raised' | 'none', isWrapped?: boolean, weight?: 'medium' | 'none',
 *   hover?: number | 'solid_hover' | 'none' }} Size
 *   `edgeless` who has no border, `isWrapped` its words may take more lines, `hover` how a primary answers the pointer
 */
const sizes = /** @template {string} K @param {Record<K, Size>} all */ (all) =>
    all;
const SIZES = sizes({
    // a card over the quill asks: its answer, on as many lines as it takes
    answer: {
        edge: 'input',
        faded: 0.4,
        gap: 8,
        ground: 'raised',
        h: 30,
        isWrapped: true,
        line: 20,
        px: 12,
        py: 4,
        radius: 8,
        text: 13,
    },
    // T8's card buttons: a 44 px tick, a 36 px replay, an outline drawn as an edge on no ground
    ask: {
        edge: 'input',
        ground: 'none',
        h: 28,
        px: 0,
        radius: 8,
        text: 11,
        w: { outline: 36, primary: 44 },
    },
    band: {
        edge: 'input',
        gap: 5,
        ground: 'raised',
        h: 28,
        px: 9,
        radius: 8,
        text: 12,
    },
    // the model switch's two words
    choice: {
        edgeless: 'both',
        ground: 'raised',
        h: null,
        hover: 'none',
        isWrapped: true,
        px: 10,
        py: 3,
        radius: 6,
        text: 12,
        weight: 'none',
    },
    md: { h: 28, px: 12, radius: 6, text: 13 },
    note: {
        edge: 'input',
        edgeless: 'primary',
        faded: 0.5,
        ground: 'background',
        h: 24,
        hover: 0.88,
        px: 8,
        radius: 6,
        text: 12,
        weight: 'medium',
    },
    // T10's «+ new thread»
    open: {
        edge: 'input',
        gap: 6,
        ground: 'raised',
        h: 28,
        px: 10,
        radius: 8,
        text: 13,
    },
    // T7's phases tick, 40 × 26
    plan: {
        h: 26,
        px: 0,
        radius: 8,
        text: 11,
        w: { outline: 40, primary: 40 },
    },
    sm: { h: 24, px: 10, radius: 6, text: 12 },
    // T10's «start 🦉 clio»
    start: {
        edgeless: 'both',
        gap: 8,
        h: 32,
        hover: 'solid_hover',
        px: 14,
        radius: 8,
        text: 14,
    },
    terminal: { edgeless: 'both', h: 30, px: 14, radius: 8, text: 13 },
});

/**
 * @param {PressTheme} t
 * @param {{ id: string, label: string, onClick?: (cx: import('gpui-kit').Context) => void, tip?: string, lockedTip?: string,
 *   variant?: 'primary' | 'outline', size?: keyof typeof SIZES, isLocked?: boolean, isFocused?: boolean, name?: string, fadesLocked?: boolean,
 *   hold?: import('./pitcher-button.js').HoldDoor, midturn?: { isStill: boolean } | null,
 *   children?: Array<string | import('gpui-kit').Element>, leavesFocus?: boolean }} it
 *   `tip` none: no tooltip, `name` what a screen reader says when the label is an emoji,
 *   `hold` its press can be held, and then runs the hold, never `onClick`,
 *   `midturn` its thread is in a turn: the blue strip on its left edge, none under a hold's fill,
 *   `children` what it holds in the label's place: an icon, words, key caps,
 *   `leavesFocus` a press moves no keyboard: it is a plain element, so the box he types in keeps it
 */
export function pressButton(
    t,
    {
        children,
        fadesLocked = true,
        hold,
        id,
        isFocused = false,
        isLocked = false,
        label,
        leavesFocus = false,
        lockedTip,
        midturn = null,
        name,
        onClick,
        size = 'md',
        tip,
        variant = 'outline',
    },
) {
    const isPrimary = variant === 'primary';
    /** @type {Size} */
    const s = SIZES[size];
    const hasEdge = s.edgeless !== 'both' && !(isPrimary && s.edgeless);
    const edge = s.edge === 'input' ? (t.input ?? t.border) : t.border;
    const ground =
        s.ground === 'raised'
            ? t.raised
            : s.ground === 'background'
              ? (t.background ?? t.raised)
              : (t.surface ?? t.raised);
    const strip = midturn && !hold?.fill ? midturn : null;
    // a box's own keys press these, so Tab skips them (his 14:12 steer)
    const base = leavesFocus ? div().id(id) : Button.new(id).tab_stop(false);
    return (
        base
            .when(!s.isWrapped, (el) => el.flex_none())
            .when(Boolean(s.isWrapped), (el) => el.max_w('100%'))
            .when(s.h !== null, (el) =>
                s.isWrapped ? el.min_h(s.h ?? 0) : el.h(s.h ?? 0),
            )
            .px(s.px)
            .when(Boolean(s.py), (el) => el.py(s.py ?? 0))
            .when(Boolean(s.gap), (el) => el.gap(s.gap ?? 0))
            .when(Boolean(s.line), (el) => el.line_height(`${s.line ?? 0}px`))
            // T8's emoji sat 2 px left of the middle, a browser's advance; dima wants it in the middle (15 Dec 14:46)
            .when(Boolean(s.w), (el) =>
                el.w(s.w?.[variant] ?? s.h ?? 0).justify_center(),
            )
            .flex()
            .items_center()
            .rounded(s.radius)
            .when(hasEdge, (el) =>
                el
                    .border_1()
                    .border_color(
                        focusBorder(isFocused, t, isPrimary ? t.solid : edge),
                    ),
            )
            .when(isPrimary || s.ground !== 'none', (el) =>
                el.bg(isPrimary ? t.solid : ground),
            )
            .text_size(s.text)
            .text_color(isPrimary ? t.solid_foreground : t.foreground)
            .when(isPrimary && !s.weight, (el) => el.font_semibold())
            .when(s.weight === 'medium', (el) => el.font_medium())
            .when(Boolean(name), (el) => el.accessibility_label(name ?? ''))
            // delivered: it stays, still (dima, 21:03)
            .when(isLocked, (el) =>
                el
                    .when(fadesLocked, (e) => e.opacity(s.faded ?? 0.6))
                    .when(Boolean(lockedTip), (e) =>
                        e.tooltip(lockedTip ?? ''),
                    ),
            )
            .when(!isLocked, (el) =>
                el
                    .cursor_pointer()
                    .when(s.hover !== 'none', (e) =>
                        e.hover((st) =>
                            !isPrimary
                                ? st.bg(t.hover)
                                : typeof s.hover === 'number'
                                  ? st.opacity(s.hover)
                                  : s.hover === 'solid_hover'
                                    ? st.bg(t.solid_hover ?? t.solid)
                                    : st.opacity(0.85),
                        ),
                    )
                    .when(Boolean(tip), (e) => e.tooltip(tip ?? ''))
                    .when(!hold, (e) => e.on_click((_e, cx) => onClick?.(cx))),
            )
            .when(Boolean(hold) && !isLocked, (el) =>
                hold ? holdable(el.relative().overflow_hidden(), hold) : el,
            )
            .when(strip !== null, (el) =>
                el
                    .relative()
                    .overflow_hidden()
                    .child(
                        midturnStrip(t, {
                            height: s.h ?? 0,
                            isStill: strip?.isStill ?? true,
                            radius: s.radius,
                        }),
                    ),
            )
            .children(
                children ?? [
                    hold || strip ? div().relative().child(label) : label,
                ],
            )
    );
}
