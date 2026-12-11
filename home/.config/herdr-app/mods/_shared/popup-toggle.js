// a button that opens a popup closes it on its next press (dima, 11 Dec: «this fix should apply everywhere»). the popup
// goes by Esc, a click elsewhere or its button, and herdr closes it on the button's own mouse-down, before the click:
// so the popup writes when it went (`popupClosed`, from its view's `close()`), and a close this soon before a press was
// that press's own click-outside, never a reason to open it again

import { closeOverlay, openOverlay, setShared, shared } from 'herdr';

const SAME_PRESS_MS = 400;

/**
 * what a press on the button does
 * @param {{ openedAt: number } | null} popup the one this button opened, null with none
 * @param {number} closedAt when that popup last said it closed, 0 never
 * @param {number} now
 * @returns {'close' | 'forget' | 'open'}
 */
export function popupPress(popup, closedAt, now) {
    if (!popup) return 'open';
    if (closedAt < popup.openedAt) return 'close';
    return now - closedAt < SAME_PRESS_MS ? 'forget' : 'open';
}

/**
 * one button's popup, opened and closed by its presses
 * @param {string} closedKey the shared key the popup writes as it closes
 */
export function createPopupToggle(closedKey) {
    /** @type {{ id: string, openedAt: number } | null} */
    let popup = null;
    return {
        /** @param {() => import('herdr').OverlaySpec} spec the popup to open, read at the press */
        press(spec) {
            const now = Date.now();
            const act = popupPress(popup, Number(shared(closedKey)) || 0, now);
            if (act === 'close' && popup) closeOverlay(popup.id);
            popup =
                act === 'open'
                    ? { id: openOverlay(spec()), openedAt: now }
                    : null;
        },
    };
}

/** the popup's own `close()` says it went, so its button's next press opens it again @param {string} closedKey */
export const popupClosed = (closedKey) => setShared(closedKey, Date.now());
