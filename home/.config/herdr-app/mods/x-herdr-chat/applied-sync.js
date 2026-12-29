// herdr's rows that cc's 🎛️ edits too, kept equal to the values the stash applies. x-mod-stash takes a row only when it
// differs from the last one it saw: a row left behind would make a pick of its old value do nothing

/** @typedef {Record<string, unknown>} Rows by row name, every look in the same order */
/** @typedef {{ at: number, inForce: Rows, inForceAt: number, isStashUp: boolean, rows: Rows, rowsAt: number }} Seen what was last read, when, and since when it stands */

/** how long both sides stand still before a write: a press of his has reached the stash by then (it looks every 4 s),
 * and a run of 🎛️ presses is over */
export const STILL_MS = 15 * 1000;

/** @param {Rows} a @param {Rows} b */
const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * one look at both sides
 * @param {Seen | null} seen
 * @param {{ inForce: Rows, rows: Rows, isStashUp: boolean, now: number }} look `isStashUp`: a thread runs that would
 *   have taken a press; with none, a press of his waits for the next one
 * @returns {{ seen: Seen, write: Rows | null }}
 */
export function appliedSync(seen, { inForce, isStashUp, now, rows }) {
  // nobody looked for a while: the mods rested with no thread alive, and a new thread has not read his rows yet
  const last = seen && now - seen.at <= STILL_MS ? seen : null;
  const next = {
    at:        now,
    inForce,
    inForceAt: last && isSame(last.inForce, inForce) ? last.inForceAt : now,
    isStashUp,
    rows,
    // time with no thread running is no time his press had
    rowsAt:
      isStashUp && last?.isStashUp && isSame(last.rows, rows)
        ? last.rowsAt
        : now,
  };
  if (!isStashUp) return { seen: next, write: null };
  const isStill = now - Math.max(next.inForceAt, next.rowsAt) >= STILL_MS;

  return {
    seen:  next,
    write: isStill && !isSame(inForce, rows) ? inForce : null,
  };
}
