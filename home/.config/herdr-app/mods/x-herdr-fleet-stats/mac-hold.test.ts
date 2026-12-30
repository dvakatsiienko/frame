import { expect, test } from 'vitest';

import { createIdleClock } from './idle-clock.js';
import {
  createMacHold,
  HOLD_ARGS,
  HOLD_ROW,
  HOLD_TICK_MS,
  isPowerOf,
} from './mac-hold.js';

// FRM-784: a Mac left open while he is not away, or one that locks before 💨 comes by itself, is the break only these catch
const MIN = 60_000;
const FROM = 1000 * MIN;
const ON = { at: FROM, by: 'hand' as 'clock' | 'hand', from: FROM, on: true };
const OFF = { ...ON, from: null, on: false };
type Afk = Omit<typeof ON, 'from'> & { from: number | null };
const ROW = { [ HOLD_ROW ]: true };
const CLOCK_ON = { 'stash.afk.clock.on': true };

/** the real clock and the hold over one fake Mac; `holds`: when each hold started, in minutes from the start */
function rig(rows: Record<string, unknown> | null, afk: Afk | null) {
  const at = {
    afk,
    asked:     0,
    isAlive:   true,
    isUnread:  false,
    now:       FROM,
    onPress:   (_on: boolean) => {},
    power:     async () => "Now drawing from 'AC Power'\n -InternalBattery-0 80%",
    pressed:   [] as boolean[],
    rows,
    touchedAt: FROM,
  };
  const codes: number[] = [];
  const holds: number[] = [];
  const logs: string[] = [];
  let due = () => {};
  const file = async () => (at.rows ? { rows: at.rows } : null);
  const clock = createIdleClock({
    afk:   async () => at.afk,
    after: (_ms, run) => {
      due = run;
    },
    isAlive: () => at.isAlive,
    log:     () => {},
    now:     () => at.now,
    press:   async (on) => {
      at.pressed.push(on);
      at.onPress(on);
    },
    rows: async () => ({
      minutes:  10,
      turnsOff: true,
      turnsOn:  at.rows?.[ 'stash.afk.clock.on' ] === true,
    }),
    touchedAt: async () => {
      if (at.isUnread) throw new Error('unread');

      return at.touchedAt;
    },
  });
  const tick = createMacHold({
    afk: async () => {
      at.asked += 1;

      return at.afk;
    },
    clock,
    file,
    hold: async () => {
      holds.push((at.now - FROM) / MIN);

      return { code: codes.shift() ?? 0, stderr: 'refused' };
    },
    isOnPower: async () => isPowerOf(await at.power()),
    log:       (reason) => logs.push(reason),
    now:       () => at.now,
  });
  clock.start();
  /** time passes, the clock and the hold looking every 4 s */
  const pass = async (minutes: number) => {
    for (const end = at.now + minutes * MIN; at.now < end;) {
      await new Promise((done) => setImmediate(done));
      due();
      await tick();
      at.now += HOLD_TICK_MS;
    }
  };

  return { at, codes, holds, logs, pass };
}

test.each<[string, Afk | null, Record<string, unknown> | null, boolean]>([
  [ 'his row on, 💨 in effect', ON, ROW, true ],
  [ '💨 on by the clock', { ...ON, by: 'clock' }, ROW, true ],
  [ 'inside his press’s grace', { ...ON, from: FROM + 2 * MIN }, ROW, false ],
  [ '💨 on with no start written', { ...ON, from: null }, ROW, false ],
  [ '💨 off, no clock', OFF, ROW, false ],
  [ 'no 💨 written yet', null, ROW, false ],
  [ 'his row off', ON, { [ HOLD_ROW ]: false }, false ],
  [ 'his row never set', ON, {}, false ],
  [ 'a settings file that does not read', ON, null, false ],
])('%s', async (_name, afk, rows, isHeld) => {
  const r = rig(rows, afk);
  r.at.touchedAt = FROM - MIN;
  await r.pass(1);
  expect(r.holds.length > 0).toBe(isHeld);
});

test.each<[string, () => Promise<string>]>([
  [ 'on battery', async () => "Now drawing from 'Battery Power'\n 80%" ],
  [ 'with an answer that names no source', async () => '' ],
  [ 'with a power read that fails', () => Promise.reject(new Error('no pmset')) ],
])(
  '%s the hold is let go at once, and taken up on power again',
  async (_name, power) => {
    const r = rig(ROW, ON);
    const onPower = r.at.power;
    r.at.touchedAt = FROM - MIN;
    await r.pass(1);
    const before = r.holds.length;
    r.at.power = power;
    await r.pass(1);
    const without = r.holds.length;
    r.at.power = onPower;
    await r.pass(1);
    expect([ before > 0, without, r.holds.length > without ]).toEqual([
      true,
      before,
      true,
    ]);
  },
);

