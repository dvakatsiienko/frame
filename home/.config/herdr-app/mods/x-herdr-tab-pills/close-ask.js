// the keep-first dialog a tab close asks with, for the × and ⌘W alike: Keep green and focused first, Close red; Tab
// moves the focus, Enter or Space presses the focused button, Esc keeps; the tab is the one captured at the press

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { focusBorder } from './focus-ring.js';
import { ASK_CONTEXT, ASK_KEYS, askAction, askKeyStep } from './pills.js';

/** @typedef {{ tab: string, title: string, detail: string, focus?: import('./pills.js').AskButton }} CloseAsk the dialog's props; `focus` only for a shot of the other button */

/**
 * the dialog's view
 * @param {Record<string, import('gpui-kit').Color>} t
 * @param {CloseAsk} ask
 * @param {import('gpui-kit').FocusHandle} handle
 * @param {{ keep(): void, close(): void }} act
 * @param {import('./pills.js').AskButton} focus the button the keys press
 * @param {(focus: import('./pills.js').AskButton) => void} setFocus
 */
export function askDialog(t, ask, handle, act, focus, setFocus) {
    /** @param {import('./pills.js').AskButton} id @param {string} label @param {import('gpui-kit').Color} tone */
    // its colour on the button's own border and label; the focus ring sits around it in the accent, so both show
    const button = (id, label, tone) =>
        div()
            .p(2)
            .rounded(11)
            .border_2()
            .border_color(focusBorder(focus === id, t, t.popover))
            .child(
                h_flex()
                    .id(id)
                    .h(32)
                    .px(14)
                    .items_center()
                    .rounded(8)
                    .border_2()
                    .border_color(tone)
                    .bg(t.raised)
                    .text_color(tone)
                    .font_semibold()
                    .cursor_pointer()
                    .hover((s) => s.opacity(0.88))
                    .on_click(act[id])
                    .child(label),
            );
    /** @param {any} el @param {string} key */
    const onKey = (el, key) =>
        el.on_action(askAction(key), (/** @type {unknown} */ _e, cx) => {
            const step = askKeyStep(focus, key);
            if (!step) return;
            if (step.press) return act[step.press]();
            setFocus(step.focus);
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
                // the theme's red and its ansi green: `working` is amber in his themes
                .child(button('close', 'Close tab', t.blocked))
                .child(button('keep', 'Keep', t.ansi2)),
        );
}
