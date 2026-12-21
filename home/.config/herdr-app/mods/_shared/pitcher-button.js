// a button that can be held (FRM-758): a tap and a full hold are the pitcher's to tell apart, this hands it the pointer
// and draws how far the hold is

import { div } from 'gpui-kit';

/** @typedef {import('gpui-kit').Context} Context */
/**
 * @typedef {{ color: `#${string}`, fill: number, press: (cx: Context) => void,
 *   step: (event: 'release' | 'cancel', cx: Context) => void }} HoldDoor the fill's colour and how full it is, 0 to 1
 */

/**
 * the button takes a hold: its press, its release, the pointer gone; the fill lies under whatever is drawn after
 * @template {import('gpui-kit').Element} E
 * @param {E} button `relative` and `overflow_hidden`, so the fill keeps to its corners
 * @param {HoldDoor} hold
 * @returns {E}
 */
export function holdable(button, { color, fill, press, step }) {
    return button
        .on_mouse_down('left', (_event, cx) => press(cx))
        .on_mouse_up('left', (_event, cx) => step('release', cx))
        .on_hover((isOver, cx) => {
            if (!isOver) step('cancel', cx);
        })
        .when(fill > 0, (el) =>
            el.child(
                div()
                    .absolute()
                    .left(0)
                    .top(0)
                    .h_full()
                    .w(`${Math.round(fill * 100)}%`)
                    .bg(color),
            ),
        );
}
