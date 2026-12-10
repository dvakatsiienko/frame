// a pill's right-click menu: herdr's own three items (its `menu` mod, 0.1.21), with a Close that goes through our
// question. ↑ ↓ or the pointer move the one lit row, Enter or a click picks it, Esc closes

import { h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { closeOverlay, keys, run } from 'herdr';

import { pressClose } from './close-press.js';
import { SIZE } from './ui-type.js';

/** @typedef {{ id: string, space: string }} MenuTarget the pill's tab and its space, taken at the right-click */
/** @typedef {{ label: string, icon: string, command: string, pick: () => void }} MenuItem */

const ROW = 31;
const PAD = 5;
const RULE = 9;
export const MENU_SIZE = { height: 3 * ROW + RULE + 2 * PAD, width: 200 };

/** @param {MenuTarget} target @param {string} overlay @returns {MenuItem[]} */
export function menuItems(target, overlay) {
    /** @param {string} command @param {Record<string, string>} args */
    const runs = (command, args) => () => {
        closeOverlay(overlay);
        run(command, args);
    };
    return [
        {
            command: 'tab.rename',
            icon: 'square-pen',
            label: 'Rename',
            pick: runs('tab.rename', { id: target.id }),
        },
        {
            command: 'tab.new',
            icon: 'plus',
            label: 'New tab',
            pick: runs('tab.new', { space: target.space }),
        },
        {
            command: 'x-herdr-tab-pills.close',
            icon: 'x',
            label: 'Close',
            pick: () => pressClose(target.id, overlay),
        },
    ];
}

/** @type {Record<string, string>} */
const KEY_SIGNS = { alt: '⌥', cmd: '⌘', ctrl: '⌃', shift: '⇧' };

/** the key a command is on, as macOS prints it, or '' @param {string} command */
export function keyHint(command) {
    const bound = keys().find(
        (k) => k.section === 'global' && k.action === command,
    );
    return (bound?.keys ?? '')
        .split('-')
        .map((part) => KEY_SIGNS[part] ?? part.toUpperCase())
        .join('');
}

/**
 * @param {Record<string, import('gpui-kit').Color>} t
 * @param {MenuItem[]} items
 * @param {import('gpui-kit').FocusHandle} handle
 * @param {() => void} leave
 * @param {{ get(): number, set(at: number): void }} lit the lit row, read at each key
 */
export function tabMenu(t, items, handle, leave, lit) {
    return v_flex()
        .id('tab-menu')
        .track_focus(handle)
        .w_full()
        .p(PAD)
        .bg(t.popover)
        .text_size(SIZE.secondary)
        .on_key_down((e, cx) => {
            const step = { down: 1, up: items.length - 1 }[e.key];
            if (step) lit.set((lit.get() + step) % items.length);
            else if (e.key === 'enter') items[lit.get()].pick();
            else if (e.key === 'escape') leave();
            else return;
            cx.stop_propagation();
            cx.notify();
        })
        .children(
            items.map((item, i) =>
                v_flex()
                    .when(item.label === 'Close', (el) =>
                        el.child(div().mx(7).my(4).h(1).bg(t.border)),
                    )
                    .child(
                        h_flex()
                            .id(`tab-menu-${i}`)
                            .h(ROW)
                            .px(8)
                            .gap(9)
                            .rounded(7)
                            .items_center()
                            .cursor_pointer()
                            .text_color(t.foreground)
                            .when(i === lit.get(), (el) => el.bg(t.hover))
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
                            .child(
                                div()
                                    .text_size(SIZE.label)
                                    .text_color(t.dim)
                                    .child(keyHint(item.command)),
                            ),
                    ),
            ),
        );
}
