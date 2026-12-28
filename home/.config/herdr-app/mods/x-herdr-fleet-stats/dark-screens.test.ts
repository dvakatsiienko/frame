import { expect, test } from 'vitest';

import {
  dark,
  FROM,
  lit,
  type Panel,
  rig,
  ROWS,
  touchAt,
} from './dark-screens-world.ts';
import {
  createKeptFile,
  type Dark,
  DARK_AFTER_ROW,
  DARK_ROW,
  DARK_TICK_MS,
  screenIdsOf,
} from './dark-screens.js';
import { HOLD_ROW } from './mac-hold.js';

// FRM-791: a screen left black once he is back, or a zero kept as his light, is the break only these catch. no test sets a real light
test('dark with 💨, and each screen back as it was when it ends', async () => {
  const r = rig();
  r.world.panels = {
    a: lit(),
    b: lit(0.4, 'off'),
    c: { auto: 'Failed.', light: null },
  };
  await r.pass();
  expect(r.world.panels).toMatchObject({
    a: dark(),
    b: dark(),
    c: { light: null },
  });
  await r.pass(3);
  expect(r.ways).toEqual(Array.from({ length: 4 }, () => [ 'a', 'b' ]));
  // the first way back stands before the first zero
  expect(r.lightsAtWay[ 0 ]).toBe(0.063);
  r.off();
  await r.pass();
  expect([ r.world.panels.a, r.world.panels.b, r.world.kept ]).toEqual([
    lit(),
    lit(0.4, 'off'),
    null,
  ]);
  // the next 💨 may come at once
  r.at.afk = {
    ...r.at.afk,
    at:   r.at.now - 30_000,
    from: r.at.now,
    on:   true,
  };
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
});

test.each<[string, (r: ReturnType<typeof rig>) => void]>([
  [ 'his row off', (r) => (r.at.rows = { [ HOLD_ROW ]: true }) ],
  [ 'nothing holding the Mac', (r) => (r.at.rows = { [ DARK_ROW ]: true }) ],
  [ 'a settings file that does not read', (r) => (r.at.rows = null) ],
  [ 'battery power', (r) => (r.at.isPower = false) ],
  [ 'only the minutes before 💨 may come', (r) => r.off() ],
  [ 'his press’s grace', (r) => (r.at.afk.from = FROM + 60_000) ],
])(
  'with %s no light changes, and one gone dark comes back',
  async (_name, change) => {
    const before = rig();
    before.world.panels = { a: lit() };
    change(before);
    await before.pass(2);
    expect([ before.world.panels.a, before.calls ]).toEqual([ lit(), []]);

    const r = rig();
    r.world.panels = { a: lit() };
    await r.pass();
    change(r);
    await r.pass();
    expect(r.world.panels.a).toEqual(lit());
  },
);

test('a light he raised stays, through the rest of 💨 and after it', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass();
  r.world.panels.a = { auto: 'off', light: 0.5 };
  await r.pass(3);
  expect(r.world.panels.a.light).toBe(0.5);
  r.off();
  await r.pass();
  expect([ r.world.panels.a.light, r.world.kept ]).toEqual([ 0.5, null ]);
});

test('a herdr that comes back finds the first light, wherever the last one stopped', async () => {
  const first = rig();
  first.world.panels = { a: lit() };
  await first.pass();
  const again = rig(first.world);
  await again.pass(2);
  expect(again.calls).toEqual([]);
  again.off();
  await again.pass();
  expect(again.world.panels.a).toEqual(lit());

  // stopped between the file and the zero; and after the way back lit the screens
  for (const world of [
    {
      beat: null,
      kept: {
        at:      FROM,
        isLit:   false,
        raised:  [],
        from:    FROM,
        isSet:   false,
        screens: [{ auto: true, from: FROM, id: 'a', light: 0.063 }],
      },
      panels: { a: lit() },
    },
    {
      beat: 'lit a\n',
      kept: {
        at:      FROM,
        isLit:   false,
        raised:  [],
        from:    FROM,
        isSet:   true,
        screens: [{ auto: true, from: FROM, id: 'a', light: 0.063 }],
      },
      panels: { a: lit() },
    },
  ]) {
    const r = rig(world);
    await r.pass(2);
    expect([
      r.world.panels.a,
      r.world.beat,
      r.keptDark()?.screens[ 0 ]?.light,
    ]).toEqual([ dark(), null, 0.063 ]);
    r.off();
    await r.pass();
    expect(r.world.panels.a).toEqual(lit());
  }
});

