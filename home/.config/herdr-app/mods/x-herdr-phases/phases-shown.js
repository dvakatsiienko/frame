// the phases shown under orbit (FRM-618 slices B, C and D): the plan of the thread focused in antenna, or every
// thread's plan in his order when the focus is on no known thread, a thread with no phases left out

import { inListOrder } from './orbit-order.js';

/** @typedef {{ name: string, phases: string[], sid: string }} PhaseGroup */

/**
 * @param {{ name: string, phases: string[], pid: number, sid: string }[]} rows the live threads
 * @param {{ focusedPid?: number | null, order: number[] | null }} seen his order is antenna's pids
 * @returns {PhaseGroup[]}
 */
export function phasesShown(rows, { focusedPid = null, order }) {
    const focused = rows.find((r) => r.pid === focusedPid);
    return inListOrder(focused ? [focused] : rows, order)
        .filter((r) => r.phases.length > 0)
        .map(({ name, phases, sid }) => ({ name, phases, sid }));
}
