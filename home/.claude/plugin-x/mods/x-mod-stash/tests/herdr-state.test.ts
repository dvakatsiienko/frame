// size: one herdr world for every row, the press and file plants shared; a split copies the world into each half
import type { On } from 'claude-code';

import { joinRows } from '../hooks/orbit.ts';
import { MESSAGE_KINDS } from '../hooks/quiet.ts';
import { activityOf } from '../hooks/session-record.ts';
import { slipstreamNotes } from '../hooks/slipstream.ts';
import { holdStore } from './emoji-store.ts';
import { GOLDEN_JOINED_TURN } from './fixtures/golden-joined-turn.ts';
import {
  A,
  B,
  BACK,
  DIR,
  endTurn,
  JOINS,
  row,
  said,
  say,
  session,
  step,
  TOOL,
} from './herdr-world.ts';
import { type Engine, expect, test } from './shared-boot.ts';
import { THREADS_FILE, threadsFile } from './threads.ts';

// FRM-568: what herdr draws for each session, written to the shelf, since herdr reads no private store
const orbit = ($: Engine, input: Record<string, unknown>) =>
  $.tool.call({ tool: TOOL, ...input } as never);

test("a session's state file holds its asks, plan, wait, taken, ctx and model", async ($, on) => {
  const s = await session($, on);
  s.store.set(`reply:${ A }`, { at: 1, wait: 'waiting on **🦉 clio**' });
  s.store.set(`herdr-read:${ A }`, 42);
  s.store.set(`context:${ A }`, 54);
  s.store.set(`model:${ A }`, 'opus 5.5 · medium');
  await orbit($, { lines: [ 'now: a', 'next: b' ], op: 'plan' });
  await orbit($, {
    asks: [
      { area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' },
      {
        area:  'mods',
        body:  'log each\nor not',
        pick:  'log',
        title: 'the queue',
        why:   'a test ask',
      },
    ],
    op: 'add',
  });
  expect(s.read(A)).toMatchObject({
    asks: [
      { id: 'o1', pick: 'yes', text: 'ship it' },
      {
        body:  'log each\nor not',
        id:    'o2',
        pick:  'log',
        text:  'the queue\n\nlog each\nor not',
        title: 'the queue',
      },
    ],
    ctx:   54,
    model: 'opus 5.5 · medium',
    pid:   100,
    plan:  { lines: [ 'now: a', 'next: b' ] },
    sid:   A,
    taken: 42,
    v:     1,
    wait:  'waiting on **🦉 clio**',
  });
});

// FRM-729:W3: a member asks dima straight, on his board; herdr's deck draws the ask under the thread's name
test("a codie's ask lands in its own state file, under its name, for dima's board", async ($, on) => {
  const s = await session($, on);
  const name = '⚡ 🔧 herdr | FRM-736';
  s.files.set(
    '/home/.claude/sessions/100.json',
    JSON.stringify({ name, pid: 100 }),
  );
  s.files.set(
    '/home/.claude/shelf/threads.json',
    JSON.stringify({
      threads: [{ display: name, role: 'codie', sessionId: A }],
    }),
  );
  const r = (await orbit($, {
    asks: [
      {
        area: 'herdr',
        pick: 'press it',
        text: 'your hands',
        why:  'a member ask',
      },
    ],
    op: 'add',
  })) as { deny?: string };
  expect([ r.deny, s.read(A) ]).toEqual([
    undefined,
    expect.objectContaining({
      asks: [ expect.objectContaining({ id: 'o1', text: 'your hands' }) ],
      name,
    }),
  ]);
});

test('a round counts only the follows dima is shown, each keeping the words he saw before it', async ($, on) => {
  const s = await session($, on);
  const follow = (text: string, why: string) =>
    orbit($, { id: 'o1', op: 'follow', text, why });
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'look: the card', why: 'a b' }],
    op:   'add',
  });
  const rounds: unknown[] = [];
  const read = () => {
    const a = s.read(A).asks[ 0 ] ?? {};
    rounds.push([ a.round, a.before?.text ]);
  };
  read();
  await follow('look: the card, wider', 'it reads better');
  read();
  await follow('look: the card, wider still', 'fixing the wrap');
  await follow('look: the card, wrapped', 'it holds now');
  read();
  expect(rounds).toEqual([
    [ undefined, undefined ],
    [ 2, 'look: the card' ],
    [ 3, 'look: the card, wider' ],
  ]);
});

test("a hidden ask leaves the file's asks and stays named in hiddenAsks until it shows or is resolved", async ($, on) => {
  const s = await session($, on);
  const follow = (why: string) =>
    orbit($, { id: 'o1', op: 'follow', text: 'look: the card', why });
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'look: the card', why: 'a b' }],
    op:   'add',
  });
  const seen: unknown[] = [];
  const read = () => {
    const { asks, hiddenAsks } = s.read(A);
    seen.push([ asks.map((a: { id: string }) => a.id), hiddenAsks ]);
  };
  await follow('fixing the wrap');
  read();
  await follow('it holds now');
  read();
  await follow('fixing the wrap');
  // mid-turn a resolved ask stays in the orbit till the turn ends
  await $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'go',
    wait:   false,
  });
  await orbit($, { ids: [ 'o1' ], op: 'resolve' });
  read();
  expect(seen).toEqual([
    [[], [ 'o1' ]],
    [[ 'o1' ], []],
    [[], []],
  ]);
});

// cc measures only at a turn's end, and a wind's ingest runs as one long turn: the fill from before the compact
// stayed on the row for 17 min (2026-11-11)
for (const trigger of [ 'manual', 'auto' ] as const)
  test(`a ${ trigger } compact drops the stored ctx, so no row shows the fill from before it`, async ($, on) => {
    on('session.compact', (_$, e) => ({ messages: e.messages }));
    const s = await session($, on);
    s.store.set(`context:${ A }`, 63);
    await orbit($, { lines: [ 'now: a' ], op: 'plan' });
    await $.session.compact({
      messages: [{ role: 'user', text: 'hi', toolUses: [] }],
      trigger,
    } as never);
    expect([ s.store.has(`context:${ A }`), s.read(A)?.ctx ]).toEqual([
      false,
      null,
    ]);
  });

test('a precompute compact keeps the stored ctx', async ($, on) => {
  on('session.compact', (_$, e) => ({ messages: e.messages }));
  const s = await session($, on);
  s.store.set(`context:${ A }`, 63);
  await $.session.compact({
    messages: [{ role: 'user', text: 'hi', toolUses: [] }],
    trigger:  'precompute',
  } as never);
  expect(s.store.get(`context:${ A }`)).toBe(63);
});

test('a reader beside a tight write loop never meets half a file', async ($, on) => {
  const s = await session($, on);
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' }],
    op:   'add',
  });
  let errors = 0;

  for (let i = 0; i < 40; i++) {
    s.store.set(`context:${ A }`, i);
    await s.clock.advance(4_000);
  }
  const reads = [ ...s.midway ];

  while (reads.length < 200) reads.push(s.files.get(`${ DIR }/${ A }.json`) ?? '');

  for (const text of reads)
    try {
      JSON.parse(text);
    } catch {
      errors++;
    }
  expect([ s.midway.length >= 10, errors ]).toEqual([ true, 0 ]);
});

test("a /clear drops the old id's file and the new id's names it as its succ", async ($, on) => {
  const s = await session($, on);
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' }],
    op:   'add',
  });
  s.setSid(B);
  await $.session.end({ reason: 'clear', sessionId: A } as never);
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'next', why: 'a test ask' }],
    op:   'add',
  });
  expect([ s.read(A), s.read(B)?.succ ]).toEqual([ undefined, A ]);
});

test("a state file whose pid is dead is pruned at the next poll's sweep", async ($, on) => {
  const s = await session($, on);
  s.files.set(`${ DIR }/dead-0000.json`, JSON.stringify({ pid: 200, v: 1 }));
  s.files.set(`${ DIR }/live-0000.json`, JSON.stringify({ pid: 100, v: 1 }));
  const ps: string[][] = [];
  s.taps.run = (argv) => {
    if (argv[ 0 ] === 'ps') ps.push([ ...argv ]);
  };
  await s.clock.advance(4_000);
  expect([
    s.files.has(`${ DIR }/dead-0000.json`),
    s.files.has(`${ DIR }/live-0000.json`),
    ps,
  ]).toEqual([ false, true, []]);
});

test('the fleet file holds afk with its time', async ($, on) => {
  const s = await session($, on);
  s.store.set('afk', { at: 5, by: 'hand', on: true });
  await s.clock.advance(4_000);
  expect(JSON.parse(s.files.get(`${ DIR }/fleet.json`) ?? '{}')).toEqual({
    afk: { at: 5, by: 'hand', from: 30_005, on: true },
    v:   1,
  });
  // a line typed inside the grace starts it again
  s.store.set('afk-typed', 4_005);
  await s.clock.advance(4_000);
  expect(s.read('fleet')?.afk).toEqual({
    at:   5,
    by:   'hand',
    from: 34_005,
    on:   true,
  });
  // the clock's own is in effect from its press, whatever he typed before it
  s.store.set('afk', { at: 9, by: 'clock', on: true });
  await s.clock.advance(4_000);
  expect(s.read('fleet')?.afk).toEqual({
    at:   9,
    by:   'clock',
    from: 9,
    on:   true,
  });
  s.store.set('afk', { at: 9_000, on: false });
  await s.clock.advance(4_000);
  expect(s.read('fleet')?.afk).toEqual({
    at:   9_000,
    by:   null,
    from: null,
    on:   false,
  });
});

