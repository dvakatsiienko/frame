// AFK keeps the Mac open (FRM-784): while his row is on and 💨 is in effect, each tick starts a hold on the display and on
// sleep that ends by itself, the next one starting before it does. nothing is kept or stopped, so a herdr that quits, a
// reload or a 💨 that ends leaves no hold behind

/** @typedef {import('./idle-clock.js').Afk} Afk */

export const HOLD_TICK_MS = 7000;
// longer than a tick, and no longer than his Mac may stay open once 💨 ends
const HOLD_S = 10;
export const HOLD_ARGS = [ '-d', '-i', '-t', String(HOLD_S) ];
export const HOLD_ROW = 'stash.afk.holds-mac';

/** @param {Afk | null | undefined} afk @param {{ rows?: Record<string, unknown> } | null} file @param {number} now */
export const isHoldDue = (afk, file, now) =>
  file?.rows?.[ HOLD_ROW ] === true &&
  afk?.on === true &&
  typeof afk.from === 'number' &&
  now >= afk.from;

/**
 * @param {{ afk: () => Promise<Afk | null | undefined>, file: () => Promise<{ rows?: Record<string, unknown> } | null>,
 *   hold: () => Promise<{ code: number | null, stderr: string }>, log: (reason: string) => void, now: () => number }} deps
 * @returns {() => Promise<void>} one tick
 */
export function createMacHold({ afk, file, hold, log, now }) {
  let hasLogged = false;

  return async () => {
    try {
      if (!isHoldDue(...(await Promise.all([ afk(), file() ])), now())) return;
      const { code, stderr } = await hold();
      if (code !== 0) throw new Error(stderr.trim() || `exit ${ code }`);
      hasLogged = false;
    } catch (error) {
      if (!hasLogged) log(`the Mac is not held open: ${ error }`);
      hasLogged = true;
    }
  };
}
