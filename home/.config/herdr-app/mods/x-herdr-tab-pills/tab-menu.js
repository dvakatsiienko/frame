// a pill's right-click menu: herdr's own three items (its `menu` mod, 0.1.21), with a Close that goes through our question

import { closeOverlay, run } from 'herdr';

import { pressClose } from './close-press.js';

/** @typedef {{ id: string, space: string }} MenuTarget the pill's tab and its space, taken at the right-click */

/** @param {MenuTarget} target @param {string} [overlay] @returns {import('./item-menu.js').MenuItem[]} */
export function tabItems(target, overlay) {
    /** @param {string} command @param {Record<string, string>} args */
    const runs = (command, args) => () => {
        closeOverlay(overlay);
        run(command, args);
    };
    return [
        {
            icon: 'square-pen',
            key: 'tab.rename',
            label: 'Rename',
            pick: runs('tab.rename', { id: target.id }),
        },
        {
            icon: 'plus',
            key: 'tab.new',
            label: 'New tab',
            pick: runs('tab.new', { space: target.space }),
        },
        {
            icon: 'x',
            isApart: true,
            key: 'x-herdr-tab-pills.close',
            label: 'Close',
            pick: () => pressClose({ tab: target.id }, overlay),
        },
    ];
}
