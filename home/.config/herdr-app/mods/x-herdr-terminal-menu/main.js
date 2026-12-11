// x-herdr-terminal-menu: a terminal's right-click menu, named by a layout's root `terminal_menu`; herdr opens it as a popup
// at the pointer with props { tab: 'pane', target: { pane, terminal }, overlay }

import { View, div } from 'gpui-kit';
import { closeOverlay, props, theme } from 'herdr';

import { itemMenu } from './item-menu.js';
import { terminalItems } from './items.js';
import { sans } from './ui-type.js';

export default class TerminalMenu extends View {
    /** @param {unknown} _props @param {import('gpui-kit').Context} cx */
    init(_props, cx) {
        this.lit = 0;
        this.handle = cx.focus_handle();
        this.handle.focus();
    }

    render() {
        const { overlay, target } = props() ?? {};
        if (!target || !this.handle) return div();
        return itemMenu(
            /** @type {Parameters<typeof itemMenu>[0]} */ (theme()),
            terminalItems(target, overlay),
            this.handle,
            () => closeOverlay(overlay),
            {
                get: () => this.lit ?? 0,
                set: (at) => {
                    this.lit = at;
                },
            },
        ).font_family(sans());
    }
}
