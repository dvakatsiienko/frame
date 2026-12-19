// the copy presses under an ask's words (FRM-654 slice A): one per fenced block, what its writer set apart for him to
// paste; a code span in the words draws none (dima, 2026-12-19); the press stops its event, so a copy never ticks, opens or folds the card

import { Button, h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { SIZE } from './look.js';

/** @typedef {import('./deck-types.js').Context} Context */
/** @typedef {import('./deck-types.js').Theme} Theme */

/**
 * a block's first line, the count of the rest after it, so a long block stays one press wide
 * @param {string} text @returns {{ first: string, more: number }}
 */
function pressLabelOf(text) {
    const lines = text.split('\n');
    return { first: lines[0] ?? '', more: lines.length - 1 };
}

/**
 * @param {Theme} t
 * @param {{ key: string, texts: string[], copiedId: string | null, font: string,
 *   onCopy: (cx: Context, id: string, text: string) => void }} it each text once, in the ask's order
 */
export function copyRow(t, { copiedId, font, key, onCopy, texts }) {
    return h_flex()
        .id(`copies-${key}`)
        .w_full()
        .flex_wrap()
        .gap(6)
        .children(
            texts.map((text, i) => {
                const id = `copy-${key}-${i}`;
                const { first, more } = pressLabelOf(text);
                return (
                    Button.new(id)
                        .tab_stop(false)
                        .h(24)
                        .max_w_full()
                        .px(8)
                        .gap(6)
                        .flex()
                        .items_center()
                        .rounded(6)
                        .border_1()
                        .border_color(t.border)
                        .bg(t.background)
                        .cursor_pointer()
                        .hover((st) => st.border_color(t.accent))
                        .tooltip('copy')
                        .on_mouse_down('left', (_e, cx) =>
                            cx.stop_propagation(),
                        )
                        .on_click((_e, cx) => {
                            cx.stop_propagation();
                            onCopy(cx, id, text);
                        })
                        // the word says what a press does: his tooltip alone did not (dima, 3 Dec 14:10)
                        .child(
                            div()
                                .flex_none()
                                .text_size(SIZE.small)
                                .text_color(t.muted)
                                .child(
                                    copiedId === id ? '✓ copied' : '📋 copy',
                                ),
                        )
                        .child(
                            div()
                                .min_w(0)
                                .truncate()
                                .font_family(font)
                                .text_size(SIZE.small)
                                .text_color(t.foreground)
                                .child(first),
                        )
                        .when(more > 0, (el) =>
                            el.child(
                                div()
                                    .flex_none()
                                    .text_size(SIZE.small)
                                    .text_color(t.muted)
                                    .child(
                                        `+${more} ${more === 1 ? 'line' : 'lines'}`,
                                    ),
                            ),
                        )
                );
            }),
        );
}