test('an older 💨’s file never gives today’s light away, and a zero is never kept', async () => {
  const old = {
    at:      1,
    isLit:   false,
    raised:  [],
    from:    1,
    isSet:   true,
    screens: [
      { auto: true, from: 1, id: 'a', light: 0.9 },
      { auto: false, from: 1, id: 'b', light: 0.7 },
    ],
  };
  const r = rig({
    beat:   null,
    kept:   old,
    panels: { a: lit(), b: dark(), z: dark() },
  });
  await r.pass();
  expect(r.keptDark()?.screens.map((s) => [ s.id, s.light ])).toEqual([
    [ 'a', 0.063 ],
    [ 'b', 0.7 ],
  ]);
  r.off();
  await r.pass();
  expect([ r.world.panels.a?.light, r.world.panels.b?.light ]).toEqual([
    0.063, 0.7,
  ]);
});

test('a screen unplugged in the dark gets its light once it is seen again, one plugged in is left alone', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4, 'off') };
  await r.pass();
  const { a = lit(), b = lit() } = r.world.panels;
  r.world.panels = { a, n: lit(0.8) };
  await r.pass();
  expect(r.world.panels.n).toEqual(lit(0.8));
  r.off();
  await r.pass(3);
  expect([
    r.world.panels.a,
    r.calls.filter((c) => c === 'get --identifiers').length,
  ]).toEqual([ lit(), 2 ]);
  r.world.panels.b = b;
  await r.pass(60_000 / DARK_TICK_MS);
  expect([ r.world.panels.b, r.world.kept ]).toEqual([ lit(0.4, 'off'), null ]);
});

test('a BetterDisplay that fails changes nothing, is logged once and asked once a minute; his light back is asked at every tick', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  r.at.fails = () => true;
  await r.pass(10);
  expect([ r.world.panels.a, r.calls.length, r.logs.length ]).toEqual([
    lit(),
    1,
    1,
  ]);
  r.at.fails = () => false;
  await r.pass(6);
  expect(r.world.panels.a).toEqual(dark());
  r.at.fails = () => true;
  r.off();
  await r.pass(3);
  r.at.fails = () => false;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
});

test('one screen that refuses leaves the other dark, tried once', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit() };
  r.at.fails = (args) => args[ 0 ] === 'set' && args.at(-1) === '--UUID=a';
  await r.pass(3);
  expect([
    r.world.panels.b,
    r.logs.length,
    r.calls.filter((c) => c.startsWith('set') && c.endsWith('=a')).length,
  ]).toEqual([ dark(), 1, 1 ]);
});

test('the ids of the screens, not of a group', () => {
  expect(
    screenIdsOf(
      '{\n "UUID" : "x", "deviceType" : "Display"\n},{\n "deviceType" : "DisplayGroup"\n}',
    ),
  ).toEqual([ 'x' ]);
});

test('his touch brings the light back while 💨 stays, and ten untouched minutes take it again', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4, 'off') };
  await r.pass();
  // a touch as he leaves
  r.at.touched = FROM + 29_000;
  await r.pass(9);
  expect(r.world.panels.a).toEqual(dark());
  // b by its key, then the mouse
  r.world.panels.b = { auto: 'off', light: 0.7 };
  r.at.touched = r.at.now;
  await r.pass(2);
  expect(r.world.panels.a).toEqual(lit());
  // the light he works by now is the one to come back
  r.world.panels.a = lit(0.2);
  r.at.now = r.at.touched + 10 * 60_000 - 2 * DARK_TICK_MS;
  await r.pass(2);
  expect(r.world.panels.a).toEqual(lit(0.2));
  await r.pass();
  expect(r.world.panels).toEqual({ a: dark(), b: { auto: 'off', light: 0.7 } });
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
  r.off();
  await r.pass();
  expect([ r.world.panels, r.world.kept ]).toEqual([
    { a: lit(0.2), b: { auto: 'off', light: 0.7 } },
    null,
  ]);
});

test('a listener that does not hear lights the screens at once, told once, and they stay lit until ten heard minutes untouched', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass();
  r.at.unheard = true;
  await r.lookForTouch();
  expect([ r.world.panels.a, r.logs.length ]).toEqual([ lit(), 1 ]);
  await r.pass(200);
  expect([ r.world.panels.a, r.logs.length ]).toEqual([ lit(), 1 ]);
  r.at.unheard = false;
  r.at.touched = r.at.now - 60_000;
  const heardFrom = r.at.now;
  await r.pass();
  r.at.now = r.at.touched + 10 * 60_000;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
  r.at.now = heardFrom + 10 * 60_000;
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
});

test.each([ 'lookForTouch', 'pass' ] as const)(
  'a listener that stops for a moment, seen by %s, gives the light for ten minutes, no flash',
  async (seenBy) => {
    const r = rig();
    r.world.panels = { a: lit() };
    await r.pass();
    r.at.now = FROM + 20 * 60_000;
    await r.pass();
    expect(r.world.panels.a).toEqual(dark());
    r.at.isLightSlow = true;
    r.at.unheard = true;
    await r[ seenBy ]();
    r.at.saysLit();
    r.at.unheard = false;
    r.at.now += 1000;
    await r.pass(140);
    expect(r.world.panels.a).toEqual(lit());
    await r.pass(15);
    expect(r.world.panels.a).toEqual(dark());
  },
);