// FRM-568 slice 5: herdr's band appends his presses; each thread takes what is its own, once, from its start on
const PRESSES = '/home/.claude/shelf/band-presses/band.jsonl';
async function pressed(
  $: Engine,
  on: On,
  lines: (now: number) => Record<string, unknown>[],
  startedAt = -60_000,
) {
  const s = await session($, on);
  s.files.set(
    '/home/.claude/sessions/100.json',
    JSON.stringify({ pid: 100, sessionId: A, startedAt }),
  );
  const now = s.clock.now();
  s.files.set(
    PRESSES,
    lines(now)
      .map((l) => JSON.stringify(l))
      .join('\n'),
  );
  await s.clock.advance(4_000);

  return s;
}

test('a fresh thread replays no press older than its start', async ($, on) => {
  const s = await pressed(
    $,
    on,
    (now) => [
      { at: now - 9_000, button: 'wind', on: true, sid: A },
      { at: now - 8_000, button: 'hot', on: true, sid: A },
      { at: now - 7_000, button: 'hot', on: false, sid: A },
    ],
    -500,
  );
  const hotBefore = s.store.get(`hot:${ A }`);
  await s.clock.advance(4_000);
  expect([ s.store.get(`wind:${ A }`), s.store.get(`hot:${ A }`) ]).toEqual([
    undefined,
    hotBefore,
  ]);
});

test('a wind press naming this thread asks for its wind, once', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'wind', on: true, sid: A },
  ]);
  const first = (s.store.get(`wind:${ A }`) as { state?: string })?.state;
  s.store.set(`wind:${ A }`, { at: 1, state: 'writing' });
  await s.clock.advance(4_000);
  expect([
    first,
    (s.store.get(`wind:${ A }`) as { state?: string })?.state,
  ]).toEqual([ 'asked', 'writing' ]);
});

test('a wind press naming another thread is not taken here', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'wind', on: true, sid: B },
  ]);
  expect(s.store.get(`wind:${ A }`)).toBeUndefined();
});

test('a press dated ahead of now is never taken', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now + 60_000, button: 'wind', on: true, sid: A },
  ]);
  expect(s.store.get(`wind:${ A }`)).toBeUndefined();
});

test('a herdr AFK press turns afk on, as the cc button does', async ($, on) => {
  // a poll past the first, which writes the whole shelf: the fleet file follows the press on every tick
  const s = await pressed($, on, () => []);
  const now = s.clock.now();
  s.files.set(
    PRESSES,
    JSON.stringify({ at: now - 1_000, button: 'afk', on: true }),
  );
  await s.clock.advance(4_000);
  expect([
    (s.store.get('afk') as { on?: boolean })?.on,
    JSON.parse(s.files.get(`${ DIR }/fleet.json`) ?? '{}').afk?.on,
  ]).toEqual([ true, true ]);
});

test('a cc AFK press after a herdr one wins over a thread that reads the herdr line late', async ($, on) => {
  const s = await pressed($, on, () => []);
  const now = s.clock.now();
  s.files.set(
    PRESSES,
    JSON.stringify({ at: now - 2_000, button: 'afk', on: true }),
  );
  s.store.set('afk', { at: now - 1_000, on: false });
  await s.clock.advance(4_000);
  expect((s.store.get('afk') as { on?: boolean })?.on).toBe(false);
});

test('a hot press naming this thread sets its hot', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'hot', on: true, sid: A },
  ]);
  expect(s.store.get(`hot:${ A }`)).toMatchObject({
    since: expect.any(Number),
  });
});

// FRM-729 slice H: a thread's menu in herdr sets its own keep-hot cool-off through the same press file
test("a hot press with hours sets the thread's own cool-off, a null one gives it back to its seat", async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'hot', hours: 24, on: true, sid: A },
  ]);
  const own = (s.store.get(`hot:${ A }`) as { hours?: number }).hours;
  s.files.set(
    PRESSES,
    JSON.stringify({
      at:     s.clock.now() - 100,
      button: 'hot',
      hours:  null,
      on:     true,
      sid:    A,
    }),
  );
  await s.clock.advance(4_000);
  expect([ own, s.store.get(`hot:${ A }`) ]).toEqual([
    24,
    { since: expect.any(Number) },
  ]);
});

test('the state file names the hours a thread stays warm for, its own over the default', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'hot', hours: 48, on: true, sid: A },
  ]);
  const hours = () =>
    JSON.parse(s.files.get(`${ DIR }/${ A }.json`) ?? '{}').hotHours;
  const own = hours();
  s.files.set(
    PRESSES,
    JSON.stringify({
      at:     s.clock.now() - 100,
      button: 'hot',
      hours:  null,
      on:     true,
      sid:    A,
    }),
  );
  await s.clock.advance(12_000);
  expect([ own, hours() ]).toEqual([ 48, 5 ]);
});

test("an exit keeps a thread's own cool-off, so its resume finds it", async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'hot', hours: 48, on: true, sid: A },
  ]);
  await $.session.end({ reason: 'other', sessionId: A } as never);
  expect(s.store.get(`hot:${ A }`)).toMatchObject({ hours: 48 });
});

test('a hot press with hours past the 🎛️ range keeps the seat default', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'hot', hours: 500, on: true, sid: A },
  ]);
  expect(s.store.get(`hot:${ A }`)).toEqual({ since: expect.any(Number) });
});

test('a press taken once is never taken again over a later change', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 1_000, button: 'hot', on: false, sid: A },
  ]);
  s.store.set(`hot:${ A }`, { since: 1 });
  await s.clock.advance(4_000);
  expect(s.store.get(`hot:${ A }`)).toEqual({ since: 1 });
});

// sixth sense round 1 on 9efae626: the latest of two fleet presses in one poll wins; a line dated ahead stays refused
test('two afk presses in one poll end as the newer one says', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now - 2_000, button: 'afk', on: true },
    { at: now - 1_000, button: 'afk', on: false },
  ]);
  expect((s.store.get('afk') as { on?: boolean })?.on).toBe(false);
});

test('a line dated ahead of now is never taken once its time passes', async ($, on) => {
  const s = await pressed($, on, (now) => [
    { at: now + 30_000, button: 'wind', on: true, sid: A },
  ]);

  for (let i = 0; i < 15; i++) await s.clock.advance(4_000);
  expect(s.store.get(`wind:${ A }`)).toBeUndefined();
});

// o95: herdr's 🔓 press flips the merge override fleet-wide; «on» is the state asked, held until he presses off (o103)
const OVERRIDE = '/home/.local/state/x/operator-override.json';
async function overridePressed(
  $: Engine,
  on: On,
  lines: (now: number) => Record<string, unknown>[],
  store?: { mtime: number; text: string },
  settings?: string,
) {
  const s = await pressed($, on, () => []);
  const now = s.clock.now();
  if (settings) s.files.set(BAND_SETTINGS, settings);
  if (store) {
    s.files.set(OVERRIDE, store.text);
    s.mtimes.set(OVERRIDE, now + store.mtime);
  }
  s.files.set(
    PRESSES,
    lines(now)
      .map((l) => JSON.stringify(l))
      .join('\n'),
  );
  await s.clock.advance(4_000);

  return s;
}

test('an override on press turns the prs grant on by band, with no end', async ($, on) => {
  const s = await overridePressed($, on, (now) => [
    { at: now - 1_000, button: 'override', on: true },
  ]);
  expect(JSON.parse(s.files.get(OVERRIDE) ?? '{}')).toEqual({
    prs: { at: expect.any(String), by: 'band' },
  });
});

// dima 23:10 on o111: on until off by default, a 2 h window if his band setting asks for one
const BAND_SETTINGS = '/home/.claude/shelf/band-settings.json';

for (const [ window, until ] of [
  [ 'off', undefined ],
  [ '2h', 2 * 60 * 60 * 1000 ],
] as const)
  test(`an override on press with the window ${ window } ${ until ? 'ends 2 h after the press' : 'holds until he presses off' }`, async ($, on) => {
    let at = 0;
    const s = await overridePressed(
      $,
      on,
      (now) => {
        at = now - 1_000;

        return [{ at, button: 'override', on: true }];
      },
      undefined,
      JSON.stringify({ overrideWindow: window }),
    );
    expect(JSON.parse(s.files.get(OVERRIDE) ?? '{}').prs).toEqual({
      at: new Date(at).toISOString(),
      by: 'band',
      ...(until ? { until: new Date(at + until).toISOString() } : {}),
    });
  });

// the hunt's B1-9: a store that will not parse is left as it is, never written over with the press alone
for (const [ said, isOn, text, kept ] of [
  [
    'an override off press clears every grant',
    false,
    '{"prs":{"at":"x","by":"word"}}',
    '{}',
  ],
  [
    'an override press over an unreadable store writes nothing',
    true,
    '{x',
    '{x',
  ],
] as const)
  test(said, async ($, on) => {
    const s = await overridePressed(
      $,
      on,
      (now) => [{ at: now - 1_000, button: 'override', on: isOn }],
      { mtime: -9_000, text },
    );
    expect(s.files.get(OVERRIDE)).toBe(kept);
  });

