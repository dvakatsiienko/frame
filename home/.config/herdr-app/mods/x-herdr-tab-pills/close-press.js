// a close pressed in a popup of this mod (a pill's menu, the picker): the popup's copy is gone before the tab is read,
// so it leaves the press in `shared` and the bar's copy takes it up, by the same rule as the × and ⌘W

import { closeOverlay, setShared, shared } from 'herdr';

export const CLOSE_PRESS = 'x-herdr-tab-pills.closePress';

/** @typedef {{ tab: string, at: number }} ClosePress */

const last = () => /** @type {ClosePress | null} */ (shared(CLOSE_PRESS));

/** when the last press was made; a bar starts from it, so a press from before a reload closes nothing */
export const closePressedAt = () => last()?.at ?? 0;

/** the popup goes first, so the question that follows keeps the keyboard @param {string} tab @param {string} overlay */
export function pressClose(tab, overlay) {
    closeOverlay(overlay);
    setShared(CLOSE_PRESS, { at: Date.now(), tab });
}

/** the press made after `seen`, or null @param {number} seen @returns {ClosePress | null} */
export function closePressAfter(seen) {
    const press = last();
    return press && press.at > seen ? press : null;
}