test('a 💨 he ended right after such a moment leaves the next one dark', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass();
  r.at.isLightSlow = true;
  r.at.unheard = true;
  await r.lookForTouch();
  r.at.unheard = false;
  r.at.saysLit();
  r.off();
  await r.pass(3);
  expect(r.world.panels.a).toEqual(lit());
  r.at.now += 60_000;
  r.at.afk = { ...r.at.afk, at: r.at.now - 30_000, from: r.at.now, on: true };
  await r.pass(3);
  expect(r.world.panels.a).toEqual(dark());
});

test.each([
  [ 'two failed reads', 2, { auto: '', light: 0, soft: 0 }],
  [ 'none that ever reads', Infinity, { auto: '', light: 0, soft: 0.8 }],
])(
  'the soft light of a screen, %s: it is asked again, and dimmed at least',
  async (_name, failing, panel) => {
    const r = rig();
    r.world.panels = { a: lit(), w: { auto: '', light: 0.24, soft: 0.8 } };
    let failed = 0;
    r.at.fails = (args) =>
      args.join(' ') === 'get --softwareBrightness --UUID=w' &&
      failed++ < failing;
    await r.pass(60);
    expect(r.world.panels.w).toEqual(panel);
    r.off();
    await r.pass(2);
    expect(r.world.panels.w).toEqual({ auto: '', light: 0.24, soft: 0.8 });
  },
);

test('a screen that would not light while nobody hears is tried again at each tick', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass();
  r.at.unheard = true;
  r.at.fails = (args) => args[ 0 ] === 'set';
  await r.pass(2);
  r.at.fails = () => false;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
});

test('one screen that will not light, or whose room control fails, holds no other', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4), c: lit(0.7) };
  await r.pass();
  r.at.fails = (args) =>
    args[ 0 ] === 'set' &&
    (args.join().includes('--autoBrightness=on,--UUID=b') ||
      args.join().includes('Brightness=0.063,--UUID=a'));
  r.off();
  await r.pass();
  expect(r.world.panels).toEqual({
    a: dark(),
    b: { auto: 'off', light: 0.4 },
    c: lit(0.7),
  });
  // his key moved b's light meanwhile: b gets only its control
  r.world.panels.b = { auto: 'off', light: 0.9 };
  r.at.fails = () => false;
  await r.pass();
  expect([ r.world.panels, r.world.kept ]).toEqual([
    { a: lit(), b: lit(0.9), c: lit(0.7) },
    null,
  ]);
});

test.each<[string, (r: ReturnType<typeof rig>) => () => void]>([
  [
    'power lost and back',
    (r) => {
      r.at.isPower = false;

      return () => (r.at.isPower = true);
    },
  ],
  [
    'a settings file that once did not read',
    (r) => {
      r.at.rows = null;

      return () => (r.at.rows = ROWS);
    },
  ],
  [
    '💨’s own file that once did not read',
    (r) => {
      const was = r.at.afk;
      r.at.afk = null as never;

      return () => (r.at.afk = was);
    },
  ],
])(
  'after %s a light he raised stays, and the other goes dark again',
  async (_name, breakIt) => {
    const r = rig();
    r.world.panels = { a: lit(), b: lit(0.4, 'off') };
    await r.pass();
    r.world.panels.b = { auto: 'off', light: 0.9 };
    r.at.now += 11 * 60_000;
    const mend = breakIt(r);
    await r.pass();
    expect(r.world.panels.a).toEqual(lit());
    mend();
    await r.pass();
    expect(r.world.panels).toEqual({
      a: dark(),
      b: { auto: 'off', light: 0.9 },
    });
  },
);

test('a herdr back after its way back darkens what that lit, never a light he raised', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4, 'off') };
  await r.pass();
  r.world.panels = { a: lit(), b: { auto: 'off', light: 0.9 } };
  r.world.beat = 'lit a\n';
  const again = rig(r.world);
  await again.pass(2);
  expect(r.world.panels).toEqual({ a: dark(), b: { auto: 'off', light: 0.9 } });

  // he came while herdr was gone: nothing goes black in front of him, and the light he chose since is his
  r.world.panels.a = lit(0.8);
  r.world.beat = 'lit a\n';
  const met = rig(r.world);
  met.at.now = FROM + 60_000;
  met.at.touched = FROM + 50_000;
  await met.pass(2);
  expect([
    r.world.panels.a,
    met.calls.filter((c) => c.startsWith('set --hardware')),
  ]).toEqual([ lit(0.8), []]);
  met.at.now = met.at.touched + 10 * 60_000;
  await met.pass();
  expect(r.world.panels.a).toEqual(dark());
  met.off();
  await met.pass();
  expect(r.world.panels.a).toEqual(lit(0.8));
});