test('an override on then off in one poll ends off', async ($, on) => {
  const s = await overridePressed(
    $,
    on,
    (now) => [
      { at: now - 2_000, button: 'override', on: true },
      { at: now - 1_000, button: 'override', on: false },
    ],
    {
      mtime: -9_000,
      text:  JSON.stringify({ prs: { at: 'x', by: 'word' } }),
    },
  );
  expect(s.files.get(OVERRIDE)).toBe('{}');
});

test("an override press older than the store's last write is not taken", async ($, on) => {
  const s = await overridePressed(
    $,
    on,
    (now) => [{ at: now - 1_000, button: 'override', on: true }],
    { mtime: -500, text: '{}' },
  );
  expect(s.files.get(OVERRIDE)).toBe('{}');
});

test('an override press dated ahead of now is never taken', async ($, on) => {
  const s = await overridePressed($, on, (now) => [
    { at: now + 30_000, button: 'override', on: true },
  ]);

  for (let i = 0; i < 15; i++) await s.clock.advance(4_000);
  expect(s.files.get(OVERRIDE)).toBeUndefined();
});

test('exit 1: two joins written before a turn land in it in order, once, and read joined only after it completes', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', '/first') + row('j2', '/second'));
  await say($);
  await step($);
  await s.clock.advance(12_000);
  const during = s.read(A)?.joins;
  await endTurn($);
  await say($);
  expect([ said(s), during, s.read(A)?.joins ]).toEqual([
    [
      '🍕 dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:\n«/first»\n«/second»',
    ],
    { joined: [], taken: [ 'j1', 'j2' ], waiting: [ 'j1', 'j2' ] },
    { joined: [ 'j1', 'j2' ], taken: [], waiting: [] },
  ]);
});

test('exit 1 twins: a broken line, a row with no id and an id written twice each land once or not at all', async ($, on) => {
  const s = await session($, on);
  s.files.set(
    JOINS,
    `${ row('j1', '/one') }{"id":"j2","text":"half${ '\n' }${ JSON.stringify({ text: 'no id' }) }\n${ row('j1', '/again') }${ row('j3', '/three') }`,
  );
  await say($);
  await endTurn($);
  expect([ said(s), s.read(A)?.joins ]).toEqual([
    [
      '🍕 dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:\n«/one»\n«/three»',
    ],
    { joined: [ 'j1', 'j3' ], taken: [], waiting: [] },
  ]);
});

test('a slash row joins the turn like words: herdr pushes none (o3)', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', '/compact'));
  await say($);
  await endTurn($);
  expect([ said(s), s.read(A)?.joins ]).toEqual([
    [
      '🍕 dima wrote this in herdr while you worked; it joins this turn as his own words:\n«/compact»',
    ],
    { joined: [ 'j1' ], taken: [], waiting: [] },
  ]);
});

// a real grade row of 26 Nov, as herdr writes it with its kind (FRM-630)
const GRADE =
  '🎚️ grade: dima graded 👎🏼 "Not tried yet: a 👎🏼 with a why takes the same path…" (reply b8f5af3a 18:41): le\'s try.\nnot a fit (a case for the comms log, not a request)';
const gradeRow = (id: string) =>
  `${ JSON.stringify({ id, kind: 'grade', text: GRADE }) }\n`;

const NUDGE_ONE =
  '🎚️ dima graded a reply: name its grade and the reply in this reply, then write its comms case: a 👍 a shape to keep, a 👎 one to cut.';

test('a grade row joins as its own entry, its text whole, outside his words', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, gradeRow('g1'));
  await say($);
  await endTurn($);
  expect(said(s)).toEqual([ GRADE, NUDGE_ONE ]);
});

test('a grade written mid-turn joins at the next tool step as its own entry, with its nudge', async ($, on) => {
  const s = await session($, on);
  await say($);
  await step($);
  s.files.set(JOINS, gradeRow('g1'));
  const entries =
    (await $.tool.call({ command: 'ls', tool: 'Bash' })).context ?? [];
  expect(entries.filter((l) => l.startsWith('🎚️'))).toEqual([ GRADE, NUDGE_ONE ]);
});

test('two grades get one nudge that counts them, and words alone get none', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, gradeRow('g1') + gradeRow('g2'));
  await say($);
  await endTurn($);
  s.files.set(JOINS, row('j1', 'plain'));
  await say($);
  await endTurn($);
  expect(said(s).filter((l) => l.startsWith('🎚️ dima graded'))).toEqual([
    '🎚️ dima graded 2 replies: name each grade and its reply in this reply, then write its comms case: a 👍 a shape to keep, a 👎 one to cut.',
  ]);
});

test('a grade row between two word rows leaves the words wrapped, in order, and joins apart', async ($, on) => {
  const s = await session($, on);
  s.files.set(
    JOINS,
    row('j1', '/first') + gradeRow('g1') + row('j2', '/second'),
  );
  await say($);
  await endTurn($);
  expect(said(s)).toEqual([
    '🍕 dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:\n«/first»\n«/second»',
    GRADE,
    NUDGE_ONE,
  ]);
});

test('exit 2: an Esc after the hand-in stamps nothing, and the rows land again at the next turn, once', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', '/first') + row('j2', '/second'));
  await say($);
  await endTurn($, true);
  const after = s.read(A)?.joins;
  await say($);
  await endTurn($);
  await say($);
  expect([ said(s).length, after, s.read(A)?.joins ]).toEqual([
    2,
    { joined: [], taken: [], waiting: [ 'j1', 'j2' ] },
    { joined: [ 'j1', 'j2' ], taken: [], waiting: [] },
  ]);
});

test('exit 3: a join into an idle thread reads waiting and starts no turn, then lands at its next turn', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', '/hi'));
  await s.clock.advance(60_000);
  const idle = [ s.contexts.length, s.read(A)?.joins ];
  await say($);
  expect([ idle, said(s).length ]).toEqual([
    [ 0, { joined: [], taken: [], waiting: [ 'j1' ] }],
    1,
  ]);
});

test('a keep-hot ping due while a quill message waits carries it in, joined at its end (FRM-729:W10)', async ($, on) => {
  const s = await session($, on, { pollMs: 60_000 });
  await say($);
  await endTurn($);
  s.files.set(JOINS, row('j1', 'while you idled'));
  await s.clock.advance(50 * 60_000);
  const sent = [ ...s.sent ];
  await endTurn($);
  expect([ sent, s.read(A)?.joins.joined ]).toEqual([
    [ expect.stringContaining('«while you idled»') ],
    [ 'j1' ],
  ]);
});

test('a quill message a ping turn carries lands once, though his prompt meets that turn', async ($, on) => {
  const s = await session($, on, { pollMs: 60_000 });
  await say($);
  await endTurn($);
  s.files.set(JOINS, row('j1', 'while you idled'));
  await s.clock.advance(50 * 60_000);
  await say($, 'and one more thing');
  await step($);
  await endTurn($);
  await say($, 'next');
  const carried = [ ...s.sent, ...s.contexts.flat() ].filter((l) =>
    l.includes('«while you idled»'),
  );
  expect(carried).toHaveLength(1);
});

test('exit 4: a thread that ends hands its waiting joins back as herdr wrote them, the joined ones not', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', '/took'));
  await say($);
  await endTurn($);
  s.files.set(JOINS, row('j1', '/took') + row('j2', '/waits'));
  await $.session.end({ reason: 'other', sessionId: A } as never);
  expect([
    s.files.get(BACK),
    s.files.has(JOINS),
    said(s).length,
    s.store.has(`join-done:${ A }`),
  ]).toEqual([ row('j2', '/waits'), false, 1, false ]);
});

test('exit 4: a killed thread hands its joins back at the sweep, and while herdr holds the lock it waits for the next', async ($, on) => {
  const s = await session($, on);
  const dead = 'dead-0000';
  s.files.set(`${ DIR }/${ dead }.json`, JSON.stringify({ pid: 200, v: 1 }));
  s.files.set(`/home/.claude/shelf/herdr-joins/${ dead }.jsonl`, row('j1', 'hi'));
  s.dirs.add(`/home/.claude/shelf/herdr-joins/${ dead }.jsonl.lock`);
  await s.clock.advance(4_000);
  const held = s.files.has(`${ DIR }/${ dead }.json`);
  s.dirs.clear();

  // the sweep runs every 5th shelf pass, a shelf pass every 3rd poll
  for (let i = 0; i < 15; i++) await s.clock.advance(4_000);
  expect([
    held,
    s.files.has(`${ DIR }/${ dead }.json`),
    s.files.get(`/home/.claude/shelf/herdr-joins/back/${ dead }.jsonl`),
    s.files.has(`/home/.claude/shelf/herdr-joins/${ dead }.jsonl`),
  ]).toEqual([ true, false, row('j1', 'hi'), false ]);
});