test('with no thread alive 💨 holds the Mac until its off is pressed, then nothing is held or read', async () => {
  const r = rig({ ...ROW, ...CLOCK_ON }, ON);
  r.at.onPress = () => {
    r.at.afk = OFF;
  };
  r.at.isAlive = false;
  r.at.touchedAt = FROM - MIN;
  await r.pass(2);
  const held = r.holds.length;
  r.at.touchedAt = r.at.now;
  await r.pass(1);
  const atOff = [ r.holds.length, r.at.asked ];
  await r.pass(30);
  expect([ held > 20, r.at.pressed, [ r.holds.length, r.at.asked ]]).toEqual([
    true,
    [ false ],
    atOff,
  ]);
});

test('a hold ends by itself, and outlives a tick that failed', () => {
  expect(HOLD_ARGS.slice(0, 3)).toEqual([ '-d', '-i', '-t' ]);
  expect(Number(HOLD_ARGS[ 3 ]) * 1000).toBeGreaterThan(2 * HOLD_TICK_MS);
  // his Mac locks as before 10 s after 💨 ends (exit 4)
  expect(Number(HOLD_ARGS[ 3 ])).toBeLessThanOrEqual(10);
});

test('with 💨 coming by itself the Mac is held before its own lock, and no longer once 💨 stays away', async () => {
  const r = rig({ ...ROW, ...CLOCK_ON }, OFF);
  await r.pass(30);
  const [ first = 0 ] = r.holds;
  const last = r.holds.at(-1) ?? 0;
  expect([ first >= 8, first < 9, last >= 10, last < 11, r.at.pressed ]).toEqual([
    true,
    true,
    true,
    true,
    [ true ],
  ]);
});

// 💨 came by itself, and he ended it at once from his phone or at the Mac: the hold went on up to 59 s
test.each<[string, number, boolean]>([
  [ 'from his phone, 10 s in', 10, false ],
  [ 'from his phone, 50 s in', 50, false ],
  [ 'by his hand, 10 s in', 10, true ],
])(
  'a 💨 that came by itself and went off again %s holds no longer',
  async (_name, seconds, isTouch) => {
    const r = rig({ ...ROW, ...CLOCK_ON }, OFF);
    r.at.onPress = (on) => {
      r.at.afk = { at: r.at.now, by: 'clock', from: r.at.now, on };
    };

    while (!r.at.pressed.length) await r.pass(HOLD_TICK_MS / MIN);
    await r.pass(seconds / 60);
    const offAt = (r.at.now - FROM) / MIN;
    if (isTouch) r.at.touchedAt = r.at.now;
    r.at.afk = { at: r.at.now, by: 'hand', from: null, on: false };
    await r.pass(5);
    expect((r.holds.at(-1) ?? 0) - offAt).toBeLessThanOrEqual(
      HOLD_TICK_MS / MIN,
    );
  },
);

test('«turns on by itself» switched off lets the wait for it go at once', async () => {
  const r = rig({ ...ROW, ...CLOCK_ON }, OFF);
  await r.pass(9);
  const before = r.holds.length;
  r.at.rows = ROW;
  await r.pass(5);
  expect([ before > 0, r.holds.length ]).toEqual([ true, before ]);
});

test('a clock that cannot read the Mac any more holds it a minute past its time at most', async () => {
  const r = rig({ ...ROW, ...CLOCK_ON }, OFF);
  await r.pass(1);
  r.at.isUnread = true;
  await r.pass(60);
  expect(r.holds.at(-1)).toBeLessThan(11);
});

test('a 💨 no thread is left to end is over at his touch', async () => {
  const r = rig(ROW, ON);
  r.at.touchedAt = FROM - MIN;
  await r.pass(5);
  r.at.touchedAt = r.at.now;
  await r.pass(20);
  expect(r.holds.at(-1)).toBeLessThan(5.2);
});

test('a hold that fails is logged once, tried at every tick, and logged again after a good one', async () => {
  const r = rig(ROW, ON);
  r.at.touchedAt = FROM - MIN;
  r.codes.push(1, 1, 0, 1);
  await r.pass((4 * HOLD_TICK_MS) / MIN);
  expect([ r.holds.length, r.logs.length ]).toEqual([ 4, 2 ]);
});