test('a reload while he works under a 💨 darkens nothing until he is gone ten minutes', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  r.at.now = FROM + 20 * 60_000;
  r.at.touched = r.at.now - 60_000;
  await r.pass(2);
  expect([ r.world.panels.a, r.calls ]).toEqual([ lit(), []]);
  r.at.unheard = true;
  const unheardAt = r.at.now;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
  r.at.unheard = false;
  r.at.now = unheardAt + 10 * 60_000;
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
});

test('his touch as a hung herdr goes on takes no light of the way back for his own', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass();
  r.world.panels.a = lit();
  r.world.beat = 'lit a\n';
  r.at.now = FROM + 60_000;
  r.at.touched = r.at.now - 1000;
  r.at.isLightSlow = true;
  r.at.isLightLate = true;
  await r.lookForTouch();
  r.at.saysLit();
  await r.pass();
  r.at.now = r.at.touched + 10 * 60_000;
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
});

test('a light he sets while the way back fails is his', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4, 'off') };
  await r.pass(9);
  r.at.touched = r.at.now;
  r.at.fails = (args) => args[ 0 ] === 'set' && args.join().includes('hardware');
  await r.pass(2);
  r.world.panels.a = { auto: 'off', light: 0.8 };
  r.at.fails = () => false;
  await r.pass();
  expect(r.world.panels).toEqual({ a: lit(0.8), b: lit(0.4, 'off') });
  // raised, so the rest of this 💨 leaves it alone; b goes dark again
  r.at.now += 11 * 60_000;
  await r.pass(2);
  expect(r.world.panels).toEqual({ a: lit(0.8), b: dark() });
});

test('a set that fails after it landed is no key of his', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass(9);
  r.at.touched = r.at.now;
  r.at.fails = (args) => args[ 0 ] === 'set' && args.join().includes('hardware');
  await r.pass();
  r.world.panels.a = { auto: 'off', light: 0.0631 };
  r.at.fails = () => false;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit(0.0631));
  r.at.now += 11 * 60_000;
  await r.pass(2);
  expect(r.world.panels.a).toEqual(dark());
});

test('a screen back since an older 💨 keeps the light he set, one still black its old line', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4), c: lit(0.7, 'off') };
  await r.pass();
  const { a = lit() } = r.world.panels;
  r.world.panels = { a };
  r.off();
  await r.pass();
  // both plugged in again inside the minute's rest, b set by him, and the next 💨 comes at once
  r.world.panels = { a, b: { auto: 'off', light: 0.8 }, c: dark() };
  r.at.afk = {
    ...r.at.afk,
    at:   r.at.now - 30_000,
    from: r.at.now,
    on:   true,
  };
  await r.pass();
  expect(r.world.panels).toEqual({ a: dark(), b: dark(), c: dark() });
  expect(r.keptDark()?.screens).toHaveLength(3);
  r.off();
  await r.pass();
  expect(r.world.panels).toEqual({ a: lit(), b: lit(0.8), c: lit(0.7, 'off') });
});

test('a kept file gone in the dark leaves the light to the last way back, and an old beat holds nothing', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass(60_000 / DARK_TICK_MS);
  r.world.kept = null;
  r.world.beat = `77-${ Math.floor(r.at.now / 1000) }\n`;
  const { beat } = r.world;
  await r.pass(2);
  expect([ r.world.beat, r.world.kept ]).toEqual([ beat, null ]);
  r.world.panels.a = lit();
  r.world.beat = 'lit a\n';
  await r.pass();
  expect([ r.world.panels.a, r.keptDark()?.screens[ 0 ]?.light ]).toEqual([
    dark(),
    0.063,
  ]);

  // the Mac went down with that one: a beat of before it holds nothing
  const late = rig();
  late.world.panels = { a: dark(), b: lit() };
  late.world.beat = `77-${ Math.floor(late.at.now / 1000) - 600 }\n`;
  await late.pass();
  expect(late.world.panels.b).toEqual(dark());
});

test('with no thread left to take the off the light comes back, a refused screen is tried again, then nothing is looked at', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit() };
  await r.pass();
  r.at.isAtRest = true;
  r.at.touched = r.at.now;
  r.at.fails = (args) =>
    args.join(' ').startsWith('set --hardwareBrightness') &&
    args.at(-1) === '--UUID=b';
  await r.pass(3);
  const isRefused = r.world.panels.b?.light === 0;
  r.at.fails = () => false;
  await r.pass(10);
  expect([ isRefused, r.world.panels, r.world.kept ]).toEqual([
    true,
    { a: lit(), b: lit() },
    null,
  ]);
  const looked = r.keptReads.length;
  await r.pass(10);
  expect(r.keptReads).toHaveLength(looked);
});

test('a clock set back lights the screens, since no touch can be told from before the dark', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  // 💨 stood a while before the dark
  r.at.isPower = false;
  await r.pass(10);
  r.at.isPower = true;
  await r.pass(2);
  expect(r.world.panels.a).toEqual(dark());
  r.at.now -= 20_000;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
});

