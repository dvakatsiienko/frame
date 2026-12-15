// the keep-first dialog every close of ours asks with, as T15's «the close questions» draws it: a 440 × 180 box, its
// title and one line, then «close» in red outline and «keep ⏎» in ink, Keep holding the keyboard first. Tab moves it,
// Enter or Space presses the button that holds it, Esc keeps; the tab or pane is the one captured at the press. the
// button holding the keyboard looks as under the pointer and wears T20's short ink bar under it, never a ring

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { keyCaps } from './parts.js';
import { ASK_CONTEXT, ASK_KEYS, askAction, askKeyStep } from './pills.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./close-press.js').CloseTarget & { title: string, detail: string }} CloseAsk the dialog's props */

/**
 * the dialog's view
 * @param {Record<string, import('gpui-kit').Color>} t
 * @param {CloseAsk} ask
 * @param {import('gpui-kit').FocusHandle} handle
 * @param {{ keep(): void, close(): void }} act
 * @param {{ get(): import('./pills.js').AskButton, set(focus: import('./pills.js').AskButton): void }} focus the
 *   button the keys press, read at each key: two Tabs inside one frame each move it
 */
export function askDialog(t, ask, handle, act, focus) {
    /** @param {import('./pills.js').AskButton} id @param {string} label */
    const button = (id, label) => {
        const isKeep = id === 'keep';
        const look = isKeep ? inkLook(t) : outlineLook(t);
        const isFocused = focus.get() === id;
        return div()
            .relative()
            .flex_none()
            .child(
                h_flex()
                    .id(id)
                    .h(32)
                    .px(14)
                    .gap(6)
                    .items_center()
                    .rounded(8)
                    .when(!isKeep, (el) => el.border_1().border_color(t.ansi1))
                    .bg(isFocused ? look.hover : look.rest)
                    .text_color(isKeep || isFocused ? look.words : t.ansi1)
                    .text_size(SIZE.secondary)
                    .font_semibold()
                    .cursor_pointer()
                    .hover((s) => s.bg(look.hover).text_color(look.words))
                    .active((s) => s.bg(look.pressed).text_color(look.words))
                    .on_click(act[id])
                    .child(label)
                    .when(isKeep, (el) =>
                        el.child(
                            div()
                                .ml(2)
                                .child(keyCaps(t, ['⏎'], { isOnInk: true })),
                        ),
                    ),
            )
            .when(isFocused, (el) =>
                el.child(
                    div()
                        .absolute()
                        .left(3)
                        .right(3)
                        .bottom(-5)
                        .h(2)
                        .rounded(2)
                        .bg(t.foreground),
                ),
            );
    };
    /** @param {any} el @param {string} key */
    const onKey = (el, key) =>
        el.on_action(askAction(key), (/** @type {unknown} */ _e, cx) => {
            const step = askKeyStep(focus.get(), key);
            if (!step) return;
            if (step.press) return act[step.press]();
            focus.set(step.focus);
            cx.notify();
        });
    return ASK_KEYS.reduce(
        onKey,
        v_flex().id('close-ask').key_context(ASK_CONTEXT).track_focus(handle),
    )
        .size_full()
        .min_h(0)
        .pt(18)
        .px(20)
        .pb(16)
        .gap(6)
        .bg(t.popover)
        .child(
            div()
                .text_size(SIZE.main)
                .line_height('22px')
                .font_semibold()
                .text_color(t.foreground)
                .child(ask.title),
        )
        .child(
            div()
                .flex_1()
                .min_h(0)
                .overflow_y_scrollbar()
                .text_size(SIZE.secondary)
                .line_height('20px')
                .text_color(t.muted)
                .child(ask.detail),
        )
        .child(
            h_flex()
                .justify_end()
                .gap(8)
                .child(button('close', 'close'))
                .child(button('keep', 'keep')),
        );
}

// T20's «under the pointer, and pressed»: an outlined button's ground steps ink 6 % then 12 %; the ink button's fill
// steps lighter, then darker (#2c3338, #0f1215 over #1b2024: 8 % white, 45 % black, each within 1 of the board)
/** @param {Record<string, any>} t */
const outlineLook = (t) => ({
    hover: /** @type {import('gpui-kit').Color} */ (`${t.foreground}0f`),
    pressed: /** @type {import('gpui-kit').Color} */ (`${t.foreground}1f`),
    rest: t.raised,
    // «close» on a wash, pressed included, keeps 4.5:1: our themes step the red (light a shade darker, dark the
    // palette's bright red)
    words: t.error_on_wash ?? t.ansi1,
});
/** @param {Record<string, any>} t */
const inkLook = (t) => ({
    // our themes name the palette's steps (dark: white, then #cfd4d8); a theme without them gets the light rule
    hover: t.solid_hover ?? mix(t.solid, t.solid_foreground, 0.08),
    pressed: t.solid_pressed ?? mix(t.solid, '#000000', 0.45),
    rest: t.solid,
    words: t.solid_foreground,
});

/** a share of `to` laid over `from`, both #rrggbb @param {string} from @param {string} to @param {number} share */
function mix(from, to, share) {
    const channel = (/** @type {string} */ hex, /** @type {number} */ at) =>
        Number.parseInt(hex.slice(at, at + 2), 16);
    const out = [1, 3, 5].map((at) =>
        Math.round(
            channel(from, at) + (channel(to, at) - channel(from, at)) * share,
        )
            .toString(16)
            .padStart(2, '0'),
    );
    return /** @type {import('gpui-kit').Color} */ (`#${out.join('')}`);
}
