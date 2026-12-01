// the keep-first dialog a tab close asks with, for the × and ⌘W alike: Enter and Esc keep the tab, only «Close tab»
// closes it, and the tab is the one captured at the press

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { askKey } from './pills.js';

/** @typedef {{ tab: string, title: string, detail: string }} CloseAsk the dialog's props */

/**
 * the dialog's view
 * @param {Record<string, import('gpui-kit').Color>} t
 * @param {CloseAsk} ask
 * @param {import('gpui-kit').FocusHandle} handle
 * @param {{ keep(): void, close(): void }} act
 */
export function askDialog(t, ask, handle, act) {
    /** @param {string} id @param {string} label @param {boolean} isPrimary @param {() => void} onClick */
    const button = (id, label, isPrimary, onClick) =>
        h_flex()
            .id(id)
            .h(32)
            .px(14)
            .items_center()
            .rounded(8)
            .border_1()
            .border_color(isPrimary ? t.solid : t.input)
            .bg(isPrimary ? t.solid : t.raised)
            .text_color(isPrimary ? t.solid_foreground : t.foreground)
            .cursor_pointer()
            .hover((s) => s.opacity(0.88))
            .on_click(onClick)
            .child(label);
    return v_flex()
        .id('close-ask')
        .track_focus(handle)
        .on_key_down((e, cx) => {
            if (askKey(e.key) !== 'keep') return;
            act.keep();
            cx.stop_propagation();
        })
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
                    div().text_size(11).text_color(t.dim).child('Enter keeps'),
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
                .child(button('close', 'Close tab', false, act.close))
                .child(button('keep', 'Keep', true, act.keep)),
        );
}