// FRM-795:W11, his Alienware: at its own lowest it is only dim
test.each<[string, (r: ReturnType<typeof rig>) => void, number]>([
  [ '💨 over', (r) => r.off(), 0.24 ],
  [ 'his touch', (r) => (r.at.touched = r.at.now), 0.24 ],
  [ 'his row off', (r) => (r.at.rows = { [ HOLD_ROW ]: true }), 0.24 ],
  [
    'its own light raised by a key, then his touch',
    (r) => {
      (r.world.panels.w as Panel).light = 0.7;
      r.at.touched = r.at.now;
    },
    0.7,
  ],
  [
    'its own light raised by a key, then 💨 over',
    (r) => {
      (r.world.panels.w as Panel).light = 0.7;
      r.off();
    },
    0.7,
  ],
])(
  'a screen still seen at its lowest goes black by its soft light too, both back after %s',
  async (_name, end, light) => {
    const r = rig();
    r.world.panels = { a: lit(), w: { auto: '', light: 0.24, soft: 0.8 } };
    await r.pass(9);
    expect(r.world.panels.w).toMatchObject({ light: 0, soft: 0 });
    const again = rig(r.world);
    again.at.now = r.at.now;
    await again.pass();
    end(again);
    // the one command and the first look fail: the next look has it
    again.at.fails = (args) => args.join().includes('softwareBrightness=0.8');
    await again.pass();
    again.at.fails = () => false;
    await again.pass(2);
    expect(again.world.panels).toMatchObject({
      a: lit(),
      w: { light, soft: 0.8 },
    });
  },
);

// 28 Dec, the Mac locked: the Alienware's own light read 0 while its picture stood, and it was left lit
test.each<[string, (r: ReturnType<typeof rig>) => void]>([
  [ '💨 over', (r) => r.off() ],
  [ 'his touch', (r) => (r.at.touched = r.at.now) ],
])(
  'a screen whose own light reads nothing goes black by its soft light alone, back after %s',
  async (_name, end) => {
    const r = rig();
    r.world.panels = { a: lit(), w: { auto: '', light: 0, soft: 0.8 } };
    await r.pass(9);
    expect(r.world.panels.w).toMatchObject({ soft: 0 });
    end(r);
    await r.pass(2);
    expect([
      r.world.panels,
      r.calls.filter((c) => c.startsWith('set --hardware') && c.endsWith('=w')),
      r.keptDark()?.screens ?? [],
    ]).toEqual([{ a: lit(), w: { auto: '', light: 0, soft: 0.8 } }, [], []]);
  },
);

test('a screen plugged in again under the lock keeps the light of its old line', async () => {
  const r = rig();
  const w = { auto: '', light: 0.24, soft: 0.8 };
  r.world.panels = { w: { ...w } };
  await r.pass();
  r.world.panels = {};
  r.off();
  await r.pass();
  r.world.panels = { w: { ...w, light: 0, soft: 1 } };
  r.at.afk = { ...r.at.afk, at: r.at.now - 30_000, from: r.at.now, on: true };
  await r.pass();
  r.off();
  await r.pass();
  expect(r.world.panels.w).toEqual(w);
});

test('a soft zero of ours is never kept as his', async () => {
  const r = rig();
  r.world.panels = { w: { auto: '', light: 0.24, soft: 0.8 } };
  await r.pass();
  // unplugged in the dark, back with its own light alone, and the next 💨 comes at once
  r.world.panels = {};
  r.off();
  await r.pass();
  r.world.panels = {
    n: { auto: '', light: 0.3, soft: 0 },
    w: { auto: '', light: 0.24, soft: 0 },
  };
  r.at.afk = { ...r.at.afk, at: r.at.now - 30_000, from: r.at.now, on: true };
  await r.pass();
  r.off();
  await r.pass();
  expect(r.world.panels).toMatchObject({
    n: { light: 0.3, soft: 1 },
    w: { light: 0.24, soft: 0.8 },
  });
});

test('a kept file that no longer reads leaves no screen black', async () => {
  const r = rig({
    beat:   null,
    kept:   'broken',
    panels: {
      a: dark(),
      b: lit(0.4, 'off'),
      w: { auto: '', light: 0.24, soft: 0 },
    },
  });
  r.off();
  await r.pass();
  expect([ r.world.panels, r.world.kept ]).toEqual([
    { a: lit(0.5), b: lit(0.4, 'off'), w: { auto: '', light: 0.24, soft: 1 } },
    null,
  ]);
});

