// x's watcher in the main clio's session: which of its lines reach her, when they wake her, and what a park holds
import { A, endTurn, say, session, TOOL } from './herdr-world.ts';
import { type Engine, expect, test } from './shared-boot.ts';
import { THREADS_FILE, threadsFile } from './threads.ts';

// FRM-696 slice A: x's watcher writes its events to the shelf; the main clio delivers them behind the `deliver` switch
const HANG_DIR = '/home/.claude/shelf/logs/hang-heal';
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
    rests: { lane: string; since: number }[] = [],
  ) => {
    s.files.set(
      `${ HANG_DIR }/status.json`,
      JSON.stringify({ deliver, rests, rows, stamp, toldRules }),
    );
    s.files.set(`${ HANG_DIR }/events.jsonl`, lines.join('\n'));
  };
  // the open asks as the store keeps them for every deck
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

test('with deliver off, nothing reaches the deck', async ($, on) => {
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
  [ 'a lane nobody works on', 'lane-rests', false, 1 ],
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

test('a lane at rest outlives a pace park beside its member’s own line, one worked on since does not', async ($, on) => {
  const s = await mainClio($, on);
  seated(s);
  const at = s.clock.now();
  s.store.set(RUNG, { resetsAt: at + 10 * 60_000, rung: 'park-over' });
  s.watcher(true, []);
  await s.clock.advance(4_000);
  const lane = (id: number, name: string) =>
    event(id, 'clio-main', {
      at,
      kind: 'lane-rests',
      lane: name,
      sid:  'idle0001',
      text: `${ name } stands`,
    });
  const lines = [
    event(1, 'clio-main', { at, ...PARKED[ 0 ] }),
    lane(2, 'mods'),
    lane(3, 'cli'),
    lane(4, 'speak'),
  ];
  const now = (rests: { lane: string; since: number }[]) =>
    s.watcher(true, lines, undefined, standing(), [], rests);
  now([
    { lane: 'mods', since: at + 1 },
    { lane: 'cli', since: at + 1 },
    { lane: 'speak', since: at + 1 },
  ]);
  await s.clock.advance(4_000);
  await s.clock.advance(4_000);
  s.store.set(RUNG, { resetsAt: at, rung: 'park-over' });
  // the watcher keeps «cli» for the day after it told it waits on dima
  now([
    { lane: 'mods', since: at + 1 },
    { lane: 'cli', since: 0 },
  ]);
  await s.clock.advance(4_000);
  await s.clock.advance(4_000);
  expect(s.sent.filter((t) => t.startsWith('🩺'))).toEqual([
    '🩺 hang-heal: mods idle 10 min\n🩺 hang-heal: mods stands',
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
    '/home/.claude/shelf/fleet/cc-usage-window.json',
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

// the module's own variables gone, the store kept
async function restarted($: Engine, s: Awaited<ReturnType<typeof mainClio>>) {
  await $.session.end({ reason: 'other', sessionId: A } as never);
  s.state.clear();
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
}

test('a line for a busy main clio outlives her restart, said once', async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, []);
  await s.clock.advance(4_000);
  await say($);
  s.watcher(true, [
    event(1, 'clio-main', { kind: 'held-ping', text: 'a ping stuck 12 min' }),
  ]);
  await s.clock.advance(4_000);
  const inTurn = s.sent.filter((t) => t.startsWith('🩺'));
  await restarted($, s);
  await s.clock.advance(12_000);
  expect([ inTurn, s.sent.filter((t) => t.startsWith('🩺')) ]).toEqual([
    [],
    [ '🩺 hang-heal: a ping stuck 12 min' ],
  ]);
});

test('a dialog line waiting over a restart is not dropped while the status file does not read', async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, []);
  await s.clock.advance(4_000);
  await say($);
  s.watcher(
    true,
    [ event(1, 'clio-main', { sid: 'open0001', text: 'on a dialog' }) ],
    undefined,
    [],
    [{ sid: 'open0001', state: 'dialog' }],
  );
  await s.clock.advance(4_000);
  s.files.set(`${ HANG_DIR }/status.json`, '');
  await restarted($, s);
  await s.clock.advance(12_000);
  expect(s.sent.filter((t) => t.startsWith('🩺'))).toEqual([
    '🩺 hang-heal: on a dialog',
  ]);
});

test('a line whose turn did not start goes in at a later poll', async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, []);
  await s.clock.advance(4_000);
  s.dropped.add('🩺');
  s.watcher(true, [ event(1, 'clio-main', { kind: 'hang', text: 'hung' }) ]);
  await s.clock.advance(8_000);
  s.dropped.clear();
  await s.clock.advance(8_000);
  expect(s.sent.filter((t) => t.startsWith('🩺'))).toEqual([
    '🩺 hang-heal: hung',
  ]);
});

test('a status file that does not read for one poll loses no event written meanwhile', async ($, on) => {
  const s = await mainClio($, on);
  s.watcher(true, []);
  await s.clock.advance(4_000);
  s.files.set(`${ HANG_DIR }/status.json`, '');
  await s.clock.advance(4_000);
  s.watcher(true, [ event(1, 'clio-main', { kind: 'hang', text: 'hung' }) ]);
  await s.clock.advance(8_000);
  expect(s.sent.filter((t) => t.startsWith('🩺'))).toEqual([
    '🩺 hang-heal: hung',
  ]);
});

for (const isReloaded of [ false, true ])
  test(`a status file that never reads again tells the main clio once${ isReloaded ? ', a reload between' : '' }`, async ($, on) => {
    const s = await mainClio($, on);
    s.watcher(true, []);
    await s.clock.advance(4_000);
    s.files.set(`${ HANG_DIR }/status.json`, '');
    if (isReloaded) await restarted($, s);
    await s.clock.advance(5 * 60_000);
    await endTurn($);
    await s.clock.advance(4_000);
    expect(s.sent.filter((t) => t.includes('watcher is down'))).toHaveLength(1);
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
