// a small right-click menu in a popup of its own: ↑ ↓ or the pointer move the one lit row, Enter or a click picks it, Esc
// closes; each row shows the key its command is on. a pill's menu and a terminal's are drawn by it

import { h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { keys } from 'herdr';

import { keyCaps } from './parts.js';
import { SIZE } from './ui-type.js';

/**
 * `key` is the action keys.json binds for the row, `isApart` draws a rule over it
 * @typedef {{ label: string, icon: string, key: string, isApart?: boolean, pick: () => void }} MenuItem
 */

// T11 and T17's small pop-up: 6 px padding, 32 px rows, a 1 px rule with 4 px above and 2 below
const ROW = 32;
const PAD = 6;
const RULE = 7;

/** how tall a menu of these rows draws @param {Pick<MenuItem, 'isApart'>[]} items */
export const menuHeight = (items) =>
    items.length * ROW +
    items.filter((item) => item.isApart).length * RULE +
    2 * PAD;

// in the order macOS prints them
const KEY_SIGNS = [
    ['ctrl', '⌃'],
    ['alt', '⌥'],
    ['shift', '⇧'],
    ['cmd', '⌘'],
];

/** the key an action is on, as macOS prints it, or '' @param {string} action */
export function keyHint(action) {
    const bound = keys().find(
        (k) => k.section === 'global' && k.action === action,
    );
    if (!bound) return '';
    const parts = bound.keys.split('-');
    const key = parts.pop() ?? '';
    const signs = KEY_SIGNS.filter(([name]) => parts.includes(name ?? ''));
    return `${signs.map(([, sign]) => sign).join('')}${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

/**
 * @param {Record<string, any>} t
 * @param {MenuItem[]} items
 * @param {import('gpui-kit').FocusHandle} handle
 * @param {() => void} leave
 * @param {{ get(): number, set(at: number): void }} lit the lit row, read at each key
 */
export function itemMenu(t, items, handle, leave, lit) {
    return v_flex()
        .id('item-menu')
        .track_focus(handle)
        .w_full()
        .p(PAD)
        .bg(t.popover)
        .text_size(SIZE.secondary)
        .on_key_down((e, cx) => {
            const step = { down: 1, up: items.length - 1 }[e.key];
            if (step) lit.set((lit.get() + step) % items.length);
            else if (e.key === 'enter') items[lit.get()]?.pick();
            else if (e.key === 'escape') leave();
            else return;
            cx.stop_propagation();
            cx.notify();
        })
        .children(
            items.map((item, i) =>
                v_flex()
                    .when(item.isApart === true, (el) =>
                        el.child(
                            div()
                                .mx(6)
                                .mt(4)
                                .mb(2)
                                .h(1)
                                .bg(
                                    /** @type {import('gpui-kit').Color} */ (
                                        `${t.foreground}1f`
                                    ),
                                ),
                        ),
                    )
                    .child(
                        h_flex()
                            .id(`item-menu-${i}`)
                            .h(ROW)
                            .px(10)
                            .gap(9)
                            .rounded(6)
                            .items_center()
                            .cursor_pointer()
                            .text_color(t.muted)
                            .when(i === lit.get(), (el) =>
                                el
                                    .bg(t.hover)
                                    .text_color(t.foreground)
                                    .font_semibold(),
                            )
                            .on_hover((isHovered, cx) => {
                                if (!isHovered) return;
                                lit.set(i);
                                cx.notify();
                            })
                            .on_click(() => item.pick())
                            .child(
                                svg(`mods/workspace-chrome/${item.icon}.svg`)
                                    .size(14)
                                    .flex_none()
                                    .text_color(t.muted),
                            )
                            .child(div().flex_1().child(item.label))
                            .when(Boolean(keyHint(item.key)), (el) =>
                                el.child(keyCaps(t, [keyHint(item.key)])),
                            ),
                    ),
            ),
        );
}
