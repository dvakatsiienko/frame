// the keep-first dialog a tab close asks with, for the × and ⌘W alike: Keep green and focused first, Close red; Tab
// moves the focus, Enter or Space presses the focused button, Esc keeps; the tab is the one captured at the press

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import {
    ASK_CONTEXT,
    ASK_KEYS,
    askAction,
    askButtonLook,
    askKeyStep,
} from './pills.js';

/** @typedef {{ tab: string, title: string, detail: string }} CloseAsk the dialog's props */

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
    // its colour on the button's own border and label; the focus ring sits around it in the accent, so both show
    /** @param {import('./pills.js').AskButton} id @param {string} label */
    const button = (id, label) => {
        const look = askButtonLook(t, id, focus.get() === id);
        return div()
            .p(2)
            .rounded(11)
            .border_2()
            .border_color(look.ring)
            .child(
                h_flex()
                    .id(id)
                    .h(32)
                    .px(14)
                    .items_center()
                    .rounded(8)
                    .border_2()
                    .border_color(look.tone)
                    .bg(t.raised)
                    .text_color(look.tone)
                    .font_semibold()
                    .cursor_pointer()
                    .hover((s) => s.opacity(0.88))
                    .on_click(act[id])
                    .child(label),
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
        .p(18)
        .gap(12)
        .rounded(8)
        .bg(t.popover)
        .text_size(13)
        .child(
            h_flex()
                .items_center()
                .child(
                    div()
                        .flex_1()
                        .text_size(15)
                        .font_semibold()
                        .text_color(t.foreground)
                        .child(ask.title),
                )
                .child(
                    div()
                        .text_size(11)
                        .text_color(t.dim)
                        .child('Tab moves, Enter presses, Esc keeps'),
                ),
        )
        .child(
            div()
                .flex_1()
                .min_h(0)
                .overflow_y_scrollbar()
                .text_color(t.muted)
                .child(ask.detail),
        )
        .child(
            h_flex()
                .justify_end()
                .gap(8)
                .text_size(12)
                .child(button('close', 'Close tab'))
                .child(button('keep', 'Keep')),
        );
}
