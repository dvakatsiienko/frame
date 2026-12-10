// herdr's two second wind rows kept equal to the pair that fires. cc's 🎛️ edits the lines too, and x-mod-stash takes a
// row only when it differs from the last one it saw: a row left behind would make a pick of its old number do nothing

/** @typedef {{ must: number, notice: number }} Pair */
/** @typedef {{ inForce: Pair, inForceAt: number, rows: Pair, rowsAt: number }} Seen what was last read, and since when it stands */

/** how long both sides stand still before a write: a press of his has reached the stash by then (it looks every 4 s),
 * and a run of 🎛️ presses is over */
export const STILL_MS = 15 * 1000;

/** @param {Pair} a @param {Pair} b */
const isSame = (a, b) => a.must === b.must && a.notice === b.notice;

/**
 * one look at both sides
 * @param {Seen | null} seen
 * @param {{ inForce: Pair, rows: Pair, isStashUp: boolean, now: number }} look `isStashUp`: a thread runs that would
 *   have taken a press; with none, a press of his waits for the next one
 * @returns {{ seen: Seen, write: Pair | null }}
 */
export function windSync(seen, { inForce, isStashUp, now, rows }) {
    const next = {
        inForce,
        inForceAt: seen && isSame(seen.inForce, inForce) ? seen.inForceAt : now,
        rows,
        rowsAt: seen && isSame(seen.rows, rows) ? seen.rowsAt : now,
    };
    // time with no thread running is no time his press had
    if (!isStashUp) return { seen: { ...next, rowsAt: now }, write: null };
    const isStill = now - Math.max(next.inForceAt, next.rowsAt) >= STILL_MS;
    return {
        seen: next,
        write: isStill && !isSame(inForce, rows) ? inForce : null,
    };
}
