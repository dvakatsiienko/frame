// the one look that goes on with no thread alive, for all our mods: herdr's own list, and with none there Claude Code's session
// records, since a background session has no tab. a record outlives a killed session, so its process is asked for too

import { psStartArgs, runningThreads } from './session-state.js';

export const ALIVE_LOOK_MS = 5000;
/** herdr may never answer a read (x-herdr-chat's `lost-reads.js`): a look is waited for only so long */
export const LOST_LOOK_MS = 10_000;

/** @typedef {{ pid: number, procStart?: string }} SessionRecord */

/**
 * @param {{ hasAgents: () => boolean, lost: () => Promise<unknown>, ps: (args: string[]) => Promise<{ code: number | null, stdout: string }>,
 *   records: () => Promise<SessionRecord[]>, said: () => unknown, say: (isAlive: boolean) => unknown }} deps `lost` ends once a look has
 *   had its time; `said`: what stands now, since another copy of the mod may have said it; `say` redraws every mod, so it hears a change alone
 * @returns {() => Promise<void>} one look
 */
export function createAliveWatch({ hasAgents, lost, ps, records, said, say }) {
  let isLooking = false;
  let unread = 0;

  /** null: no word, a record or the process list did not read */
  async function isAlive() {
    if (hasAgents()) return true;
    const threads = await records();
    if (!threads.length) return false;
    // it exits 1 when one of them is gone, its words still naming the others
    const { code, stdout } = await ps(psStartArgs(threads.map((t) => t.pid)));
    const running = runningThreads(
      threads,
      code === 0 || code === 1 ? stdout : null,
    );

    return running && running.length > 0;
  }

  return async () => {
    if (isLooking) return;
    isLooking = true;
    const word = await Promise.race([
      isAlive().catch(() => null),
      lost().then(() => null),
    ]);
    isLooking = false;
    unread = word === null ? unread + 1 : 0;
    // no word is no word that nobody is there; at rest it wakes the mods only the second time in a row, since a record half
    // written as it is read would let AFK's clock press 💨 on for nobody
    const is = word ?? (said() !== false || unread > 1);
    if (is !== said()) say(is);
  };
}