test('of two copies of the mod the late one writes nothing over the first light, a cut file is told from none', async () => {
  const path = '/kept';
  const files = new Map<string, string>();
  const copy = () =>
    createKeptFile({
      path,
      read:   async (at) => files.get(at) ?? null,
      remove: async (at) => files.delete(at),
      write:  async (at, text, expected) => {
        if ((files.get(at) ?? null) !== expected) throw new Error('stale');
        files.set(at, text);
      },
    });
  const [ first, late ] = [ copy(), copy() ];
  const kept = (light: number): Dark => ({
    at:      1,
    from:    FROM,
    isLit:   false,
    isSet:   false,
    raised:  [],
    screens: [{ auto: true, from: FROM, id: 'a', light }],
  });
  expect([ await first.read(), await late.read() ]).toEqual([ null, null ]);
  await first.write(kept(0.063));
  await expect(late.write(kept(0))).rejects.toThrow('stale');
  await expect(late.write(null)).rejects.toThrow('another copy');
  expect(await late.read()).toEqual(kept(0.063));
  await first.write({ ...kept(0.063), isSet: true });
  await first.write(null);
  expect(await first.read()).toBe(null);

  for (const cut of [ '', '{"at":1,"scr', '[]', 'null' ]) {
    files.set(path, cut);
    expect(await first.read()).toBe('broken');
  }
});

test('he is back and the screens do not list: each kept one is lit all the same, and no new way back holds off the last', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4) };
  await r.pass(2);
  const ways = r.ways.length;
  r.at.now = FROM + 60_000;
  r.at.touched = r.at.now - 1000;
  r.at.fails = (args) =>
    args[ 1 ] === '--identifiers' ||
    (args[ 0 ] === 'set' && args.at(-1) === '--UUID=a');
  await r.pass(3);
  expect([ r.world.panels.a, r.world.panels.b, r.ways.length ]).toEqual([
    dark(),
    lit(0.4),
    // the tick that finds his touch began one, none after it
    ways + 1,
  ]);
});

test('a broken file stays until its black screen is lit, a minute at most', async () => {
  const r = rig({ beat: null, kept: 'broken', panels: { a: dark() } });
  r.off();
  r.at.fails = (args) => args[ 1 ] === '--hardwareBrightness';
  await r.pass(3);
  expect(r.world.kept).toBe('broken');
  r.at.fails = () => false;
  await r.pass();
  expect([ r.world.panels.a, r.world.kept ]).toEqual([ lit(0.5), null ]);

  const never = rig({ beat: null, kept: 'broken', panels: { a: dark() } });
  never.off();
  never.at.fails = (args) => args[ 1 ] === '--hardwareBrightness';
  await never.pass(20);
  expect(never.world.kept).toBe(null);
});

test('a touch as the screens go dark counts', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  r.at.now = FROM + 20 * 60_000;
  r.at.fails = (args) => {
    if (args[ 0 ] === 'get' && r.at.touched < FROM) {
      r.at.now += 2000;
      r.at.touched = r.at.now - 1000;
    }

    return false;
  };
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
});

test('a screen whose light once did not read goes dark within minutes, one that never does is asked three times', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4), c: { auto: '', light: null } };
  r.at.fails = (args) => args[ 0 ] === 'get' && args.at(-1) === '--UUID=b';
  await r.pass();
  expect(r.world.panels.b).toEqual(lit(0.4));
  r.at.fails = () => false;
  await r.pass(100);
  expect([
    r.world.panels.b,
    r.calls.filter((c) => c.endsWith('=c')).length,
    r.logs.length,
  ]).toEqual([ dark(), 4, 3 ]);
  r.off();
  await r.pass();
  expect([ r.world.panels.a, r.world.panels.b ]).toEqual([ lit(), lit(0.4) ]);
});

// FRM-795: his own seconds before the dark
test.each<[unknown, number]>([
  [ 5, 5 ],
  [ 120, 120 ],
  [ 600, 600 ],
  [ 'soon', 30 ],
  [ 0, 30 ],
  [ 7.5, 30 ],
  [ 601, 30 ],
  [ null, 30 ],
  [ undefined, 30 ],
])(
  'a row of %s: dark that many seconds after his press, 💨’s own start where it was',
  async (set, seconds) => {
    const r = rig();
    const press = FROM - 30_000;
    r.world.panels = { a: lit() };
    r.at.rows = { ...ROWS, [ DARK_AFTER_ROW ]: set };
    r.at.touched = press;
    r.at.now = press + seconds * 1000 - 1000;
    await r.pass();
    expect([ r.world.panels.a, r.calls ]).toEqual([ lit(), []]);
    await r.pass();
    expect([ r.world.panels.a, r.at.afk.from ]).toEqual([ dark(), FROM ]);
  },
);

test('dark before 💨 takes effect: a touch lights it, his seconds untouched take it again, a line he types counts as one', async () => {
  const press = FROM - 30_000;
  const r = rig();
  r.world.panels = { a: lit() };
  r.at.rows = { ...ROWS, [ DARK_AFTER_ROW ]: 5 };
  // he still moves the mouse as his seconds end
  r.at.now = press + 5000;
  r.at.touched = press + 4000;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
  // the line starts the grace again
  r.at.touched = press + 12_000;
  r.at.afk = { ...r.at.afk, from: press + 42_000 };
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());

  // touches with no line, one before 💨 takes effect and one just after
  for (const at of [ r.at.now, press + 52_000 ]) {
    r.at.now = r.at.touched = at;
    await r.pass();
    expect(r.world.panels.a).toEqual(lit());
    await r.pass(2);
    expect(r.world.panels.a).toEqual(dark());
  }
  r.at.now = r.at.touched = press + 64_000;
  await r.pass();
  expect(r.world.panels.a).toEqual(lit());
  await r.pass(2);
  expect(r.world.panels.a).toEqual(dark());
  await r.pass(12);
  expect(r.world.panels.a).toEqual(dark());
  // his leaving is over: a touch lights it for the ten minutes
  r.at.touched = r.at.now;
  await r.pass(10);
  expect(r.world.panels.a).toEqual(lit());
});

