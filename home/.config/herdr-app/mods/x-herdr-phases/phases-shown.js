// the phases shown under orbit (FRM-618 slices B, C and D): the plan of the thread he reads, the one focused in antenna,
// else the one the chat on screen shows, or every thread's plan in his order when he reads none, a thread with no phases
// left out

import { openThreadPid } from './deck-commands.js';
import { inListOrder } from './orbit-order.js';

/** @typedef {{ name: string, phases: string[], sid: string }} PhaseGroup */

/**
 * @param {{ name: string, phases: string[], pid: number, sid: string }[]} rows the live threads
 * @param {Parameters<typeof openThreadPid>[0] & { order: number[] | null }} seen his order is antenna's pids
 * @returns {PhaseGroup[]}
 */
export function phasesShown(rows, { order, ...seen }) {
  const openPid = openThreadPid(seen);
  const open = rows.find((r) => r.pid === openPid);

  return inListOrder(open ? [ open ] : rows, order)
    .filter((r) => r.phases.length > 0)
    .map(({ name, phases, sid }) => ({ name, phases, sid }));
}
