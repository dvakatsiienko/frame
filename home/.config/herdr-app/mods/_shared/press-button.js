// the press button our mods draw: orbit's tick and replay, the phases' tick, the quill's bell, the quill-mini's join and send, so each looks
// and acts the same (dima, 26 Nov 17:37: «a reusable button … customizable (styles, size)»). a size and a variant, as a ui
// kit's button has; a locked one stays, still

import { Button } from 'gpui-base';
import { div } from 'gpui-kit';

import { focusBorder } from './focus-ring.js';
import { midturnStrip } from './midturn-strip.js';
import { holdable } from './pitcher-button.js';

/** @typedef {`#${string}`} Color */
/** @typedef {{ accent: Color, border: Color, foreground: Color, hover: Color, solid: Color, solid_foreground: Color, raised: Color, surface?: Color, input?: Color }} PressTheme */

// how tall, how wide its sides, how large its words, how round; `ask` is T8's card buttons: a 44 px tick, a 36 px replay,
// an outline drawn as an edge on no ground
const SIZES = /** @type {const} */ ({
    ask: { h: 28, px: 0, radius: 8, text: 11, w: { outline: 36, primary: 44 } },
    md: { h: 28, px: 12, radius: 6, text: 13, w: null },
    // T7's phases tick, 40 × 26
    plan: {
        h: 26,
        px: 0,
        radius: 8,
        text: 11,
        w: { outline: 40, primary: 40 },
    },
    sm: { h: 24, px: 10, radius: 6, text: 12, w: null },
});

/**
 * @param {PressTheme} t
 * @param {{ id: string, label: string, onClick?: (cx: import('gpui-kit').Context) => void, tip?: string, lockedTip?: string,
 *   variant?: 'primary' | 'outline', size?: keyof typeof SIZES, isLocked?: boolean, isFocused?: boolean, name?: string, fadesLocked?: boolean,
 *   hold?: import('./pitcher-button.js').HoldDoor, midturn?: { isStill: boolean } | null }} it
 *   `tip` none: no tooltip, `name` what a screen reader says when the label is an emoji,
 *   `hold` its press can be held, and then runs the hold, never `onClick`,
 *   `midturn` its thread is in a turn: the blue strip on its left edge, none under a hold's fill
 */
export function pressButton(
    t,
    {
        fadesLocked = true,
        hold,
        id,
        isFocused = false,
        isLocked = false,
        label,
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
    const s = SIZES[size];
    const isAsk = size === 'ask';
    const strip = midturn && !hold?.fill ? midturn : null;
    return (
        Button.new(id)
            // a box's own keys press these, so Tab skips them (his 14:12 steer)
            .tab_stop(false)
            .h(s.h)
            .px(s.px)
            // T8's emoji sat 2 px left of the middle, a browser's advance; dima wants it in the middle (15 Dec 14:46)
            .when(Boolean(s.w), (el) =>
                el.w(s.w?.[variant] ?? s.h).justify_center(),
            )
            .flex_none()
            .flex()
            .items_center()
            .rounded(s.radius)
            .border_1()
            .border_color(
                focusBorder(
                    isFocused,
                    t,
                    isPrimary
                        ? t.solid
                        : isAsk
                          ? (t.input ?? t.border)
                          : t.border,
                ),
            )
            .when(isPrimary || !isAsk, (el) =>
                el.bg(isPrimary ? t.solid : (t.surface ?? t.raised)),
            )
            .text_size(s.text)
            .text_color(isPrimary ? t.solid_foreground : t.foreground)
            .when(isPrimary, (el) => el.font_semibold())
            .when(Boolean(name), (el) => el.accessibility_label(name ?? ''))
            // delivered: it stays, still (dima, 21:03)
            .when(isLocked, (el) =>
                el
                    .when(fadesLocked, (e) => e.opacity(0.6))
                    .when(Boolean(lockedTip), (e) =>
                        e.tooltip(lockedTip ?? ''),
                    ),
            )
            .when(!isLocked, (el) =>
                el
                    .cursor_pointer()
                    .hover((st) =>
                        isPrimary ? st.opacity(0.85) : st.bg(t.hover),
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
                            height: s.h,
                            isStill: strip?.isStill ?? true,
                            radius: s.radius,
                        }),
                    ),
            )
            .child(hold || strip ? div().relative().child(label) : label)
    );
}
