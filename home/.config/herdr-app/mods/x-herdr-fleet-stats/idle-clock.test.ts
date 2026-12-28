import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import {
  clockRows,
  createIdleClock,
  TICK_MS,
  touchedAtOf,
} from './idle-clock.js';

// FRM-767 exits 4 and 5: the Mac's idle clock over a fake one, the stash a stand-in that takes a press at the next tick
const MIN = 60_000;
const T0 = 1_000 * MIN;
type By = 'clock' | 'hand';
type Afk = { at: number; by: By; from: number | null; on: boolean };
function rig(
  rows: Record<string, unknown> = { 'stash.afk.clock.on': true },
  afk: Partial<Afk> = {},
) {
  let now = T0;
  let touchedAt = T0;
  let due: (() => void) | null = null;
  const logs: string[] = [];
  const presses: { by: By; on: boolean }[] = [];
  const s = {
    afk:        { at: 0, by: 'hand', from: null, on: false, ...afk } as Afk,
    isAlive:    true,
    isStashUp:  true,
    pressError: null as Error | null,
    rows:       rows as Record<string, unknown> | null,
  };
  const readTouch = vi.fn(async () => touchedAt);
  const readRows = vi.fn(async () =>
    clockRows(s.rows ? { rows: s.rows } : null),
  );
  const press = (by: By, on: boolean, at = now) => {
    presses.push({ by, on });
    if (!s.isStashUp) return;
    s.afk = {
      at,
      by,
      from: on ? at + (by === 'hand' ? 30_000 : 0) : null,
      on,
    };
  };
  /** herdr started again, or the mod landed again */
  const reload = () =>
    createIdleClock({
      afk:   async () => s.afk,
      after: (_ms, run) => {
        due = run;
      },
      isAlive: () => s.isAlive,
      log:     (reason) => logs.push(reason),
      now:     () => now,
      press:   async (on, at) => {
        if (s.pressError) throw s.pressError;
        press('clock', on, at);
      },
      rows:      readRows,
      touchedAt: readTouch,
    }).start();
  reload();
  const settle = () => new Promise((done) => setImmediate(done));
  /** time passes with his hands off, a tick at a time; `isMoving`: his hands on the mouse all the while */
  const pass = async (ms: number, isMoving = false) => {
    await settle();

    for (const end = now + ms; now < end;) {
      now += TICK_MS;
      if (isMoving) touch();
      due?.();
      await settle();
    }
  };
  const touch = () => {
    touchedAt = now;
  };
  /** the Mac asleep: time passes, no tick runs */
  const sleep = (ms: number) => {
    now += ms;
  };

  return {
    logs,
    pass,
    press,
    presses,
    readRows,
    readTouch,
    reload,
    s,
    sleep,
    touch,
  };
}

describe('💨 on by itself', () => {
  test('after his minutes with no touch, and not before', async () => {
    const r = rig();
    await r.pass(9 * MIN);
    const early = r.s.afk.on;
    await r.pass(MIN + TICK_MS);
    expect([ early, r.s.afk.on, r.presses ]).toEqual([
      false,
      true,
      [{ by: 'clock', on: true }],
    ]);
  });

  test('never while its row is off, which is how it lands', async () => {
    const r = rig({});
    await r.pass(60 * MIN);
    expect([ r.presses, r.readTouch.mock.calls.length ]).toEqual([[], 0 ]);
  });

  test('ended by a line he sent while the Mac stays idle, it does not come back until a touch and his minutes again', async () => {
    const r = rig();
    await r.pass(11 * MIN);
    r.press('hand', false);
    await r.pass(60 * MIN);
    const isBackAlone = r.s.afk.on;
    r.touch();
    await r.pass(11 * MIN);
    expect([ isBackAlone, r.s.afk.on ]).toEqual([ false, true ]);
  });

  test('ended from his phone, it stays off through a night the Mac slept', async () => {
    const r = rig();
    await r.pass(60 * MIN);
    r.press('hand', false);
    r.sleep(480 * MIN);
    await r.pass(60 * MIN);
    expect(r.s.afk.on).toBe(false);
  });

  test('a reloaded herdr leaves off what he ended since his last touch', async () => {
    const r = rig(undefined, { at: T0 + MIN, by: 'hand' });
    await r.pass(60 * MIN);
    expect(r.presses).toEqual([]);
  });

  test('a line he typed on his way out ends it, and it comes back after his minutes', async () => {
    const r = rig({
      'stash.afk.clock.off': false,
      'stash.afk.clock.on':  true,
    });
    await r.pass(11 * MIN);
    r.touch();
    r.press('hand', false);
    await r.pass(11 * MIN);
    expect(r.s.afk.on).toBe(true);
  });

  test('ended by his touch, it comes back after his minutes', async () => {
    const r = rig();
    await r.pass(11 * MIN);
    r.touch();
    await r.pass(TICK_MS);
    const isOff = !r.s.afk.on;
    await r.pass(11 * MIN);
    expect([ isOff, r.s.afk.on ]).toEqual([ true, true ]);
  });

  test('new minutes rule the next look, with no restart', async () => {
    const r = rig();
    await r.pass(3 * MIN);
    r.s.rows = { 'stash.afk.clock.minutes': 4, 'stash.afk.clock.on': true };
    await r.pass(MIN + TICK_MS);
    expect(r.s.afk.on).toBe(true);
  });

  test('a press no thread takes is written once a stretch', async () => {
    const r = rig();
    r.s.isStashUp = false;
    await r.pass(60 * MIN);
    expect(r.presses).toHaveLength(1);
  });

  test('not hearing for an hour turns nothing on, his minutes count from what is heard then', async () => {
    const r = rig();
    r.readTouch.mockRejectedValue(new Error('not hearing'));
    await r.pass(60 * MIN);
    expect([ r.presses, r.logs ]).toEqual([[], [ 'not hearing' ]]);
    r.touch();
    const heard = T0 + 60 * MIN;
    r.readTouch.mockImplementation(async () => heard);
    await r.pass(9 * MIN);
    expect(r.presses).toEqual([]);
    await r.pass(MIN + TICK_MS);
    expect(r.presses).toHaveLength(1);
  });
});