// wisphunter on aa2c7d89: five review fixes, each row red on that commit
test('a thread past 500 joins never hands an old one in again', async ($, on) => {
  const s = await session($, on);
  const many = Array.from({ length: 500 }, (_, i) => `x${ i }`);
  s.store.set(`join-done:${ A }`, [ 'j0', ...many ]);
  s.files.set(JOINS, row('j0', '/old') + row('j1', '/new'));
  await say($);
  await endTurn($);
  await say($);
  expect(said(s).map((l) => l.includes('«/old»'))).toEqual([ false ]);
});

test('a lock a crash left, older than the age herdr reads too, is broken: the rows go back at once', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'waits'));
  s.dirs.add(`${ JOINS }.lock`);
  s.mtimes.set(`${ JOINS }.lock`, s.clock.now() - 30_000);
  await $.session.end({ reason: 'clear', sessionId: A } as never);
  expect([
    s.files.get(BACK),
    s.files.has(JOINS),
    s.dirs.has(`${ JOINS }.lock`),
  ]).toEqual([ row('j1', 'waits'), false, false ]);
});

// FRM-555 step 130: two waiters read one stale lock; the peer breaks it and takes it fresh before this session's next
// step, so this session never breaks the peer's fresh lock (herdr's shelf-lock.test.ts runs the same script in a real shell)
test('a stale lock a peer breaks first is never broken twice: the rows wait for the peer', async ($, on) => {
  const s = await session($, on);
  const lock = `${ JOINS }.lock`;
  s.files.set(JOINS, row('j1', 'waits'));
  s.dirs.add(lock);
  s.mtimes.set(lock, s.clock.now() - 30_000);
  let fails = 0;
  s.taps.run = ([ cmd, dir ]) => {
    // after this session's own failed mkdir, the peer breaks the stale lock and takes it fresh
    if (cmd === 'mkdir' && dir === lock && fails++ === 0) return;
    if (fails === 1 && cmd !== 'ps') {
      s.mtimes.set(lock, s.clock.now());
      fails++;
    }
  };
  await $.session.end({ reason: 'clear', sessionId: A } as never);
  expect([ s.files.get(BACK), s.dirs.has(lock), s.files.has(JOINS) ]).toEqual([
    undefined,
    true,
    true,
  ]);
});

test('a hand-back the lock refused at /clear goes back at a later sweep', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'waits'));
  s.dirs.add(`${ JOINS }.lock`);
  await $.session.end({ reason: 'clear', sessionId: A } as never);
  const held = s.files.has(BACK);
  s.dirs.clear();

  for (let i = 0; i < 15; i++) await s.clock.advance(4_000);
  expect([ held, s.files.get(BACK), s.files.has(JOINS) ]).toEqual([
    false,
    row('j1', 'waits'),
    false,
  ]);
});

test('one dead thread whose hand-back throws leaves the sweep going for the rest', async ($, on) => {
  const s = await session($, on);

  for (const dead of [ 'dead-a000', 'dead-b000' ]) {
    s.files.set(`${ DIR }/${ dead }.json`, JSON.stringify({ pid: 200, v: 1 }));
    s.files.set(
      `/home/.claude/shelf/herdr-joins/${ dead }.jsonl`,
      row('j1', dead),
    );
  }
  s.failMv.add('/home/.claude/shelf/herdr-joins/back/dead-a000.jsonl');
  await s.clock.advance(4_000);
  expect([
    s.files.has(`${ DIR }/dead-a000.json`),
    s.files.has(`${ DIR }/dead-b000.json`),
  ]).toEqual([ true, false ]);
});

test('with 🍕 herdr joins off, the state file draws no joins', async ($, on) => {
  const s = await session($, on);
  s.store.set('shown', { 'stash.joins': false });
  s.files.set(JOINS, row('j1', 'hi'));
  await s.clock.advance(12_000);
  expect(s.read(A)?.joins).toBeNull();
});

// sixth sense round 1 on 853e3898: prompt.submit fires when a prompt is queued, before its turn runs (engine.md)
test('a prompt queued behind a running turn carries no joins: that turn ends with them waiting', async ($, on) => {
  const s = await session($, on);
  await say($, 'turn A');
  s.files.set(JOINS, row('j1', 'first') + row('j2', 'second'));
  await say($, 'queued B');
  await endTurn($);
  expect([ said(s), s.read(A)?.joins ]).toEqual([
    [],
    { joined: [], taken: [], waiting: [ 'j1', 'j2' ] },
  ]);
});

test('an Esc on a turn with a prompt queued behind it hands the joins in once, at the next tool step', async ($, on) => {
  const s = await session($, on);
  await say($, 'turn A');
  s.files.set(JOINS, row('j1', 'first') + row('j2', 'second'));
  await say($, 'queued B');
  await endTurn($, true);
  // the queued prompt's own turn begins, as Claude Code starts it
  await $.turn.start({ text: 'queued B', turnId: 't2' });
  const first = await step($);
  const again = await step($);
  await endTurn($);
  expect([
    said(s).length,
    s.sends.texts,
    `${ first }${ again }`.includes('first'),
    s.read(A)?.joins,
  ]).toEqual([
    0,
    [ 'first', 'second' ],
    false,
    { joined: [ 'j1', 'j2' ], taken: [], waiting: [] },
  ]);
});

test('a hand-back keeps a line this side could not read, as herdr wrote it', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, `${ row('j1', 'ok') }{"id":"j2","text":"half\n`);
  await $.session.end({ reason: 'other', sessionId: A } as never);
  expect(s.files.get(BACK)).toBe(`${ row('j1', 'ok') }{"id":"j2","text":"half\n`);
});

test("an ask's link rides its row in the state file beside its pick", async ($, on) => {
  const s = await session($, on);
  await orbit($, {
    asks: [
      {
        area: 'mods',
        link: 'https://linear.app/x-com/issue/FRM-1',
        pick: 'yes',
        text: 'ship it',
        why:  'a test ask',
      },
      { area: 'mods', pick: 'no', text: 'hold it', why: 'a test ask' },
    ],
    op: 'add',
  });
  const asks = (s.read(A) as { asks: { link?: string }[] }).asks;
  expect(asks[ 0 ]).toMatchObject({
    id:   'o1',
    link: 'https://linear.app/x-com/issue/FRM-1',
    pick: 'yes',
  });
  expect(asks[ 1 ]?.link).toBeUndefined();
});

// FRM-618 slice D exit 1: working, waiting or idle, written beside the wait, each with the time it began
const T0 = 1_000_000;
const watch = { description: 'ci', id: 'w1', type: 'monitor' };

test('a running turn reads working', () => {
  expect(activityOf(null, { isBusy: true }, T0)).toEqual({
    since: T0,
    state: 'working',
  });
});

test("a turn that ended with a watch alive reads waiting from the turn's end", () => {
  const was = { since: T0, state: 'working' as const };
  expect(
    activityOf(
      was,
      { endedAt: T0 + 50, isBusy: false, tasks: [ watch ] },
      T0 + 60,
    ),
  ).toEqual({ since: T0 + 50, state: 'waiting' });
});

test('a 🔭 line naming dima reads waiting with no watch alive', () => {
  expect(
    activityOf(
      null,
      { endedAt: T0, isBusy: false, wait: 'waiting on **🙋‍♂️ dima**' },
      T0 + 5,
    ),
  ).toEqual({ since: T0, state: 'waiting' });
});

test('a turn that ended with neither reads idle', () => {
  expect(activityOf(null, { endedAt: T0, isBusy: false }, T0 + 5)).toEqual({
    since: T0,
    state: 'idle',
  });
});

test('the watch dying flips waiting to idle at that poll', () => {
  const was = { since: T0, state: 'waiting' as const };
  expect(
    activityOf(
      was,
      {
        endedAt: T0,
        isBusy:  false,
        tasks:   [{ ...watch, state: 'done' as const }],
      },
      T0 + 90_000,
    ),
  ).toEqual({ since: T0 + 90_000, state: 'idle' });
});

// the stored reply as reply-fix.ts writes it once its last watch ended: `wait` reads «ci done», which is no wait
test('a finished watch reads idle, though its «ci done» stays in the wait', () => {
  expect(
    activityOf(
      null,
      {
        endedAt: T0,
        isBusy:  false,
        tasks:   [{ ...watch, state: 'done' as const }],
        wait:    'ci done',
      },
      T0 + 5,
    ),
  ).toEqual({ since: T0, state: 'idle' });
});

test("clio's standing pr watch alone reads idle", () => {
  const standing = {
    command:     'bash ~/frame/_clio/.claude/hooks/watch-once.sh 70',
    description: 'pr 70',
    id:          'w2',
    type:        'monitor',
  };
  expect(
    activityOf(null, { endedAt: T0, isBusy: false, tasks: [ standing ] }, T0 + 5),
  ).toEqual({ since: T0, state: 'idle' });
});

test('an unchanged state keeps the time it began', () => {
  const was = { since: T0, state: 'waiting' as const };
  expect(
    activityOf(
      was,
      { endedAt: T0, isBusy: false, tasks: [ watch ] },
      T0 + 600_000,
    ),
  ).toEqual(was);
});

