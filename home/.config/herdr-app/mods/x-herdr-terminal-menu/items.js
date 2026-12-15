// the rows of a terminal's right-click menu, herdr's own (its `menu` mod, 0.1.21), with a «Close pane» that goes through
// our question. each acts on the pane clicked, never the focused one

import { closeOverlay, panes, run, terminals } from 'herdr';

import { pressClose } from './close-press.js';

/** @typedef {import('./item-menu.js').MenuItem} MenuItem */

/** @param {{ pane: string, terminal: string }} target @param {string} overlay @returns {MenuItem[]} */
export function terminalItems(target, overlay) {
    const { pane } = target;
    /** @param {string} label @param {string} icon @param {string} command @param {Record<string, string>} args @param {string} [key] @returns {MenuItem} */
    const row = (label, icon, command, args, key = command) => ({
        icon,
        key,
        label,
        pick: () => {
            closeOverlay(overlay);
            run(command, args);
        },
    });
    // a terminal outside a tab (the tray's) has no pane to split, zoom or close: its pane is its block's id
    const isInTab = panes().some((p) => p.pane === pane);
    const all = terminals();
    const term = all.find((t) => t.address === target.terminal);
    const parent = term?.parent
        ? all.find((t) => t.address === term.parent)
        : null;
    const isToProgram = term?.labels?.['herdr.right-click'] === 'program';
    /** @type {MenuItem[]} */
    const items = [];
    if (isInTab)
        items.push(
            row('rename', 'square-pen', 'pane.rename', { pane }),
            row(
                'split right',
                'panel-right',
                'pane.split',
                { direction: 'right', pane },
                'pane.split:right',
            ),
            row(
                'split down',
                'panel-bottom',
                'pane.split',
                { direction: 'down', pane },
                'pane.split:down',
            ),
            row('zoom', 'square', 'pane.zoom', { pane }),
        );
    if (term)
        items.push(
            row(
                isToProgram
                    ? "use herdr's right-click menu"
                    : 'send right-clicks to the pane',
                'terminal',
                'terminal.right_click',
                {
                    terminal: term.address,
                    to: isToProgram ? 'menu' : 'program',
                },
            ),
        );
    // a kept helper can go back under its parent, still running
    if (parent)
        items.push(
            row(
                `send back to ${parent.name || parent.address}`,
                'terminal',
                'terminal.park',
                { terminal: target.terminal },
            ),
        );
    if (isInTab)
        items.push({
            icon: 'x',
            isApart: true,
            key: 'x-herdr-tab-pills.closepane',
            label: 'close pane',
            pick: () => pressClose({ pane }, overlay),
        });
    return items;
}