describe('💨 off by itself', () => {
  test('at a touch, one look after a clock press', async () => {
    const r = rig();
    await r.pass(11 * MIN);
    r.touch();
    await r.pass(TICK_MS);
    expect(r.s.afk.on).toBe(false);
  });

  test('his own press holds through its grace, steady movement never past it', async () => {
    const r = rig({});
    r.press('hand', true);
    await r.pass(27_000, true);
    const inGrace = r.s.afk.on;
    await r.pass(2 * TICK_MS, true);
    expect([ inGrace, r.s.afk.on ]).toEqual([ true, false ]);
  });

  test('his own press stays while no hand touches the Mac', async () => {
    const r = rig({});
    r.press('hand', true);
    await r.pass(60 * MIN);
    expect(r.s.afk.on).toBe(true);
  });

  test.each([
    [ '', false ],
    [ ', herdr started again since', true ],
  ])(
    'a Mac that slept and woke by itself is no touch, a touch after it is%s',
    async (_name, isReloaded) => {
      const r = rig({});
      r.press('hand', true);
      // the lid closed inside the grace
      await r.pass(3 * TICK_MS);
      r.sleep(120 * MIN);
      if (isReloaded) r.reload();
      await r.pass(MIN);
      r.sleep(120 * MIN);
      await r.pass(MIN);
      const isStillAway = r.s.afk.on;
      r.touch();
      await r.pass(TICK_MS);
      expect([ isStillAway, r.s.afk.on ]).toEqual([ true, false ]);
    },
  );

  test('a touch that wakes a Mac put to sleep inside the grace ends it at once', async () => {
    const r = rig({});
    r.press('hand', true);
    await r.pass(3 * TICK_MS);
    r.sleep(120 * MIN);
    r.touch();
    await r.pass(TICK_MS);
    expect(r.s.afk.on).toBe(false);
  });

  test('never while its settings file does not read, an off row of his included', async () => {
    const r = rig({ 'stash.afk.clock.off': false });
    r.press('hand', true);
    r.s.rows = null;
    await r.pass(5 * MIN, true);
    expect(r.presses).toHaveLength(1);
  });

  test('never while its row is off', async () => {
    const r = rig({ 'stash.afk.clock.off': false });
    r.press('hand', true);
    await r.pass(5 * MIN, true);
    expect(r.s.afk.on).toBe(true);
  });

  test('his next press within half a minute of an off ends at a touch as fast as the first', async () => {
    const r = rig({});
    r.press('hand', true);
    r.s.afk.from = r.s.afk.at;
    await r.pass(TICK_MS);
    r.touch();
    await r.pass(TICK_MS);
    r.press('hand', true);
    r.s.afk.from = r.s.afk.at;
    await r.pass(TICK_MS);
    r.touch();
    await r.pass(TICK_MS);
    expect(r.presses.map((p) => p.on)).toEqual([ true, false, true, false ]);
  });

  test('a press nobody took goes again', async () => {
    const r = rig({});
    r.press('hand', true);
    await r.pass(MIN);
    r.s.isStashUp = false;
    await r.pass(MIN, true);
    expect(r.presses.length).toBeGreaterThan(2);
  });
});

describe('a look that fails', () => {
  test('is logged once however often it does, and 💨 still comes on once the Mac answers', async () => {
    const r = rig();

    for (let i = 0; i < 2; i++)
      r.readTouch.mockRejectedValueOnce(new Error('no answer'));
    await r.pass(2 * TICK_MS);
    expect(r.logs).toEqual([ 'no answer' ]);
    await r.pass(11 * MIN);
    expect([ r.s.afk.on, r.logs.length ]).toEqual([ true, 1 ]);
  });

  test('one that fails again after a good one is logged again', async () => {
    const r = rig();
    r.readTouch.mockRejectedValueOnce(new Error('first'));
    await r.pass(MIN);
    r.readTouch.mockRejectedValueOnce(new Error('second'));
    await r.pass(12 * MIN);
    expect(r.logs).toEqual([ 'first', 'second' ]);
  });

  test('a press that could not be written goes again at the next look', async () => {
    const r = rig();
    r.s.pressError = new Error('disk full');
    await r.pass(11 * MIN);
    const failed = [ r.s.afk.on, r.logs ];
    r.s.pressError = null;
    await r.pass(11 * MIN);
    expect([ failed, r.s.afk.on ]).toEqual([[ false, [ 'disk full' ]], true ]);
  });
});