// FRM-795:W1, his game of 24 Dec: 💨 pressed and the mouse never still
test.each([
  [ 30, 1 ],
  [ 5, 0 ],
])(
  'a mouse that never stops, %s s to the dark: it goes black %i times and the screens stay his',
  async (seconds, darks) => {
    const r = rig();
    r.world.panels = { a: lit() };
    r.at.rows = { ...ROWS, [ DARK_AFTER_ROW ]: seconds };
    r.at.now = FROM - 30_000;
    let seen = 0;

    while (r.at.now < FROM + 25 * 60_000) {
      r.at.touched = r.at.now - 10;
      const was = r.world.panels.a?.light;
      await r.pass();
      if (was && r.world.panels.a?.light === 0) seen += 1;
    }
    // fewer seconds than the grace wait for him to stop, so nothing goes black in front of him
    expect([ seen, r.world.panels.a ]).toEqual([ darks, lit() ]);
  },
);

test('between two ticks his touch lights it at the next look, his leaving and an agent’s click never', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.lookForTouch();
  expect(r.reads).toEqual([]);
  await r.pass();
  r.at.touched = FROM + 20_000;
  r.at.now = FROM + 21_000;
  await r.lookForTouch();

  // an agent clicks for ten minutes: the listener hears, his touch stays where it was
  for (; r.at.now < FROM + 11 * 60_000; r.at.now += 500) await r.lookForTouch();
  expect(r.world.panels.a).toEqual(dark());
  r.at.touched = r.at.now - 400;
  await r.lookForTouch();
  expect(r.world.panels.a).toEqual(lit());
  const was = r.reads.length;
  await r.lookForTouch();
  expect(r.reads.length).toBe(was);
});

test.each([
  [ 'at rest', false ],
  [ 'in the middle of a look', true ],
])(
  'behind a game his touch lights every screen by one command, herdr %s',
  async (_name, isLookOn) => {
    const r = rig();
    r.world.panels = { a: lit(), b: lit(0.4, 'off') };
    await r.pass();
    r.at.now = FROM + 60_000;
    let say = () => {};
    r.at.powerSays = new Promise((done) => {
      say = () => done();
    });
    r.at.isLightSlow = isLookOn;
    const look = isLookOn ? r.pass() : null;
    r.at.touched = r.at.now - 400;
    const looked = r.lookForTouch();

    for (let i = 0; i < 50; i += 1) await Promise.resolve();
    expect([ r.world.panels, r.now ]).toEqual([
      { a: lit(), b: lit(0.4, 'off') },
      [[ 'a', 'b' ]],
    ]);
    say();
    await Promise.all([ look, looked ]);
    r.at.saysLit();
    await r.pass();
    // no key of his lit them: ten untouched minutes take them again
    expect(r.keptDark()).toMatchObject({
      isLit:   true,
      raised:  [],
      screens: [],
    });
    r.at.now += 11 * 60_000;
    await r.pass();
    expect(r.world.panels).toEqual({ a: dark(), b: dark() });
  },
);

test.each<[string, (r: ReturnType<typeof rig>) => void]>([
  [ 'his touch', (r) => (r.at.touched = r.at.now - 400) ],
  [ 'a listener that went deaf', (r) => (r.at.unheard = true) ],
  [ '💨 over', (r) => r.off() ],
])(
  'a tick that sees %s first asks for the light by the one command too, once',
  async (_name, come) => {
    const r = rig();
    r.world.panels = { a: lit() };
    await r.pass();
    r.at.now = FROM + 60_000;
    come(r);
    await r.pass(3);
    expect([ r.world.panels.a, r.now ]).toEqual([ lit(), [[ 'a' ]]]);
  },
);

test('the brightness key he lit one screen by keeps it lit, though his touch lit the other', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4, 'off') };
  await r.pass();
  r.at.now = FROM + 60_000;
  r.world.panels.a = lit(0.2);
  r.at.touched = r.at.now - 400;
  r.at.isLightSlow = true;
  await r.lookForTouch();
  // nothing is judged before the command said which it lit
  expect(r.keptDark()).toMatchObject({ isLit: false, raised: [] });
  r.at.saysLit();
  await r.pass();
  expect(r.keptDark()).toMatchObject({ isLit: true, raised: [ 'a' ] });
  r.at.now += 11 * 60_000;
  await r.pass();
  expect(r.world.panels).toEqual({ a: lit(0.2), b: dark() });
});

