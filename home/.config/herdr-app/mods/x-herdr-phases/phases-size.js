// the phases' block under orbit: herdr sizes a block by px or weight only, so phases measures what it draws and sizes its
// own block to it; orbit keeps the rest of the column. a 0 px block never draws, so with no plan shown phases keeps a
// 1 px seam and still hears a plan arrive

// the plan list scrolls past 320 px (phases-view.js), and a press error may sit above it
export const PHASES_MAX_PX = 360;
const SEAM_PX = 1;

/**
 * the px the phases' block should ask for, or null when the block already has it; read against the block's own measured
 * height, so a resize herdr dropped, or a drag of its edge, is asked again
 * @param {{ isEmpty: boolean, contentPx: number, blockPx: number }} measured
 * @returns {number | null}
 */
export function phasesResize({ isEmpty, contentPx, blockPx }) {
    const want = isEmpty
        ? SEAM_PX
        : Math.min(Math.ceil(contentPx), PHASES_MAX_PX);
    return Math.abs(want - blockPx) < 1 ? null : want;
}
