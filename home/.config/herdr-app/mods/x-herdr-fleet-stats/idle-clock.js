// AFK by itself (FRM-767): his last touch of the Mac turns 💨 on after his minutes away and off at his first touch, each
// behind its own settings row. it reads what the stash wrote (`fleet.json`) and presses through the band press file, so
// the stash stays 💨's one owner

/** @typedef {{ at: number | null, by?: 'clock' | 'hand' | null, from?: number | null, on: boolean }} Afk 💨 as fleet.json holds it */
/** @typedef {{ minutes: number, turnsOff: boolean, turnsOn: boolean }} Rows */
/** @typedef {{ at: number, isSpent: boolean, touchedAt: number }} Read one look at the clock; `isSpent`: his minutes ran out and 💨 stays off all the same */
/** @typedef {{ afkAt: number | null, at: number, on: boolean, touchedAt: number }} Pressed `afkAt`: the 💨 record it answered */

export const TICK_MS = 3000;
const MINUTE_MS = 60 * 1000;
// a press nobody has answered by then goes again: a thread's stash reads the file every 4 s
const RETRY_MS = 30 * 1000;
// a new thread skips a press older than its own first read of the file, so for this long after the first one is back, or this clock
// started, each look presses
const WAKE_MS = 30 * 1000;
const NEAR_MS = 2 * MINUTE_MS;
// 💨 that went off this soon after a touch went off by it: his line, his click
const OFF_BY_TOUCH_MS = 5000;

/** his last touch and the last moment it was heard, which our key listener writes (`schedule/jobs/x-monitor-hotkey-stats/touch.swift`) */
export const TOUCH_FILE = '.local/state/x-monitor-hotkey-stats/last-touch.json';
// the listener proves it hears every 3 s; one quiet for this long is down or deaf, and nobody knows of his touches then
const HEARS_MS = 15_000;
/** when his hands last touched the Mac; an error while nobody listens, never a guess that he is away @param {string | null} text @param {number} now */
export function touchedAtOf(text, now) {
  /** @type {{ hearsAt?: unknown, touchedAt?: unknown } | null} */
  let file = null;
  try {
    file = JSON.parse(text ?? 'null');
  } catch {}
  if (
    !file ||
    !Number.isFinite(file.touchedAt) ||
    !Number.isFinite(file.hearsAt) ||
    Math.abs(now - Number(file.hearsAt)) > HEARS_MS
  )
    throw new Error('his last touch: not hearing, see x-monitor-hotkey-stats');

  return Math.min(Number(file.touchedAt), now);
}

/** his three rows; null when the file did not read, since a row he turned off must never read as on
 * @param {{ rows?: Record<string, unknown> } | null} file @returns {Rows | null} */
export function clockRows(file) {
  if (!file) return null;
  const { rows } = file;

  return {
    minutes:
      Number.isInteger(rows?.[ 'stash.afk.clock.minutes' ]) &&
      Number(rows?.[ 'stash.afk.clock.minutes' ]) >= 1
        ? Number(rows?.[ 'stash.afk.clock.minutes' ])
        : 10,
    turnsOff: rows?.[ 'stash.afk.clock.off' ] !== false,
    turnsOn:  rows?.[ 'stash.afk.clock.on' ] === true,
  };
}

/**
 * the press a look at the clock asks for: off at a touch once 💨 is in effect; on after his minutes, once a stretch: a
 * 💨 that went off with the Mac idle, from his phone or a script, stays off until he touches it. a clock's own off was a
 * touch
 * @param {Afk} afk @param {Rows} rows @param {number} touchedAt @param {number} now @returns {boolean | null}
 */
export function pressDue(afk, rows, touchedAt, now) {
  if (afk.on)
    return typeof afk.from === 'number' && touchedAt >= afk.from ? false : null;
  const isNewStretch =
    afk.by === 'clock' || touchedAt > (afk.at ?? 0) - OFF_BY_TOUCH_MS;

  return isNewStretch && now - touchedAt >= rows.minutes * MINUTE_MS
    ? true
    : null;
}

/**
 * @param {{ after: (ms: number, run: () => void) => void, isAlive: () => boolean, now: () => number, afk: () => Promise<Afk | null>,
 *   rows: () => Promise<Rows | null>, touchedAt: () => Promise<number>, press: (on: boolean, at: number) => Promise<unknown>,
 *   log: (reason: string) => void }} deps `isAlive`: a thread is there to take a press
 */
export function createIdleClock({
  after,
  afk,
  isAlive,
  log,
  now,
  press,
  rows,
  touchedAt: readTouch,
}) {
  /** @type {Read | null} */
  let last = null;
  /** @type {Pressed | null} */
  let pressed = null;
  let hasLogged = false;
  /** no thread alive, and 💨 off or its off pressed: nothing is looked at till one is */
  let isAtRest = false;
  let wasAlive = false;
  let wokeAt = -Infinity;

  async function look() {
    const isWaking = isAlive() && !wasAlive;
    wasAlive = isAlive();
    if (isWaking) wokeAt = now();
    if (isAtRest && !wasAlive) return;
    isAtRest = false;
    const [ is, set ] = await Promise.all([ afk(), rows() ]);
    if (!is || !set) return;
    // with nobody to answer 💨 never comes by itself
    if (!is.on && !isAlive()) {
      isAtRest = true;
      last = null;

      return;
    }
    if (!(is.on ? set.turnsOff : set.turnsOn)) return;
    const at = now();
    const touchedAt = await readTouch();
    const on = pressDue(is, set, touchedAt, at);
    const isAsking = on !== null && !isAsked(is, on, touchedAt, at);
    last = {
      at,
      isSpent: !isAsking && at - touchedAt >= set.minutes * MINUTE_MS,
      touchedAt,
    };
    if (on === null || !isAsking) return;
    await press(on, at);
    pressed = { afkAt: is.at, at, on, touchedAt };
    // herdr takes this 💨 as over from here
    isAtRest = !isAlive();
  }
  /** one press a stretch away, and one 💨's off again only once the first had its time @param {Afk} is @param {boolean} on @param {number} touchedAt @param {number} at */
  const isAsked = (is, on, touchedAt, at) =>
    pressed?.on === on &&
    at - wokeAt >= WAKE_MS &&
    (on
      ? touchedAt <= pressed.touchedAt
      : pressed.afkAt === is.at && at - pressed.at < RETRY_MS);

  function tick() {
    look()
      .then(
        () => {
          hasLogged = false;
        },
        (error) => {
          if (!hasLogged) log(String(error?.message ?? error));
          hasLogged = true;
        },
      )
      .finally(() => after(TICK_MS, tick));
  }

  return {
    /** whether it looks at nothing, so the hold and the dark screens may rest with it */
    isAtRest:   () => isAtRest,
    /** whether it asked for this 💨 to go off, so one no thread is left to end is over all the same @param {Afk} is */
    isOffAsked: (is) => pressed?.on === false && pressed.afkAt === is.at,
    /**
     * whether its next on may come in the next moments: the Mac's own lock is set to the same minutes, and would win. a
     * clock that cannot read the Mac is waited for no longer than a minute @param {Rows} set
     */
    isOnNear(set) {
      // spent: this stretch had its on, so a 💨 gone off again inside it is not coming back
      if (!set.turnsOn || !last || last.isSpent) return false;
      const due = last.touchedAt + set.minutes * MINUTE_MS;

      return now() >= due - NEAR_MS && now() < due + MINUTE_MS;
    },
    start: tick,
  };
}
