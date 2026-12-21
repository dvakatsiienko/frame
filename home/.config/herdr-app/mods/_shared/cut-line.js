// a one-line text that shows its whole words on hover only while «…» cuts it. herdr has no text measure, so a
// clear copy of the words, never cut, lies behind the line and the two widths are compared, again on every resize
import { div } from 'gpui-kit';

/** @typedef {import('./deck-types.js').Context} Context */

export function createCutLines() {
    /** @type {Map<string, { box: number, full: number }>} each line's box and its uncut words' width */
    const widths = new Map();

    /** @param {string} id @param {'box' | 'full'} side @param {number} px @param {Context} cx */
    const measured = (id, side, px, cx) => {
        const was = widths.get(id) ?? { box: 0, full: 0 };
        if (Math.abs(was[side] - px) < 0.5) return;
        widths.set(id, { ...was, [side]: px });
        cx.notify();
    };

    /**
     * the line's box: its font weight goes on the box, so the copy measures the same letters
     * @param {string} id one entry a drawn line
     * @param {import('gpui-kit').Element} shown the words as he sees them, cut with «…» by their own style
     * @param {string} text the words `shown` draws
     * @param {string} [tip] what the hover says when it is more than `text`
     */
    return (id, shown, text, tip = text) => {
        const w = widths.get(id);
        return div()
            .id(id)
            .relative()
            .flex_1()
            .min_w(0)
            .overflow_hidden()
            .on_size_change((size, cx) => measured(id, 'box', size.width, cx))
            .when(Boolean(w && w.full > w.box + 0.5), (el) => el.tooltip(tip))
            .child(shown)
            .child(
                div()
                    .id(`${id}-full`)
                    .absolute()
                    .top(0)
                    .left(0)
                    .h(0)
                    .overflow_hidden()
                    .whitespace_nowrap()
                    .text_color('#00000000')
                    .on_size_change((size, cx) =>
                        measured(id, 'full', size.width, cx),
                    )
                    .child(text),
            );
    };
}
