// the smiley's popup (FRM-582, dima's tick 3 Dec): his seven alone, each with his word on hover; no search, no
// categories, no «frequently used». a popup of this mod, its pick on the shared `chat.reactreq` as herdr's own picker
// (`chat-react`) answers, so the chat reads either the same way; the full picker stays behind a setting

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { closeOverlay, setShared } from 'herdr';

import {
    SEVEN_CELL as CELL,
    SEVEN_PAD as PAD,
    SEVEN_H,
    SEVEN_W,
} from './react-picks.js';

/**
 * @typedef {object} SevenProps
 * @property {string} pane the chat that asked
 * @property {string} target the bubble's message id
 * @property {string} text its first words
 * @property {readonly string[]} mine his reactions on it
 * @property {readonly [string, string][]} words each of the seven and his word for it, in order
 */

/** his pick, as `chat-react` sends it @param {SevenProps} p @param {string} emoji @param {string} overlay */
export function pickSeven(p, emoji, overlay) {
    setShared('chat.reactreq', {
        at: Date.now(),
        emoji,
        pane: p.pane,
        target: p.target,
        text: p.text,
    });
    closeOverlay(overlay);
}

/** @param {import("./chat-types.js").Theme} t @param {SevenProps} p @param {string} overlay */
export function sevenView(t, p, overlay) {
    const mine = new Set(p.mine);
    return h_flex()
        .id('react-seven')
        .w(SEVEN_W)
        .h(SEVEN_H)
        .p(PAD)
        .bg(t.popover)
        .children(
            p.words.map(([emoji, word]) =>
                div()
                    .id(`react-seven-${emoji}`)
                    .size(CELL)
                    .flex_none()
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(7)
                    .text_size(21)
                    .cursor_pointer()
                    .when(mine.has(emoji), (el) => el.bg(t.selected))
                    .hover((s) => s.bg(t.hover))
                    .tooltip(word)
                    .accessibility_label(word)
                    .on_click((_e, cx) => {
                        cx.stop_propagation();
                        pickSeven(p, emoji, overlay);
                    })
                    .child(emoji),
            ),
        );
}
