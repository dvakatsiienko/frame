// AFK by itself (FRM-767): the Mac's idle clock turns 💨 on after his minutes away and off at his first touch, each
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
const NEAR_MS = 2 * MINUTE_MS;
// 💨 that went off this soon after a touch went off by it: his line, his click
const OFF_BY_TOUCH_MS = 5000;

// each input device's page, use and last event, off the Mac's own log of what its devices sent. an event a program posts
// enters past the devices, so an agent's click or key is in none of them, while `CGEventSourceSecondsSinceLastEventType`
// and `ioreg`'s HIDIdleTime both take it for a touch (probed 21 Dec)
export const DEVICE_EVENTS = String.raw`
/^\t\t\t<key>/ { key = $0; gsub(/^\t\t\t<key>|<\/key>$/, "", key); if (key == "Built-In") { at = ""; use = "" } next }
key == "EventLog" && /<string>[0-9][0-9][0-9][0-9]-/ { v = $0; gsub(/.*<string>|<\/string>.*/, "", v); if (v > at) at = v; next }
/^\t\t\t<integer>/ { v = $0; gsub(/[^0-9]/, "", v); if (key == "PrimaryUsage") use = v; if (key == "PrimaryUsagePage" && at != "") print v, use, at }`;
export const TOUCH_READ = [
  '-c',
  `/usr/bin/hidutil dump services | /usr/bin/awk '${ DEVICE_EVENTS }'`,
];
// a mouse, a keyboard, a trackpad; never the light sensor, a headset's button or a lid
const HANDS = /^(?:1 2|1 6|13 12) (\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)\.(\d{3})/;
const HOUR_MS = 60 * MINUTE_MS;
/**
 * the log's stamps are local with no zone, so in the hour the clocks run twice one names two moments: the later, once it has come
 * @param {number} at @param {number} now
 */
const inItsHour = (at, now) =>
  at + HOUR_MS <= now &&
  new Date(at).getHours() === new Date(at + HOUR_MS).getHours()
    ? at + HOUR_MS
    : at;
/** when his hands last touched the Mac @param {{ code: number | null, stdout: string, stderr: string }} out */
export function touchedAtOf(out, now = Date.now()) {
  const times = out.stdout.split('\n').flatMap((line) => {
    const [ y, mo, d, h, mi, s, ms ] = (HANDS.exec(line) ?? [])
      .slice(1)
      .map(Number);

    return y && mo
      ? [ inItsHour(new Date(y, mo - 1, d, h, mi, s, ms).getTime(), now) ]
      : [];
  });
  if (!times.length)
    throw new Error(
      `last touch unread: ${ out.stderr.trim() || 'no device named one' }`,
    );

  return Math.max(...times);
}

// the dump above holds every mouse move and key back for about 0.6 s, so while he works it runs this rarely
const ROUGH_MS = 10 * MINUTE_MS;
export const IDLE_ARGS = [
  '-c',
  'IOHIDSystem',
  '-r',
  '-k',
  'HIDIdleTime',
  '-d',
  '1',
];
/** how long the Mac had no event at all, a program's own too @param {{ stdout: string }} out */
export function idleMsOf(out) {
  const ns = /"HIDIdleTime" = (\d+)/.exec(out.stdout)?.[ 1 ];
  if (!ns) throw new Error('idle time unread');

  return Number(ns) / 1e6;
}

/**
 * his last touch with as few dumps as it takes: none while nothing at all moved since the last one, or since `after`, the time
 * that decides for who asks. `isRough`: right after a touch of his, any event passes for his until the next dump
 * @param {{ dump: () => Promise<number>, idleMs: () => Promise<number>, now: () => number }} deps
 * @returns {(how?: { after?: number, isRough?: boolean }) => Promise<number>}
 */
export function createTouchRead({ dump, idleMs, now }) {
  /** @type {{ at: number, touchedAt: number } | null} */
  let last = null;

  return async ({ after, isRough = false } = {}) => {
    const at = now();
    const movedAt =
      last || after !== undefined ? at - (await idleMs().catch(() => 0)) : at;
    if (after !== undefined && movedAt <= after) return movedAt;
    if (last && at >= last.at) {
      if (movedAt <= last.at) return last.touchedAt;
      const wasHis = last.at - last.touchedAt < ROUGH_MS;
      if (isRough && wasHis && at - last.at < ROUGH_MS) return movedAt;
    }
    const touchedAt = await dump();
    last = { at, touchedAt };

    return touchedAt;
  };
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
 * whether this tick asks the Mac at all: 💨 off, only once his minutes could have run out; on, only while in effect
 * @param {Afk} afk @param {Rows} rows @param {Read | null} last @param {number} now
 */
export function isReadDue(afk, rows, last, now) {
  if (afk.on)
    return rows.turnsOff && typeof afk.from === 'number' && now >= afk.from;
  if (!rows.turnsOn) return false;
  if (!last) return true;
  const from = last.isSpent ? last.at : last.touchedAt;

  return now >= from + rows.minutes * MINUTE_MS;
}

/**
 * the press a look at the clock asks for: off at a touch once 💨 is in effect; on after his minutes, once a stretch: a
 * 💨 that went off with the Mac idle, from his phone or a script, stays off until he touches it. a clock's own off was a
 * touch
 * @param {Afk} afk @param {Rows} rows @param {number} touchedAt @param {number} now @returns {boolean | null}
 */
export function pressDue(afk, rows, touchedAt, now) {
  if (afk.on) return touchedAt >= Number(afk.from) ? false : null;
  const isNewStretch =
    afk.by === 'clock' || touchedAt > (afk.at ?? 0) - OFF_BY_TOUCH_MS;

  return isNewStretch && now - touchedAt >= rows.minutes * MINUTE_MS
    ? true
    : null;
}

/**
 * @param {{ after: (ms: number, run: () => void) => void, now: () => number, afk: () => Promise<Afk | null>,
 *   rows: () => Promise<Rows | null>, touchedAt: () => Promise<number>, press: (on: boolean, at: number) => Promise<unknown>,
 *   log: (reason: string) => void }} deps
 */
export function createIdleClock({
  after,
  afk,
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

  async function look() {
    const [ is, set ] = await Promise.all([ afk(), rows() ]);
    if (!is || !set) return;
    if (!isReadDue(is, set, last, now())) return;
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
  }
  /** one press a stretch away, and one 💨's off again only once the first had its time @param {Afk} is @param {boolean} on @param {number} touchedAt @param {number} at */
  const isAsked = (is, on, touchedAt, at) =>
    pressed?.on === on &&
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
