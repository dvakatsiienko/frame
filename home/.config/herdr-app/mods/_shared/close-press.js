// a close pressed away from the tab bar (a pill's menu, the picker, a pane's header, a terminal's menu): the press is left
// in `shared` and the bar takes it up, by the same rule as the pill's × and ⌘W. a popup's copy is gone before the tab is
// read, so no popup could ask by itself

import { closeOverlay, setShared, shared } from 'herdr';

export const CLOSE_PRESS = 'x-herdr-tab-pills.closePress';

/** @typedef {{ tab: string } | { pane: string }} CloseTarget what a close ends, named at the press */
/** @typedef {CloseTarget & { at: number, isConfirmed?: boolean }} ClosePress */

const last = () => /** @type {ClosePress | null} */ (shared(CLOSE_PRESS));

/** when the last press was made; a bar starts from it, so a press from before a reload closes nothing */
export const closePressedAt = () => last()?.at ?? 0;

/** the popup pressed in goes first, so the question that follows keeps the keyboard @param {CloseTarget} target @param {string} [overlay] */
export function pressClose(target, overlay) {
    if (overlay) closeOverlay(overlay);
    setShared(CLOSE_PRESS, { at: Date.now(), ...target });
}

/** his «close» in the bar's question: the bar ends it, since a closed dialog runs nothing more @param {CloseTarget} target */
export const confirmClose = (target) =>
    setShared(CLOSE_PRESS, { at: Date.now(), isConfirmed: true, ...target });

/** the press made after `seen`, or null @param {number} seen @returns {ClosePress | null} */
export function closePressAfter(seen) {
    const press = last();
    return press && press.at > seen ? press : null;
}
