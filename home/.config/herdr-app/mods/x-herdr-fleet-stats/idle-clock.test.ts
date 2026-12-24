import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import {
  clockRows,
  createIdleClock,
  createTouchRead,
  DEVICE_EVENTS,
  idleMsOf,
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
    isStashUp:  true,
    pressError: null as Error | null,
    rows:       rows as Record<string, unknown> | null,
  };
  const readTouch = vi.fn(async () => touchedAt);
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
      log:   (reason) => logs.push(reason),
      now:   () => now,
      press: async (on, at) => {
        if (s.pressError) throw s.pressError;
        press('clock', on, at);
      },
      rows:      async () => clockRows(s.rows ? { rows: s.rows } : null),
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

  return { logs, pass, press, presses, readTouch, reload, s, sleep, touch };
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

  test('once on it asks only for a touch since it took effect, so a still Mac is not read', async () => {
    const r = rig({}, { from: T0, on: true });
    await r.pass(TICK_MS);
    expect(r.readTouch.mock.calls).toEqual([[{ after: T0 - 1 }]]);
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

  test('asks the Mac about once in his minutes while he works, and once a stretch when no press can land', async () => {
    const working = rig();
    await working.pass(60 * MIN, true);
    const away = rig();
    away.s.isStashUp = false;
    await away.pass(60 * MIN);
    expect(working.readTouch.mock.calls.length).toBeLessThan(10);
    expect([
      away.presses.length,
      away.readTouch.mock.calls.length < 12,
    ]).toEqual([ 1, true ]);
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

// the dump stalls the mouse and the keys, so each one is counted
describe('his last touch, with few dumps', () => {
  function touches() {
    const s = { movedAt: T0, now: T0, touchedAt: T0 };
    const dump = vi.fn(async () => s.touchedAt);
    const idleMs = vi.fn(async () => s.now - s.movedAt);

    return {
      dump,
      idleMs,
      read: createTouchRead({ dump, idleMs, now: () => s.now }),
      s,
    };
  }

  test('while he works, a tick every 4 s dumps once in 10 minutes', async () => {
    const { dump, read, s } = touches();

    for (; s.now < T0 + 30 * MIN; s.now += 4000) {
      s.movedAt = s.touchedAt = s.now - 100;
      const after = s.now - 10 * MIN;
      expect(await read({ after })).toBeGreaterThan(after);
    }
    expect(dump).toHaveBeenCalledTimes(3);
  });

  test('a Mac nobody moves is dumped once, and his touch stays where it was', async () => {
    const { dump, read, s } = touches();

    for (; s.now < T0 + 30 * MIN; s.now += 4000) expect(await read()).toBe(T0);
    expect(dump).toHaveBeenCalledTimes(1);
  });

  test('a program’s click is no touch, asked exactly or since a time', async () => {
    const { read, s } = touches();
    await read();
    s.now = s.movedAt = T0 + MIN;
    expect(await read()).toBe(T0);
    s.now = s.movedAt = T0 + 11 * MIN;
    expect(await read()).toBe(T0);
    s.now = s.movedAt = T0 + 12 * MIN;
    expect(await read({ after: T0 })).toBe(T0);
  });

  test('an idle time that does not read, or a clock set back, asks the devices', async () => {
    const { dump, idleMs, read, s } = touches();
    await read();
    idleMs.mockRejectedValueOnce(new Error('gone'));
    s.now += 4000;
    await read();
    s.now -= MIN;
    await read();
    expect(dump).toHaveBeenCalledTimes(3);
  });

  test('a time that decides is answered with no dump by a still Mac, and with one by a hand past it', async () => {
    const { dump, read, s } = touches();
    s.now = T0 + MIN;
    expect(await read({ after: T0 })).toBe(T0);
    expect(dump).not.toHaveBeenCalled();

    for (; s.now < T0 + 3 * MIN; s.now += 4000) {
      s.movedAt = s.touchedAt = s.now - 10;
      expect(await read({ after: T0 })).toBeGreaterThan(T0);
    }
    expect(dump).toHaveBeenCalledTimes(1);
  });

  test('the idle time is read in milliseconds, and never guessed', () => {
    expect(idleMsOf({ stdout: '      "HIDIdleTime" = 2500000000' })).toBe(2500);
    expect(() => idleMsOf({ stdout: '' })).toThrow('idle time unread');
  });
});

describe('the Mac’s log of its devices', () => {
  // `hidutil dump services`, a record a device: its log, then its use and its page
  const record = (page: number, use: number, ...times: string[]) =>
    [
      '\t\t<dict>',
      '\t\t\t<key>Built-In</key>',
      '\t\t\t<false/>',
      ...(times.length ? [ '\t\t\t<key>EventLog</key>', '\t\t\t<array>' ] : []),
      ...times.flatMap((t) => [
        '\t\t\t\t<dict>',
        '\t\t\t\t\t<key>EventTime</key>',
        `\t\t\t\t\t<string>${ t }</string>`,
        '\t\t\t\t</dict>',
      ]),
      ...(times.length ? [ '\t\t\t</array>' ] : []),
      '\t\t\t<key>PrimaryUsage</key>',
      `\t\t\t<integer>${ use }</integer>`,
      '\t\t\t<key>PrimaryUsagePage</key>',
      `\t\t\t<integer>${ page }</integer>`,
      '\t\t</dict>',
    ].join('\n');
  const read = (...records: string[]) =>
    touchedAtOf({
      code:   0,
      stderr: '',
      stdout: execFileSync('/usr/bin/awk', [ DEVICE_EVENTS ], {
        encoding: 'utf8',
        input:    records.join('\n'),
        timeout:  10_000,
      }),
    });

  test('the newest event of a mouse, a keyboard or a trackpad is his last touch, a light sensor’s none', () => {
    const at = read(
      record(1, 6, '2026-12-21 15:06:16.668271'),
      record(1, 2),
      record(13, 12, '2026-12-21 16:04:14.401706', '2026-12-21 16:04:13.1'),
      record(65280, 4, '2026-12-21 16:05:59.000000'),
    );
    expect(at).toBe(new Date(2026, 11, 21, 16, 4, 14, 401).getTime());
  });

  test('in the hour the clocks run twice a touch is the later of its two moments, once that has come', () => {
    const zone = process.env.TZ;
    process.env.TZ = 'Europe/Kyiv';

    try {
      const first = Date.UTC(2026, 9, 25, 0, 30);
      const said = {
        code:   0,
        stderr: '',
        stdout: '1 6 2026-10-25 03:30:00.000000',
      };
      expect([
        touchedAtOf(said, first + 60_000),
        touchedAtOf(said, first + 3_660_000),
      ]).toEqual([ first, first + 3_600_000 ]);
      const plain = { ...said, stdout: '1 6 2026-12-23 03:30:00.000000' };
      expect(touchedAtOf(plain, Date.UTC(2026, 11, 24))).toBe(
        Date.UTC(2026, 11, 23, 1, 30),
      );
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  // the cc mod asks the same of the Mac before it takes a line as typed by him, and neither can import the other
  test('the stash asks the Mac for his last touch as this clock does', () => {
    const partsOf = (path: string) => {
      const source = readFileSync(join(import.meta.dirname, path), 'utf8');

      return [
        /DEVICE_EVENTS = (String\.raw`[^`]*`)/.exec(source)?.[ 1 ],
        /HANDS = (.*);/.exec(source)?.[ 1 ],
      ];
    };
    const own = partsOf('idle-clock.js');
    expect(own).not.toContain(undefined);
    expect(
      partsOf(
        '../../../../.claude/plugin-x/mods/x-mod-stash/hooks/script-line.ts',
      ),
    ).toEqual(own);
  });

  test('a log that names no hand is an error, never a touch', () => {
    expect(() => read(record(65280, 4, '2026-12-21 16:05:59.000000'))).toThrow(
      'last touch unread',
    );
  });
});
