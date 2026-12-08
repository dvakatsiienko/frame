// the ⛽ pill's plan usage popup: a press opens it, the next press closes it (dima, 8 Dec 16:18). the popup is
// x-herdr-status's; it writes USAGE_CLOSED_AT as it closes, so a popup gone by Esc or a click elsewhere is known

import { closeOverlay, openOverlay, shared } from 'herdr';

import { USAGE_CLOSED_AT } from './five-hour.js';

// a close this soon before a press on the pill was that press's own click-outside: it must not reopen the popup
const SAME_PRESS_MS = 400;
const USAGE_POPUP_W = 320;

/**
 * what a press on the pill does
 * @param {{ openedAt: number } | null} popup the one this pill opened, null with none
 * @param {number} closedAt when the popup last said it closed, 0 never
 * @param {number} now
 * @returns {'close' | 'forget' | 'open'}
 */
export function usagePress(popup, closedAt, now) {
    if (!popup) return 'open';
    if (closedAt < popup.openedAt) return 'close';
    return now - closedAt < SAME_PRESS_MS ? 'forget' : 'open';
}

export function createUsagePopup() {
    /** @type {{ id: string, openedAt: number } | null} */
    let popup = null;
    return {
        /** @param {unknown} usage the shelf usage file @param {{ x: number, y: number }} at */
        press(usage, at) {
            const closedAt = Number(shared(USAGE_CLOSED_AT)) || 0;
            const now = Date.now();
            const act = usagePress(popup, closedAt, now);
            if (act === 'close' && popup) closeOverlay(popup.id);
            popup =
                act === 'open' ? { id: open(usage, at), openedAt: now } : null;
        },
    };
}

// its height follows its rows (x-herdr-status usage.js `usagePopup`)
/** @param {any} usage @param {{ x: number, y: number }} at */
function open(usage, at) {
    const rows = Object.values(usage?.rate_limits ?? {}).filter(
        (w) => typeof w?.used_percentage === 'number',
    ).length;
    const height = 34 + Math.max(1, rows) * 58 + 30 + 10;
    return openOverlay({
        at: {
            x: Math.max(4, at.x - USAGE_POPUP_W + 60),
            y: Math.max(4, at.y - height - 8),
        },
        height,
        kind: 'popup',
        mod: 'x-herdr-status',
        props: { usage: true },
        width: USAGE_POPUP_W,
    });
}