test("a session's state file carries its state and since", async ($, on) => {
  const s = await session($, on);
  await orbit($, { lines: [ 'now: a' ], op: 'plan' });
  const file = s.read(A);
  expect([ typeof file?.since, file?.state ]).toEqual([ 'number', 'idle' ]);
});

// a reload restarts the module: the state and its since come from what the session kept, so «idle 54m» never jumps back
// FRM-784:W6: the hour herdr draws ❄️ from, the one a cold send is refused by
test('the state file says when the cache is gone, by the newest of its replies and pings, never in a turn', async ($, on) => {
  const s = await session($, on);
  const at = async () => {
    await orbit($, { lines: [ `now: ${ Math.random() }` ], op: 'plan' });

    return s.read(A).coldAt;
  };
  const none = await at();
  s.store.set(`reply:${ A }`, { at: 1000, pingedAt: 5000 });
  const rested = await at();
  s.store.set('shown', { 'stash.cold': false });
  const off = await at();
  s.store.delete('shown');
  await say($);
  expect([ none, rested, off, s.read(A).coldAt ]).toEqual([
    null,
    5000 + 3_600_000,
    null,
    null,
  ]);
});

const DAY = 86_400_000;
test('a thread resumed two days after its quit is cold from its last reply on', async ($, on) => {
  const s = await session($, on, { now: 3 * DAY });
  s.store.set(`reply:${ A }`, { at: DAY, ended: DAY });
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  await orbit($, { lines: [ 'now: a' ], op: 'plan' });
  expect(s.read(A).coldAt).toBe(DAY + 3_600_000);
});

// round 1: a start dropped every reply a day past its exit, so a thread resumed later read «no turn on record» and was
// woken unasked
test("a thread's start keeps the last reply of another that quit a day ago", async ($, on) => {
  const s = await session($, on, { now: 3 * DAY });
  s.store.set(`reply:${ B }`, { at: DAY, ended: DAY });
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  expect(s.store.has(`reply:${ B }`)).toBe(true);
});

for (const [ reason, isKept ] of [
  [ 'resume', true ],
  [ 'other', true ],
  [ 'clear', false ],
] as const)
  test(`a thread left by ${ reason } ${ isKept ? 'keeps' : 'loses' } its last reply, wait and handoff`, async ($, on) => {
    const s = await session($, on);
    const keys = [ 'reply:', 'round-wait:', 'handoff:' ].map((k) => k + A);
    s.store.set(`reply:${ A }`, { at: 1 });
    s.store.set(`round-wait:${ A }`, { name: '🔎 it', sid: B });
    s.store.set(`handoff:${ A }`, { file: 'it.md' });
    await $.session.end({ reason, sessionId: A } as never);
    expect(keys.map((k) => s.store.has(k))).toEqual(keys.map(() => isKept));
  });

test('a compact warms a cold thread', async ($, on) => {
  on('session.compact', (_$, e) => ({ messages: e.messages }) as never);
  const s = await session($, on, { now: DAY });
  s.store.set(`reply:${ A }`, { at: 1000 });
  await $.session.compact({
    messages: [{ role: 'user', text: 'the talk so far', toolUses: [] }],
    trigger:  'manual',
  } as never);
  await orbit($, { lines: [ 'now: a' ], op: 'plan' });
  expect(s.read(A).coldAt).toBe(DAY + 3_600_000);
});

// FRM-784:W8: what a cold thread's «no handoff» stands on
const HANDOFFS = '/home/.claude/shelf/handoffs';
test('the file says whether the thread left a handoff: until work, a later turn, or whoever takes it over', async ($, on) => {
  const START = Date.UTC(2026, 11, 23, 14, 0, 0);
  const s = await session($, on, { now: START });
  const has = async () => {
    await orbit($, { lines: [ `now: ${ Math.random() }` ], op: 'plan' });

    return s.read(A).handoff;
  };
  let stamp = 140_000;
  const write = async (
    slug: string,
    { audience = 'codie', author = 'codie', named = slug } = {},
  ) => {
    await s.clock.advance(1000);
    stamp += 1;
    s.sends.onCall = async () => {
      s.files.set(
        `${ HANDOFFS }/${ audience }--code--${ named }--by-${ author }--20261223T${ stamp }Z.md`,
        'x',
      );
    };
    await $.tool.call({
      command: `x handoff write --slug ${ slug } --author codie --json <<'E' | tail -1`,
      tool:    'Bash',
    });
    s.sends.onCall = undefined;
  };
  const none = await has();
  await say($);
  await write('lane-1');
  const written = await has();
  await endTurn($);
  const rested = await has();
  await say($);
  await endTurn($);
  const talked = await has();
  await say($);
  await write('lane-2');
  await $.tool.call({
    command: 'git commit -m "the handoff write door"',
    tool:    'Bash',
  });
  const worked = await has();
  await write('lane-3');
  s.files.delete(
    [ ...s.files.keys() ].find((f) => f.includes('--lane-3--')) ?? '',
  );
  const taken = await has();
  await write('lane-4', { named: 'another-thread' });
  // a twin slug another thread wrote, and one left for another member
  await write('lane-5', { audience: 'any', author: 'designer' });
  await write('lane-6', { audience: 'sixth-sense' });
  await s.clock.advance(60_000);
  await $.tool.call({ command: 'x handoff write --slug lane-1', tool: 'Bash' });
  expect([ none, written, rested, talked, worked, taken, await has() ]).toEqual([
    false,
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
});

const FINAL = 'next: FRM-1 main:31d9ae1c final: 19bb3051 spec: a';
const WAITS = [ 'waiting', 'waiting on **🔎 it**' ];
const RESTS = [ 'idle', null ];
type RoundRow = {
  // what comes after the send, and what the row says then
  after?:    'answer' | 'clear' | 'clio' | 'die' | 'quit' | 'reopen';
  // its words, a verdict unless named
  answer?:   string;
  isFailed?: boolean;
  message?:  string;
  // the sender's role, and the receiver's
  roles?:    readonly [string, string];
  says?:     readonly unknown[];
  waits?:    boolean;
};
const rounds: Record<string, RoundRow> = {
  'at a round, until its answer': {
    after:   'answer',
    message: 'round 2 on 19bb3051',
    says:    RESTS,
  },
  "at a pr lane's final": {
    message: 'final: https://github.com/a/b/pull/7 19bb3051',
  },
  // real first lines of 13 to 23 Dec
  'at a final that names its base': {
    message:
      'next: FRM-763 step 46, vitest leaves · base 07cde5c1, final 0f7dfdc7, spec a',
  },
  'at a final with its sha glued on': {
    message: 'slice C new: main:2efc2309 final:2d351a82, exit 3',
  },
  'at a final on the look': {
    message:
      'next: FRM-614 · final on the look: https://a.b/pull/237, head 5e2664bd',
  },
  'at an asked final': {
    message:
      '[ask] final: vellum slice 1a is ready for round 1. https://a.b/pull/237 , head 583a026b',
  },
  'at a done with «final» last': {
    message:
      '[done] vellum slice 1b is ready for your round: https://a.b/pull/237 head 8dd0d4291f0d «final»',
  },
  'never at a final still to come': {
    message: 'final is not final yet: head 8dd0d4291f0d, exit 5 is being built',
    waits:   false,
  },
  'never at words on an old final': {
    message: 'the two numbers my «final» on 87360953 left open, both in now.',
    waits:   false,
  },
  "through its mod's own line": {
    after:  'answer',
    answer: `held: 🔎 it is compacting; your message joins its next turn`,
    says:   WAITS,
  },
  'until it dies':                    { after: 'die', says: RESTS },
  "through clio's word":              { after: 'clio', says: WAITS },
  'through its own quit':             { after: 'quit', says: WAITS },
  'when it resumed as a new process': { after: 'reopen', says: WAITS },
  'never after a plain word':         {
    message: 'one more commit, then the final',
    waits:   false,
  },
  'never for a round sent to clio': {
    roles: [ 'codie', 'coordinator' ],
    waits: false,
  },
  'never for a sender that is no codie': {
    roles: [ 'coordinator', 'sixth-sense' ],
    waits: false,
  },
  'never for a send that failed': { isFailed: true, waits: false },
};

for (const [ what, r ] of Object.entries(rounds))
  test(`a codie waits on its sixth sense ${ what }`, async ($, on) => {
    on('session.receive', (_$, e) => ({ text: e.text }));
    if (r.isFailed)
      on(
        'tool.call',
        () => ({ result: { success: false }, text: '' }) as never,
      );
    const s = await session($, on);
    const [ mine, its ] = r.roles ?? [ 'codie', 'sixth-sense' ];
    const live = (pid: number, name: string, sessionId: string) => {
      s.alive.add(pid);
      s.files.set(
        `/home/.claude/sessions/${ pid }.json`,
        JSON.stringify({ name, pid, sessionId, status: 'idle' }),
      );
    };
    live(100, '🔧 it', A);
    live(200, '🔎 it', B);
    live(300, '🦉 clio', 'c3c3c3c3-0000');
    s.files.set(
      '/home/.claude/shelf/threads.json',
      JSON.stringify({
        threads: [
          { display: '🔧 it', role: mine, sessionId: A },
          { display: '🔎 it', role: its, sessionId: B },
        ],
      }),
    );
    const now = async () => {
      await orbit($, { lines: [ `now: ${ Math.random() }` ], op: 'plan' });
      const { round, state, wait } = s.read(A);
      // hang-heal reads the round's own field, the row its words: one never stands without the other
      expect(round === B).toBe(wait === WAITS[ 1 ]);

      return [ state, wait ];
    };
    const at = (pid: number) => `uds:/tmp/cc-socks/${ pid }.sock`;
    await $.tool.call({
      message: r.message ?? FINAL,
      to:      at(200),
      tool:    'SendMessage',
    } as never);
    expect(await now()).toEqual(r.waits === false ? RESTS : WAITS);
    if (!r.after) return;
    if (r.after === 'die' || r.after === 'reopen') s.alive.delete(200);
    if (r.after === 'reopen') live(400, '🔎 it', B);
    if (r.after === 'quit')
      await $.session.end({ reason: 'other', sessionId: A } as never);
    if (r.after === 'answer' || r.after === 'clio')
      await $.session.receive({
        origin: { kind: 'peer' },
        text:   `<cross-session-message from="${ at(r.after === 'clio' ? 300 : 200) }" from-name="x">\n${ r.answer ?? 'round 1 on 19bb3051' }\n</cross-session-message>`,
      });
    expect(await now()).toEqual(r.says);
  });

test('a kept idle state keeps its since through a reload', async ($, on) => {
  const s = await session($, on);
  s.state.set('activity', { since: 42, state: 'idle' });
  await s.clock.advance(60_000);
  await orbit($, { lines: [ 'now: b' ], op: 'plan' });
  expect(s.read(A)?.since).toBe(42);
});

// herdr's bar and antenna's dot read working from the file: a turn's start writes it then, never at the next poll
test('a prompt writes the file working at once', async ($, on) => {
  const s = await session($, on);
  await say($);
  expect(s.read(A)?.state).toBe('working');
});

test('a prompt that takes his herdr tick writes the ask locked at once', async ($, on) => {
  const s = await session($, on);
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' }],
    op:   'add',
  });
  s.files.set(ORBIT_TICKS, tickO1(s.clock.now()));
  await say($);
  expect(s.read(A)?.asks?.[ 0 ]?.isLocked).toBe(true);
});

