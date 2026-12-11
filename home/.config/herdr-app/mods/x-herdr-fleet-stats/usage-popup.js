// the ⛽ pill's plan usage popup: a press opens it, the next press closes it (dima, 8 Dec 16:18). the popup is
// x-herdr-status's; it writes USAGE_CLOSED_AT as it closes, so a popup gone by Esc or a click elsewhere is known

import { USAGE_CLOSED_AT } from './five-hour.js';
import { createPopupToggle } from './popup-toggle.js';

export function createUsagePopup() {
    const toggle = createPopupToggle(USAGE_CLOSED_AT);
    return {
        /** @param {unknown} usage the shelf usage file @param {{ x: number, y: number }} at */
        press(usage, at) {
            toggle.press(() => spec(usage, at));
        },
    };
}

const USAGE_POPUP_W = 320;

// its height follows its rows (x-herdr-status usage.js `usagePopup`)
/** @param {any} usage @param {{ x: number, y: number }} at @returns {import('herdr').OverlaySpec} */
function spec(usage, at) {
    const rows = Object.values(usage?.rate_limits ?? {}).filter(
        (w) => typeof w?.used_percentage === 'number',
    ).length;
    // its 6 px padding above and below, as T11's small pop-ups
    const height = 34 + Math.max(1, rows) * 58 + 30 + 12;
    return {
        at: {
            x: Math.max(4, at.x - USAGE_POPUP_W + 60),
            y: Math.max(4, at.y - height - 8),
        },
        height,
        kind: 'popup',
        mod: 'x-herdr-status',
        props: { usage: true },
        width: USAGE_POPUP_W,
    };
}