test.each([
  [ 'half a minute', 0 ],
  [ 'a clock set back', 3_600_000 ],
])(
  'a command that never says what it lit holds nothing past %s',
  async (_name, back) => {
    const r = rig();
    r.world.panels = { a: lit() };
    await r.pass();
    r.at.now = FROM + 60_000;
    r.at.touched = r.at.now - 400;
    r.at.isLightSlow = true;
    await r.lookForTouch();
    r.off();
    r.at.now -= back;
    await r.pass(back ? 2 : 9);
    expect([ r.world.panels.a, r.world.kept ]).toEqual([ lit(), null ]);
  },
);

test.each([
  [ 'while their lights are read', 'get --hardwareBrightness --UUID=a' ],
  [ 'as the first room control goes', 'set --autoBrightness=off --UUID=a' ],
  [ 'as the first is set', 'set --hardwareBrightness=0 --UUID=a' ],
])(
  'a touch %s stops the dark, and none of it reads as his key',
  async (_name, call) => {
    const r = rig();
    r.world.panels = { a: lit(), b: lit(0.4) };
    r.at.now = FROM + 11 * 60_000;
    touchAt(r, call);
    await r.pass(2);
    expect(r.world.panels).toEqual({ a: lit(), b: lit(0.4) });
    const darkening = r.calls.filter((c) => /=off |=0 /.test(c));
    expect(darkening.at(-1)).toBe(call.startsWith('set') ? call : undefined);
    expect(r.keptDark()).toMatchObject({ isLit: true, raised: [] });
  },
);

test('a screen still black from before, plugged in as he comes back, gets its light', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: lit(0.4) };
  await r.pass();
  const { a = lit(), b = lit() } = r.world.panels;
  r.world.panels = { a };
  r.at.now = FROM + 60_000;
  r.at.touched = r.at.now - 400;
  await r.pass();
  expect(r.keptDark()?.screens.map((s) => s.id)).toEqual([ 'b' ]);
  r.at.now += 10 * 60_000;
  r.world.panels = { a, b };
  touchAt(r, 'get --hardwareBrightness --UUID=a');
  await r.pass();
  expect(r.world.panels).toEqual({ a: lit(), b: lit(0.4) });
});

test('behind a game the way back is held off at each tick, though no look comes to its end', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass();
  const ways = r.ways.length;
  let say = () => {};
  r.at.powerSays = new Promise((done) => {
    say = () => done();
  });
  const looks = [ r.pass(), r.pass(), r.pass() ];
  expect(r.ways.length).toBe(ways + 3);
  say();
  await Promise.all(looks);
});

test('a look that read an older touch leaves the light to the command', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  await r.pass();
  r.at.now = FROM + 60_000;
  let say = () => {};
  r.at.touchSays = new Promise((done) => {
    say = () => done();
  });
  const look = r.pass();

  for (let i = 0; i < 50; i += 1) await Promise.resolve();
  r.at.touchSays = null;
  r.at.touched = r.at.now;
  r.at.isLightSlow = true;
  const ways = r.ways.length;
  await r.lookForTouch();
  say();
  await look;
  await r.lookForTouch();
  expect([ r.now, r.ways.length ]).toEqual([[[ 'a' ]], ways ]);
});

test('a screen read late, as he comes back, stays lit', async () => {
  const r = rig();
  r.world.panels = { a: lit(), b: { auto: 'on', light: null } };
  await r.pass();
  r.world.panels.b = lit(0.4);
  r.at.now = FROM + 2 * 60_000;
  touchAt(r, 'get --hardwareBrightness --UUID=b');
  await r.pass(2);
  expect(r.world.panels).toEqual({ a: lit(), b: lit(0.4) });
  expect(r.keptDark()).toMatchObject({ isLit: true, raised: [] });
});

test('a touch just before the dark, written just after it, lights it', async () => {
  const r = rig();
  r.world.panels = { a: lit() };
  r.at.now = FROM + 11 * 60_000;
  await r.pass();
  expect(r.world.panels.a).toEqual(dark());
  r.at.touched = FROM + 11 * 60_000 - 300;
  await r.lookForTouch();
  expect(r.world.panels.a).toEqual(lit());
});

test('before 💨 takes effect an agent’s click leaves it dark, his touch lights it between two ticks', async () => {
  const press = FROM - 30_000;
  const r = rig();
  r.world.panels = { a: lit() };
  r.at.rows = { ...ROWS, [ DARK_AFTER_ROW ]: 5 };
  r.at.touched = press;
  r.at.now = press + 5000;
  await r.pass(2);
  await r.lookForTouch();
  expect(r.world.panels.a).toEqual(dark());
  r.at.touched = r.at.now - 400;
  await r.lookForTouch();
  expect(r.world.panels.a).toEqual(lit());
});