test.each([
  [ undefined, 10 ],
  [ 0, 10 ],
  [ 2.5, 10 ],
  [ '5', 10 ],
  [ 1, 1 ],
  [ 25, 25 ],
])('his minutes set to %s read as %i', (set, minutes) => {
  expect(clockRows({ rows: { 'stash.afk.clock.minutes': set } })?.minutes).toBe(
    minutes,
  );
});

describe('with no thread alive', () => {
  test('💨 stays off past his minutes, one look and no more, and comes again once one is', async () => {
    const r = rig();
    r.s.isAlive = false;
    await r.pass(60 * MIN);
    const atRest = [ r.presses.length, r.readRows.mock.calls.length ];
    r.s.isAlive = true;
    await r.pass(TICK_MS);
    expect([ atRest, r.s.afk.on ]).toEqual([[ 0, 1 ], true ]);
  });

  test('a thread that starts while he is away gets 💨 though its stash missed the first press', async () => {
    const r = rig();
    r.s.isAlive = false;
    await r.pass(60 * MIN);
    r.s.isAlive = true;
    r.s.isStashUp = false;
    await r.pass(2 * TICK_MS);
    r.s.isStashUp = true;
    await r.pass(TICK_MS);
    expect(r.s.afk.on).toBe(true);
  });

  test('a thread back before the clock rested gets the off press anew at once', async () => {
    const r = rig();
    await r.pass(11 * MIN);
    r.s.isStashUp = false;
    r.touch();
    // the last thread closed, and herdr's look has not seen it yet
    await r.pass(TICK_MS);
    r.s.isAlive = false;
    await r.pass(TICK_MS);
    r.s.isAlive = true;
    await r.pass(TICK_MS);
    r.s.isStashUp = true;
    await r.pass(TICK_MS);
    expect(r.s.afk.on).toBe(false);
  });

  test.each([
    [ 'twenty minutes', 20 * MIN ],
    [ 'seconds', 3 * TICK_MS ],
  ])(
    'his touch presses 💨 off once, and a thread %s later gets the press anew at once',
    async (_name, later) => {
      const r = rig();
      await r.pass(11 * MIN);
      r.s.isAlive = false;
      r.s.isStashUp = false;
      // on with nobody there: it still waits for his touch
      await r.pass(20 * MIN);
      r.touch();
      await r.pass(later);
      const offs = r.presses.filter((p) => !p.on).length;
      r.s.isAlive = true;
      // herdr lists the thread before its stash reads its first press
      await r.pass(TICK_MS);
      r.s.isStashUp = true;
      await r.pass(TICK_MS);
      expect([ offs, r.s.afk.on ]).toEqual([ 1, false ]);
    },
  );
});

describe('his last touch, as the key listener wrote it', () => {
  const at = (touchedAt: unknown, hearsAt: unknown) =>
    JSON.stringify({ hearsAt, touchedAt });

  test.each([
    [
      'an old touch, the listener well',
      at(T0 - 60 * MIN, T0 - 3000),
      T0 - 60 * MIN,
    ],
    [ 'a touch ahead of now', at(T0 + 100, T0), T0 ],
  ])('%s is his', (_name, text, touchedAt) => {
    expect(touchedAtOf(text, T0)).toBe(touchedAt);
  });

  test.each([
    [ 'no file', null ],
    [ 'a cut file', '{"touchedAt":' ],
    [ 'no object', 'null' ],
    [ 'a word for a time', at('now', T0) ],
    [ 'no proof that it hears', at(T0, undefined) ],
    [ 'a listener quiet for 16 s', at(T0, T0 - 16_000) ],
    [ 'a clock set back', at(T0, T0 + 16_000) ],
  ])('%s is not hearing, never him away', (_name, text) => {
    expect(() => touchedAtOf(text, T0)).toThrow('not hearing');
  });

  // the stash asks the same before it takes a line as typed by him, and none of the three can import another
  test('herdr, the stash and the listener name one file', () => {
    const read = (path: string) =>
      readFileSync(join(import.meta.dirname, '../../../../..', path), 'utf8');
    const own = /TOUCH_FILE = '([^']*)'/.exec(
      readFileSync(join(import.meta.dirname, 'idle-clock.js'), 'utf8'),
    )?.[ 1 ];
    expect(own).toBeDefined();
    expect(
      read('home/.claude/plugin-x/mods/x-mod-stash/hooks/script-line.ts'),
    ).toContain(`TOUCH_FILE = '${ own }'`);
    const jobs = 'schedule/jobs/x-monitor-hotkey-stats';
    expect(read(`${ jobs }/touch-listener.swift`)).toContain(`"${ own }"`);
    expect(read(`${ jobs }/touch.swift`)).toMatch(
      /var touchedAt: Int64\s+var hearsAt: Int64/,
    );
  });
});
