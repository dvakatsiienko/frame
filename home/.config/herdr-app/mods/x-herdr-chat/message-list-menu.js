// the right-click menu over a message as the list draws it: «Copy text» or «Copy message», and «tell <thread>» on words
// he selected
import { h_flex, v_flex } from 'gpui-base';

import { menuPlace } from './menu.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */

// the menu's width, its one row's height and one more's
const MENU = { more: 26, one: 34, w: 200 };

/**
 * @typedef {object} MessageListMenuDeps
 * @property {ReturnType<typeof import('./menu.js').createMessageMenu>} menu the menu's own state
 * @property {() => { h: number, w: number }} bounds the list's size, which the menu stays inside
 * @property {() => string} threadName the shown thread as antenna names it, for the menu's «tell <thread>»
 * @property {(selected: import('./selection.js').SelectedAt, cx: Context) => void} annotate the quill-mini on words he selected
 */

/** @param {MessageListMenuDeps} deps */
export function createMessageListMenu(deps) {
    /** the right-click menu: what it copies, dim when the press was on no message @param {Theme} t */
    function view(t) {
        const menu = deps.menu.state;
        const copied = menu?.copied ?? null;
        const selected = menu?.selected ?? null;
        const place = menuPlace(
            { x: menu?.x ?? 0, y: menu?.y ?? 0 },
            deps.bounds(),
            { h: MENU.one + (selected ? MENU.more : 0), w: MENU.w },
        );
        /** @param {Context} cx */
        const close = (cx) => {
            deps.menu.close();
            cx.notify();
        };
        /** @param {string} id @param {string} label @param {(cx: Context) => void} act */
        const item = (id, label, act) =>
            h_flex()
                .id(`chat-message-menu-${id}`)
                .h(26)
                .px(8)
                .items_center()
                .rounded(5)
                .text_size(13)
                .text_color(copied ? t.foreground : t.dim)
                .when(Boolean(copied), (el) =>
                    el
                        .cursor_pointer()
                        .hover((s) => s.bg(t.hover))
                        .on_click((_event, cx) => {
                            cx.stop_propagation();
                            close(cx);
                            act(cx);
                        }),
                )
                .child(label);
        return v_flex()
            .id('chat-message-menu')
            .absolute()
            .left(place.x)
            .top(place.y)
            .w(MENU.w)
            .p(4)
            .rounded(8)
            .bg(t.popover)
            .border_1()
            .border_color(t.border)
            .shadow_md()
            .on_mouse_down_out((_event, cx) => close(cx))
            .child(
                item(
                    'copy',
                    copied?.isSelection ? 'Copy text' : 'Copy message',
                    (cx) => cx.write_to_clipboard(copied?.text ?? ''),
                ),
            )
            .when(selected !== null, (el) =>
                el.child(
                    item(
                        'annotate',
                        `tell ${deps.threadName()}`.trimEnd(),
                        (cx) => {
                            if (selected) deps.annotate(selected, cx);
                        },
                    ),
                ),
            );
    }

    return { view };
}
