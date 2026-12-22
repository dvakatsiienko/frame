// a run of tool calls, one call and an open call's card, as a row draws them
import { h_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';

import { ICONS } from './icons.js';
import { isCallRow, isCardRow } from './row-id.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */

/** herdr draws an emoji a fifth larger than a browser: a 13 px board emoji is set at this size */
export const EMOJI_13 = 13 / 1.2;

/**
 * a run of tool calls, folded behind 🛠️; opened, each call is a row that opens alone to its input (PK-432,
 * FRM-638:W23); an open call's json card is a row of its own, so a selection's release in it never closes the call
 * (FRM-659:W4). no press handler in here: the list's item click opens and closes (herdr-app#894)
 * @param {Row} row @param {Theme} t @param {boolean} isOpen @param {() => any} words an open call's card as a text view
 */
export function toolRow(row, t, isOpen, words) {
    // T7's fold: a 24 px line, a 13 px chevron, the 🧰 and its words at 13 in the dim ink
    const line = (/** @type {string} */ text, /** @type {boolean} */ hasKit) =>
        h_flex()
            .h(24)
            .gap(6)
            .items_center()
            .text_size(SIZE.secondary)
            .text_color(t.dim)
            .cursor_pointer()
            .child(
                svg(isOpen ? ICONS.chevron : ICONS.after)
                    .flex_none()
                    .size(13)
                    .text_color(t.dim),
            )
            .when(hasKit, (el) =>
                el.child(
                    div().flex_none().text_size(EMOJI_13).child(ICONS.tools),
                ),
            )
            .child(div().truncate().child(text));
    if (isCardRow(row.id))
        return div()
            .pl(36)
            .child(
                div()
                    .px(10)
                    .py(6)
                    .rounded(6)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .text_size(12)
                    .child(words()),
            );
    if (!isCallRow(row.id)) return line(row.text, true);
    return div().pl(18).child(line(row.text, false));
}