// a prompt queued behind a running turn fires no second prompt.submit when its own turn begins
async function queuedTurn(
  $: Engine,
  s: Awaited<ReturnType<typeof session>>,
  agentId?: string,
) {
  await say($);
  await say($, 'queued B');
  await endTurn($);
  // the poll between the two turns writes the first one's end
  await s.clock.advance(30_000);
  const ended = s.read(A)?.state;
  await $.turn.start({ agentId, text: 'queued B', turnId: 't2' });

  return ended;
}
test('a turn begun from a queued prompt writes the file working at its start', async ($, on) => {
  const s = await session($, on);
  const ended = await queuedTurn($, s);
  expect([ ended, s.read(A)?.state ]).toEqual([ 'idle', 'working' ]);
});

test("a subagent's start after the turn ended leaves the thread's file idle", async ($, on) => {
  const s = await session($, on);
  await queuedTurn($, s, 'sub1');
  await s.clock.advance(30_000);
  expect(s.read(A)?.state).toBe('idle');
});

// the module variables outlive a conversation, never a quit: the next prompt after one is the first of its session
async function promptAfterEnd(
  $: Engine,
  s: Awaited<ReturnType<typeof session>>,
  reason: 'other' | 'clear' | 'resume',
) {
  await say($);
  await $.session.end({ reason, sessionId: A } as never).catch(() => undefined);
  s.files.set(JOINS, row('j1', '/first'));
  await say($, 'B');

  return said(s).length;
}
test('a quit leaves no running turn: the next prompt carries the joins', async ($, on) => {
  const s = await session($, on);
  expect(await promptAfterEnd($, s, 'other')).toBe(1);
});

test('a quit whose own work throws leaves no running turn either', async ($, on) => {
  const s = await session($, on);
  s.refused.isDelete = true;
  expect(await promptAfterEnd($, s, 'other')).toBe(1);
});

for (const reason of [ 'clear', 'resume' ] as const)
  test(`a ${ reason } mid-turn keeps the running turn: the next prompt carries no joins`, async ($, on) => {
    const s = await session($, on);
    expect(await promptAfterEnd($, s, reason)).toBe(0);
  });

// each poll reads `herdr-seen` once; a second start on the same copy takes the poll over, a quit ends it
async function pollsIn(s: Awaited<ReturnType<typeof session>>) {
  s.reads.length = 0;
  await s.clock.advance(120_000);

  return s.reads.filter((key) => key === 'herdr-seen').length;
}
test('a second start polls once, as one start does', async ($, on) => {
  const s = await session($, on);
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  expect(await pollsIn(s)).toBe(30);
});

test('a quit ends the poll', async ($, on) => {
  const s = await session($, on);
  await $.session.end({ reason: 'other', sessionId: A } as never);
  expect(await pollsIn(s)).toBe(0);
});

// the file by herdr/contracts/herdr-state.schema.json, which this overlay copy cannot reach: herdr's state-schema.test.ts
// reads the two lists here and holds them equal to the schema's
const STATE_FIELDS = [
  'asks',
  'at',
  'bandTaken',
  'coldAt',
  'ctx',
  'handoff',
  'hiddenAsks',
  'hot',
  'hotHours',
  'joins',
  'label',
  'model',
  'name',
  'pid',
  'plan',
  'round',
  'sid',
  'since',
  'state',
  'succ',
  'taken',
  'v',
  'wait',
  'wind',
];
const STATES = [ 'working', 'waiting', 'idle' ];
test("the state file holds the schema's fields, no more and no fewer", async ($, on) => {
  const s = await session($, on);
  await orbit($, { lines: [ 'now: a' ], op: 'plan' });
  const file = s.read(A) ?? {};
  expect(Object.keys(file).sort()).toEqual(STATE_FIELDS);
  expect(STATES).toContain(file.state);
});

// FRM-712 exit 2: what one turn carries when a grade, an annotation, an orbit tick and a typed line all join it, pinned
// from main before the one door; herdr finds each joined line back by its exact text
const ANNOTATION =
  'dima on "The desktop app connected to the test server and asked it for its resources." (reply 71a62d30 11:40, 2 back): can you confirm that with a quick search?';
test('the golden joined turn: a grade, an annotation, an orbit tick and a typed line, each line as main writes it', async ($, on) => {
  const s = await session($, on);
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' }],
    op:   'add',
  });
  s.files.set(
    JOINS,
    `${ gradeRow(
      'g1',
    ) }${ JSON.stringify({ id: 'a1', text: ANNOTATION }) }\n${ row('j1', 'and also the second one') }`,
  );
  s.files.set(ORBIT_TICKS, tickO1(s.clock.now()));
  await say($);
  const lines = [
    ...(s.contexts.at(-1) ?? []),
    ...s.typed
      .at(-1)!
      .split('\n\n')
      .map((l) => `«${ l }»`),
  ].flatMap((l) => l.split('\n'));
  expect(
    GOLDEN_JOINED_TURN.flatMap((l) => l.split('\n'))
      .filter((l) => !GOLDEN_HEADS.test(l))
      .filter((l) => !lines.includes(l)),
  ).toEqual([]);
});
// the lines the kinds table may reword: the heads and the grade's nudge
const GOLDEN_HEADS = /^(?:🍕 dima wrote|orbit: dima marked|🎚️ dima graded)/u;

// FRM-712 exits 1 and 3: one door over herdr's join file and orbit's store, each entry from its row of the kinds table
const ORBIT_TICKS = `/home/.claude/shelf/orbit-ticks/${ A }.jsonl`;
// his 🛎️ on o1 from herdr, a moment after now
const tickO1 = (now: number) =>
  `${ JSON.stringify({ at: now + 1, id: 'o1', pick: 'yes', text: 'ship it', verdict: 'tick' }) }\n`;
const DOOR_HEADS = /^(?:🍕|🎚️|orbit: dima marked)/u;
async function fourQueued($: Engine, s: Awaited<ReturnType<typeof session>>) {
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' }],
    op:   'add',
  });
  await say($);
  s.files.set(
    JOINS,
    `${ gradeRow(
      'g1',
    ) }${ JSON.stringify({ id: 'a1', text: ANNOTATION }) }\n${ row('j1', 'and also the second one') }`,
  );
  s.files.set(ORBIT_TICKS, tickO1(s.clock.now()));
}
const doorEntries = (s: { contexts: string[][] }, turn: number) =>
  (s.contexts.at(turn) ?? []).filter((l) => DOOR_HEADS.test(l));

test('exit 1: a grade, an annotation, a tick and a typed line queued while a turn runs join the next one, each from its row', async ($, on) => {
  const s = await session($, on);
  await fourQueued($, s);
  await endTurn($);
  await say($, 'next');
  expect(doorEntries(s, -1)).toEqual([
    'orbit: dima marked an ask. answer each in this reply, then call mcp__x-mod-stash__orbit: resolve the answered ids, or follow one that needs another round.\n- o1 🛎️ accepted from herdr: ship it (your pick: yes)',
    GRADE,
    NUDGE_ONE,
  ]);
  expect(s.typed.at(-1)).toBe(
    `${ ANNOTATION }\n\nand also the second one\n\nnext`,
  );
});

