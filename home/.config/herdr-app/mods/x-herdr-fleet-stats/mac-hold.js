// AFK keeps the Mac open (FRM-784): on power, while his row is on and 💨 is in effect, each tick starts a hold on the display and on
// sleep that ends by itself, the next one starting before it does. nothing is kept or stopped, so a herdr that quits, a
// reload or a 💨 that ends leaves no hold behind

import { clockRows } from './idle-clock.js';

/** @typedef {import('./idle-clock.js').Afk} Afk */
/** @typedef {Pick<ReturnType<typeof import('./idle-clock.js').createIdleClock>, 'isAtRest' | 'isOffAsked' | 'isOnNear'>} Clock */
/** @typedef {{ rows?: Record<string, unknown> } | null} SettingsFile */

// a hold outlives two ticks, so one that could not read its files leaves no gap
export const HOLD_TICK_MS = 4000;
// no longer than his Mac may stay open once 💨 ends
const HOLD_S = 10;
export const HOLD_ARGS = [ '-d', '-i', '-t', String(HOLD_S) ];
export const POWER_ARGS = [ '-g', 'batt' ];
export const HOLD_ROW = 'stash.afk.holds-mac';

/** what `pmset -g batt` says the Mac runs on; an answer it cannot read is no power @param {string} said */
export const isPowerOf = (said) => said.includes("drawing from 'AC Power'");

/** @param {Afk | null | undefined} afk @param {SettingsFile} file @param {Clock} clock @param {number} now */
export function isHoldDue(afk, file, clock, now) {
  const rows = clockRows(file);
  if (!afk || !rows || file?.rows?.[ HOLD_ROW ] !== true) return false;
  if (!afk.on) return clock.isOnNear(rows);

  return (
    typeof afk.from === 'number' && now >= afk.from && !clock.isOffAsked(afk)
  );
}

/**
 * @param {{ afk: () => Promise<Afk | null | undefined>, clock: Clock, file: () => Promise<SettingsFile>,
 *   hold: () => Promise<{ code: number | null, stderr: string }>, isOnPower: () => Promise<boolean>, log: (reason: string) => void, now: () => number }} deps
 * @returns {() => Promise<void>} one tick
 */
export function createMacHold({ afk, clock, file, hold, isOnPower, log, now }) {
  let hasLogged = false;

  return async () => {
    if (clock.isAtRest()) return;
    try {
      const [ is, set ] = await Promise.all([ afk(), file() ]);
      if (!isHoldDue(is, set, clock, now()) || !(await isOnPower())) return;
      const { code, stderr } = await hold();
      if (code !== 0) throw new Error(stderr.trim() || `exit ${ code }`);
      hasLogged = false;
    } catch (error) {
      if (!hasLogged) log(`the Mac is not held open: ${ error }`);
      hasLogged = true;
    }
  };
}
