// the one look that goes on with no thread alive, for all our mods: herdr's own list, and with none there Claude Code's session
// records, since a background session has no tab. a record outlives a killed session, so its process is asked for too

import { psStartArgs, runningThreads } from './session-state.js';

export const ALIVE_LOOK_MS = 5000;

/** @typedef {{ pid: number, procStart?: string }} SessionRecord */

/**
 * @param {{ hasAgents: () => boolean, ps: (args: string[]) => Promise<{ code: number | null, stdout: string }>,
 *   records: () => Promise<SessionRecord[]>, say: (isAlive: boolean) => unknown }} deps `say` redraws every mod, so it hears a change alone
 * @returns {() => Promise<void>} one look
 */
export function createAliveWatch({ hasAgents, ps, records, say }) {
  /** @type {boolean | null} */
  let said = null;
  let isLooking = false;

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

    return running === null || running.length > 0;
  }

  return async () => {
    if (isLooking) return;
    isLooking = true;
    // what does not read is no word that nobody is there
    const is = await isAlive().catch(() => true);
    isLooking = false;
    if (is === said) return;
    said = is;
    say(is);
  };
}