test('exit 3: the turn after takes nothing again, and a failed turn hands its joins and ticks in once more, exactly once', async ($, on) => {
  const s = await session($, on);
  await fourQueued($, s);
  await endTurn($);
  await say($, 'next');
  await $.turn.complete({
    answer:     '',
    durationMs: 1,
    isAborted:  false,
    reason:     'error',
    turnId:     't',
  });
  await say($, 'again');
  await endTurn($);
  await say($, 'last');
  expect([
    doorEntries(s, -3).length,
    doorEntries(s, -2).length,
    doorEntries(s, -1),
    s.typed.slice(-2),
  ]).toEqual([ 3, 3, [], [ 'again', 'last' ]]);
});

// FRM-712 exit 5: a new channel is one row of the table, and a kind with no row fails loud
const STICKER_JOIN = `${ JSON.stringify({ id: 'r1', kind: 'sticker', text: '🌼 on reply 1a2b3c4d' }) }\n`;
const TICK_JOIN = `${ JSON.stringify({ id: 't1', kind: 'tick', text: 'yes' }) }\n`;
const NUMBER_JOIN = `${ JSON.stringify({ id: 'n1', kind: 7, text: 'x' }) }\n`;
test('exit 5: a new kind row added to the table joins from its row, with no other code change', () => {
  const kinds = [
    ...MESSAGE_KINDS,
    {
      does:    'his sticker on a reply',
      example: '🌼 on reply 1a2b3c4d',
      kind:    'sticker',
      label:   {
        many: '🌼 dima stuck {n} stickers:',
        one:  '🌼 dima stuck a sticker:',
      },
      lands: 'waits',
      nudge: 'name it in this reply.',
      reads: 'a join row of `kind: "sticker"`',
      who:   'dima',
    },
  ] as const;
  expect(slipstreamNotes({ kinds, rows: joinRows(STICKER_JOIN) })).toEqual([
    '🌼 dima stuck a sticker:\n«🌼 on reply 1a2b3c4d»',
    'name it in this reply.',
  ]);
});
test('exit 5: a join of a kind no row names joins as an unknown kind and logs an error, never as his typed words', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, STICKER_JOIN);
  await say($);
  expect([
    (s.contexts.at(-1) ?? []).filter((l) => /^(?:❓|🍕)/u.test(l)),
    s.logs.filter((l) => l.includes('error')),
  ]).toEqual([
    [
      '❓ unknown kind «sticker»: a row from herdr no row of the kinds table names, joined as herdr wrote it; say so in this reply:\n«🌼 on reply 1a2b3c4d»',
    ],
    [
      'x-mod-stash: error: a herdr join of kind «sticker» names no row of the kinds table; it joined as an unknown kind',
    ],
  ]);
});
test("exit 5: a join file row that names an orbit kind joins as an unknown kind, never under orbit's head", () => {
  expect(slipstreamNotes({ rows: joinRows(TICK_JOIN) })).toEqual([
    '❓ unknown kind «tick»: a row from herdr no row of the kinds table names, joined as herdr wrote it; say so in this reply:\n«yes»',
  ]);
});
test('exit 5: a join file row whose kind is no text joins as an unknown kind, never as his typed words', () => {
  expect(slipstreamNotes({ rows: joinRows(NUMBER_JOIN) })).toEqual([
    '❓ unknown kind «7»: a row from herdr no row of the kinds table names, joined as herdr wrote it; say so in this reply:\n«x»',
  ]);
});

// FRM-722: a grade's `level` rides its join row; a hot one is its own kind, which pushes, and herdr wakes the thread for it
test('a hot grade joins as its own kind that pushes; siesta, halt or none stays a grade that waits', () => {
  const row = (level?: string) =>
    `${ JSON.stringify({ id: `g-${ level }`, kind: 'grade', level, text: GRADE }) }\n`;
  const kinds = joinRows(
    [ 'hot', 'siesta', 'halt', undefined ].map(row).join(''),
  ).map((r) => r.kind);
  const lands = (kind: string) =>
    MESSAGE_KINDS.find((r) => r.kind === kind)?.lands;
  expect([ kinds, lands('grade-hot'), lands('grade') ]).toEqual([
    [ 'grade-hot', 'grade', 'grade', 'grade' ],
    'pushes',
    'waits',
  ]);
});

// the herdr sixth sense on FRM-722 exit 3: the push rides the row's `level`, never its words
test('a halt grade whose words say «hot» stays a grade that waits', () => {
  expect(
    joinRows(
      `${ JSON.stringify({ id: 'g1', kind: 'grade', level: 'halt', text: `${ GRADE } hot: it broke again` }) }\n`,
    ).map((r) => r.kind),
  ).toEqual([ 'grade' ]);
});

test('a hot grade read at the prompt and again at a tool step joins once', async ($, on) => {
  const s = await session($, on);
  const hot = `${ JSON.stringify({ id: 'g1', kind: 'grade', level: 'hot', text: GRADE }) }\n`;
  s.files.set(JOINS, hot);
  await say($);
  // herdr writes the file again mid-turn (a typed row after it): the hot row is read a second time
  s.files.set(JOINS, hot + row('t1', 'and this'));
  const later = await step($);
  expect([
    s.contexts.flat().filter((l) => l === GRADE).length,
    s.sends.texts,
    later.includes(GRADE),
  ]).toEqual([ 1, [ 'and this' ], false ]);
});

test('a hot grade joins its text whole, under the hot nudge', () => {
  holdStore();
  expect(
    slipstreamNotes({
      rows: joinRows(
        `${ JSON.stringify({ id: 'g1', kind: 'grade', level: 'hot', text: GRADE }) }\n`,
      ),
    }),
  ).toEqual([
    GRADE,
    expect.stringMatching(
      /^🔥 dima graded a reply hot: open this reply on its case/u,
    ),
  ]);
});

// FRM-696 slice A: x's watcher writes its events to the shelf; the main clio delivers them behind the `deliver` switch
const HANG_DIR = '/home/.claude/shelf/hang-heal';
const event = (id: number, to: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id,
    kind: 'dialog',
    name: '🦉 clio',
    text: 'stands on a permission dialog 3 min',
    to,
    ...extra,
  });

async function mainClio($: Engine, on: Parameters<typeof session>[ 1 ]) {
  const s = await session($, on);
  s.files.set(
    THREADS_FILE,
    threadsFile([{ role: 'coordinator', sessionId: A }]),
  );
  const watcher = (
    deliver: boolean,
    lines: string[],
    stamp = s.clock.now(),
    toldRules: string[] = [],
    rows: { sid: string; state: string }[] = [],
  ) => {
    s.files.set(
      `${ HANG_DIR }/status.json`,
      JSON.stringify({ deliver, rows, stamp, toldRules }),
    );
    s.files.set(`${ HANG_DIR }/events.jsonl`, lines.join('\n'));
  };
  // the open asks as the store keeps them for every board
  const asks = () =>
    (
      s.store.get(`asks:${ A }`) as {
        items?: { id: string; title?: string }[];
      }
    )?.items ?? [];

  return { ...s, asks, watcher };
}

test("a dialog alarm for dima stands on the main clio's orbit, no resolve clears it", async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, [ event(1, 'dima') ]);
  await s.clock.advance(4_000);
  s.watcher(true, [ event(1, 'dima'), event(2, 'dima') ]);
  await s.clock.advance(4_000);
  const [ alarm ] = s.asks();
  const resolved = await $.tool.call({
    ids:  [ alarm?.id ],
    op:   'resolve',
    tool: TOOL,
  } as never);
  expect([ alarm?.title, s.asks().length ]).toEqual([ '🩺 🦉 clio: dialog', 1 ]);
  expect(JSON.stringify(resolved)).toContain('only dima');
});

test("dima's alarm with orbit switched off wakes the main clio to say it", async ($, on) => {
  const s = await mainClio($, on);
  s.store.set('shown', { 'stash.orbit': false });
  s.watcher(true, []);
  await s.clock.advance(4_000);
  s.watcher(true, [ event(1, 'dima') ]);
  await s.clock.advance(4_000);
  await s.clock.advance(4_000);
  expect(s.sent.filter((t) => t.includes('orbit refused it'))).toHaveLength(1);
});

test('deliver off, then on again, tells nothing written while it was off', async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, []);
  await s.clock.advance(4_000);
  s.watcher(false, [ event(1, 'dima') ]);
  await s.clock.advance(4_000);
  s.watcher(true, [ event(1, 'dima') ]);
  await s.clock.advance(4_000);
  s.watcher(true, [ event(1, 'dima'), event(2, 'dima', { name: 'later' }) ]);
  await s.clock.advance(4_000);
  expect(s.asks().map((a) => a.title)).toEqual([ '🩺 later: dialog' ]);
});

test('with deliver off, nothing reaches the board', async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(false, [ event(1, 'dima') ]);
  await s.clock.advance(4_000);
  s.watcher(false, [ event(1, 'dima'), event(2, 'dima') ]);
  await s.clock.advance(4_000);
  expect(s.asks()).toEqual([]);
});

test("an event for the main clio and dima's hint reach its next prompt, once", async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, []);
  await s.clock.advance(4_000);
  s.watcher(true, [
    event(1, 'clio-main', { kind: 'crash', text: 'codie is gone' }),
    event(2, 'dima', {
      hint: true,
      kind: 'tool',
      text: 'one call open 30 min',
    }),
  ]);
  await s.clock.advance(4_000);
  await say($);
  await endTurn($);
  await say($);
  const told = (i: number) =>
    (s.contexts[ i ] ?? []).filter((l) => l.startsWith('🩺'));
  expect([ told(0), told(1) ]).toEqual([
    [ '🩺 hang-heal: codie is gone', '🩺 hang-heal hint: one call open 30 min' ],
    [],
  ]);
});

// the parked wake's turn leaves at the cutover: an idle clio is woken for what she acts on, never for a plain tell
for (const [ what, kind, hint, turns ] of [
  [ 'a resume-due', 'resume-due', false, 1 ],
  [ 'a parked lane', 'parked', false, 1 ],
  [ 'a silent member', 'quiet', false, 1 ],
  [ 'a hung member', 'hang', false, 1 ],
  [ 'a stuck ping', 'held-ping', false, 1 ],
  [ "dima's hint", 'tool', true, 0 ],
  [ 'a member on a dialog', 'dialog', false, 1 ],
] as const)
  test(`${ what } for an idle main clio: ${ turns } turn`, async ($, on) => {
    const s = await mainClio($, on);
    s.watcher(true, []);
    await s.clock.advance(4_000);
    s.watcher(
      true,
      [
        event(1, hint ? 'dima' : 'clio-main', {
          hint,
          kind,
          sid:  'dial0001',
          text: 'codie is gone',
        }),
      ],
      undefined,
      [],
      [{ sid: 'dial0001', state: kind }],
    );
    await s.clock.advance(4_000);
    await s.clock.advance(4_000);
    expect(s.sent.filter((t) => t.startsWith('🩺'))).toEqual(
      turns ? [ '🩺 hang-heal: codie is gone' ] : [],
    );
  });

// FRM-750: a pace park holds a parked or silent member's turn, and its end names only who never moved
const RUNG = `waker-rung:${ A }`;
// only a live clio's park counts
const seated = (s: { files: Map<string, string> }) =>
  s.files.set(
    '/home/.claude/sessions/100.json',
    JSON.stringify({ name: '🦉 clio', pid: 100, sessionId: A, status: 'idle' }),
  );
const PARKED = [
  { kind: 'parked', sid: 'idle0001', text: 'mods idle 10 min' },
  { kind: 'quiet', sid: 'mute0001', text: 'cli silent 30 min' },
];
// the watcher's own keys, each kept while its member still stands in what was told; a held ping's says nothing of a park
const standing = (moved: string[] = []) =>
  [ 'parked|idle0001', 'quiet|mute0001', 'held|idle0001|5' ].filter(
    (key) => key.startsWith('held') || !moved.some((sid) => key.endsWith(sid)),
  );

for (const [ what, moved, told ] of [
  [ 'both still', [], [ 'mods idle 10 min', 'cli silent 30 min' ]],
  [ 'one worked since, or was stopped', [ 'idle0001' ], [ 'cli silent 30 min' ]],
  [ 'the silent one writing again', [ 'mute0001' ], [ 'mods idle 10 min' ]],
  [ 'both moved', [ 'idle0001', 'mute0001' ], []],
] as const)
  for (const end of [ 'its window over', 'dima back' ])
    test(`a pace park holds the idle lines; ${ end }, ${ what }: ${ told.length } told in ${ told.length ? 'one' : 'no' } turn`, async ($, on) => {
      const s = await mainClio($, on);
      seated(s);
      const at = s.clock.now();
      const resetsAt = at + 10 * 60_000;
      s.store.set(RUNG, { resetsAt, rung: 'park-over' });
      s.watcher(true, []);
      await s.clock.advance(4_000);
      // a plain hint waiting beside them starts no turn of its own once both moved
      const hint = event(3, 'dima', {
        hint: true,
        kind: 'tool',
        text: 'a call',
      });
      const lines = [
        ...PARKED.map((p, i) => event(i + 1, 'clio-main', { at, ...p })),
        ...(told.length ? [] : [ hint ]),
      ];
      s.watcher(true, lines, undefined, standing());
      await s.clock.advance(4_000);
      await s.clock.advance(4_000);
      const inPark = s.sent.filter((t) => t.startsWith('🩺'));
      s.store.set(RUNG, {
        ...(end === 'dima back'
          ? { isMuted: true, resetsAt }
          : { resetsAt: at }),
        rung: 'park-over',
      });
      s.watcher(true, lines, undefined, standing([ ...moved ]));
      await s.clock.advance(4_000);
      await s.clock.advance(4_000);
      expect([ inPark, s.sent.filter((t) => t.startsWith('🩺')) ]).toEqual([
        [],
        told.length ? [ told.map((t) => `🩺 hang-heal: ${ t }`).join('\n') ] : [],
      ]);
    });

test('a stuck ping wakes the main clio inside a pace park, the idle line riding along', async ($, on) => {
  const s = await mainClio($, on);
  seated(s);
  s.store.set(RUNG, { resetsAt: s.clock.now() + 3_600_000, rung: 'park-over' });
  s.watcher(true, []);
  await s.clock.advance(4_000);
  const idle = event(1, 'clio-main', { ...PARKED[ 0 ], at: s.clock.now() });
  s.watcher(true, [ idle ]);
  await s.clock.advance(4_000);
  s.watcher(true, [
    idle,
    event(2, 'clio-main', { kind: 'held-ping', text: 'a ping stuck 12 min' }),
  ]);
  await s.clock.advance(4_000);
  await s.clock.advance(4_000);
  expect(s.sent.filter((t) => t.startsWith('🩺'))).toEqual([
    '🩺 hang-heal: mods idle 10 min\n🩺 hang-heal: a ping stuck 12 min',
  ]);
});

test('a spent window holds two dialogs; at its reset one turn names the one still open', async ($, on) => {
  const s = await mainClio($, on);
  const resetsAt = s.clock.now() + 60_000;
  s.files.set(
    '/home/.claude/shelf/cc-usage-window.json',
    JSON.stringify({
      rate_limits: {
        five_hour: { resets_at: resetsAt / 1000, used_percentage: 100 },
      },
      written_at: s.clock.now() / 1000,
    }),
  );
  const lines = [ 'open0001', 'shut0001' ].map((sid, i) =>
    event(i + 1, 'clio-main', { sid, text: `${ sid } on a dialog` }),
  );
  const rows = (shut: string) => [
    { sid: 'open0001', state: 'dialog' },
    { sid: 'shut0001', state: shut },
  ];
  s.watcher(true, []);
  await s.clock.advance(4_000);
  s.watcher(true, lines, undefined, [], rows('dialog'));
  await s.clock.advance(8_000);
  const inWindow = s.sent.filter((t) => t.startsWith('🩺'));
  s.watcher(true, lines, undefined, [], rows('working'));
  await s.clock.advance(60_000);
  expect([ inWindow, s.sent.filter((t) => t.startsWith('🩺')) ]).toEqual([
    [],
    [ '🩺 hang-heal: open0001 on a dialog' ],
  ]);
});

test('a watcher stopped 3 min wakes the main clio once', async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, [], s.clock.now() - 4 * 60_000);
  await s.clock.advance(4_000);
  await s.clock.advance(4_000);
  await endTurn($);
  await s.clock.advance(4_000);
  expect(s.sent.filter((t) => t.includes('watcher is down'))).toHaveLength(1);
});

// a poll between the new id and the kept orbit's restore wrote «no asks», and herdr let his steers go (FRM-768)
test('a poll in the middle of a /resume writes nothing over what the conversation kept', async ($, on) => {
  let midway: unknown;
  let poll = async () => {};
  on('command.run', async () => {
    await poll();

    return { text: '' };
  });
  const s = await session($, on);
  // an ask of the conversation he leaves, and a press the other one has not read
  await orbit($, {
    asks: [{ area: 'mods', pick: 'yes', text: 'old', why: 'a test ask' }],
    op:   'add',
  });
  s.files.set(
    `/home/.claude/shelf/orbit-ticks/${ B }.jsonl`,
    '{"at":5,"id":"o3","text":"ship it","pick":"yes","verdict":"tick"}\n',
  );
  s.store.set(`kept:${ B }`, {
    at:    s.clock.now(),
    orbit: {
      asks:  [{ id: 'o3', pick: 'yes', text: 'ship it' }],
      next:  4,
      turns: 1,
    },
  });
  poll = async () => {
    await $.session.end({ reason: 'resume', sessionId: A } as never);
    s.setSid(B);
    s.state.clear();
    await s.clock.advance(120_000);
    midway = [ s.read(B), s.store.has(`kept:${ B }`) ];
  };
  await $.command.run({ args: '', command: 'resume' } as never);
  expect([ midway, s.read(B)?.asks.map((a: { id: string }) => a.id) ]).toEqual([
    [ undefined, true ],
    [ 'o3' ],
  ]);
});
