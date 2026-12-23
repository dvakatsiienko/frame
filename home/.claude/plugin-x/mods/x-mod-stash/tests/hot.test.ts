import type { On } from 'claude-code';

import { fileRow, hostStore, processAnswer } from './fake-host.ts';
import { heldReader } from './held-reader.ts';
import { type Engine, expect, mock, test } from './shared-boot.ts';
import { THREADS_FILE, threadsFile } from './threads.ts';

const props = {
  bodyColumns: 100,
  hasSurvey:   false,
  isCollapsed: false,
  isWorking:   false,
  maxRows:     12,
  scroll:      { bodyRows: 40, offset: 0 },
  view:        {},
};
const MIN = 60 * 1000;
const NOW = 1_000_000;
const SID = 'h0t0h0t0-aaaa';

async function hotSession($: Engine, on: On) {
  const clock = mock.clock(on);
  mock.store(on);
  // the turn end reads the home dir before it stamps the end the ping counts from
  on('env.get', () => ({ value: '/home' }));
  const pings: string[] = [];
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('turn.complete', () => ({ text: '' }));
  on('prompt.submit', (_$, e) => {
    if (e.origin?.kind === 'plugin') pings.push(e.text);

    return { text: e.text };
  });
  const ui = await $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props,
    surface:   'desktop',
  });
  await ui.press({ key: 'hot' });

  return { clock, pings };
}

function endTurn($: Engine) {
  return $.turn.complete({
    answer:     '',
    durationMs: 1,
    isAborted:  false,
    reason:     'answer',
    turnId:     't',
  });
}

test('a hot session is pinged 50 minutes after its last turn ended', async ($, on) => {
  const s = await hotSession($, on);
  await endTurn($);
  await s.clock.advance(49 * MIN);
  const before = s.pings.length;
  await s.clock.advance(MIN);
  expect([ before, s.pings ]).toEqual([
    0,
    [ expect.stringContaining('keep-hot ping') ],
  ]);
});

test(
  '🔥 switched on while idle counts its 50 minutes from the last turn end',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await endTurn($);
    await s.clock.advance(17 * MIN);
    await s.ui.press({ key: 'hot' });
    await s.clock.advance(32 * MIN);
    const before = s.pings.length;
    await s.clock.advance(MIN);
    expect([ before, s.pings ]).toEqual([
      0,
      [ expect.stringContaining('keep-hot ping') ],
    ]);
  },
);

test('a busy session is never pinged', async ($, on) => {
  const s = await hotSession($, on);
  await endTurn($);
  await s.clock.advance(30 * MIN);
  await $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'a long turn',
    wait:   false,
  });
  await s.clock.advance(40 * MIN);
  expect(s.pings).toEqual([]);
});

// a ping keeps its own timer, so a row crosses 10 ticks of a 50 min wait and none is what it reads
const POLL = 5 * MIN;
// a row over hours of pings crosses as many polls at this one as a 50 min row does at the other
const HOURS_POLL = 25 * MIN;

// mock.store copies its entries; this one is the record itself, so a test writes a key as another process would
function liveStore(on: On, entries: Record<string, unknown>) {
  hostStore(on, entries);
}

const HANDOFF = `handoff:${ SID }`;
const isAsk = (ping: string) => ping.includes('write your handoff');
// a session whose stash store, and `$.state` when given, already hold what a reload or a respawn finds
async function started(
  $: Engine,
  on: On,
  store: Record<string, unknown> = {},
  state?: Record<string, unknown>,
  poll = POLL,
) {
  const clock = mock.clock(on, { now: NOW });
  // every session starts with 🔥 on (FRM-729:W11): a row about one he switched off says so in its key
  if (!(`hot:${ SID }` in store) && !freshStart.has(store))
    store[ `hot:${ SID }` ] = { off: true };
  // it has talked: only an emptied conversation has no last reply
  store[ `reply:${ SID }` ] ??= { at: NOW };
  liveStore(on, store);
  if (state)
    on('state.get', (_$, e) => ({
      value: { value: state[ e.key ], version: e.key in state ? 1 : 0 },
    }));
  const pings: string[] = [];
  // how many of the next pings the engine answers as dropped
  const drops = { n: 0 };
  // a thread asked for its handoff leaves one, unless a row says it fails
  const handoffs = { isFailing: false, isTaken: false };
  on('fs.exists', (_$, e, next) =>
    e.path.startsWith('/home/.claude/shelf/handoffs/')
      ? { value: !handoffs.isTaken }
      : next(e),
  );
  on('session.id', () => ({ value: SID }));
  on('env.get', (_$, e) => ({
    value: e.name === 'X_STASH_POLL_MS' ? String(poll) : '/home',
  }));
  on('ui.log', () => ({ value: undefined }));
  on('session.repo', () => ({
    value: { internal: false, name: null, remote: null, root: '/tmp' },
  }));
  on('session.measure', (_$, e) => ({ changed: e.changed }));
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('turn.complete', () => ({ text: '' }));
  on('prompt.submit', (_$, e) => {
    if (e.origin?.kind !== 'plugin') return { text: e.text };
    pings.push(e.text);
    if (drops.n <= 0) {
      if (isAsk(e.text) && !handoffs.isFailing)
        store[ HANDOFF ] = {
          ...(store[ HANDOFF ] as object),
          file: 'it.md',
        };

      return { text: e.text };
    }
    drops.n -= 1;

    return { drop: 'a Stop stands' };
  });
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'desktop',
  });
  const ui = await $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props,
    surface:   'desktop',
  });
  const button = async () =>
    (await ui.findAll({ type: 'Button' })).find((n) => n.key === 'hot');

  return { button, clock, drops, handoffs, pings, ui };
}

function measure($: Engine, percentUsed: number, resetsInMs: number) {
  return $.session.measure({
    changed:    [ 'rateLimits' ],
    context:    { window: 200_000 },
    rateLimits: [
      {
        kind:     'five_hour',
        percentUsed,
        resetsAt: new Date(NOW + resetsInMs).toISOString(),
      },
    ],
  });
}

test(
  '🔥 stays ticked after two pings',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    await s.clock.advance(50 * MIN);
    await endTurn($);
    await s.clock.advance(50 * MIN);
    expect([ s.pings.length, (await s.button())?.props.variant ]).toEqual([
      2,
      'secondary',
    ]);
  },
);

// W9's clock (FRM-729, spec § slice G exit 2): the ping counts from the last real turn's end, whoever started it
const pingsAt = async (
  s: { clock: { advance: (ms: number) => Promise<void> }; pings: string[] },
  ms: number,
) => {
  await s.clock.advance(ms - 1000);
  const before = s.pings.length;
  await s.clock.advance(1000);

  return [ before, s.pings.length ];
};

test(
  '🔥 switched on 40 minutes into an idle stretch pings 10 minutes later',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await endTurn($);
    await s.clock.advance(40 * MIN);
    await s.ui.press({ key: 'hot' });
    expect(await pingsAt(s, 10 * MIN)).toEqual([ 0, 1 ]);
  },
);

test(
  '🔥 switched on 55 minutes into an idle stretch pings at once',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await endTurn($);
    await s.clock.advance(55 * MIN);
    await s.ui.press({ key: 'hot' });
    await s.clock.advance(1000);
    expect(s.pings.length).toBe(1);
  },
);

test(
  "his prompt 20 minutes after 🔥 goes on counts the next ping from that turn's end",
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    await s.clock.advance(20 * MIN);
    await $.prompt.submit({
      origin: { kind: 'composer' },
      text:   'go',
      wait:   false,
    });
    await s.clock.advance(5 * MIN);
    await endTurn($);
    expect(await pingsAt(s, 50 * MIN)).toEqual([ 0, 1 ]);
  },
);

test(
  "a member's turn at minute 30 moves the next ping to minute 80",
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    await s.clock.advance(30 * MIN);
    await $.prompt.submit({
      origin: { kind: 'peer-send-message' } as never,
      text:   '[done] step 3',
      wait:   false,
    });
    await endTurn($);
    expect(await pingsAt(s, 50 * MIN)).toEqual([ 0, 1 ]);
  },
);

const say = ($: Engine) =>
  $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'back',
    wait:   false,
  });

test(
  'a cache already past its hour gets no ping until a real turn ends',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await endTurn($);
    await s.clock.advance(180 * MIN);
    await s.ui.press({ key: 'hot' });
    await s.clock.advance(60 * MIN);
    const cold = s.pings.length;
    await say($);
    await endTurn($);
    expect([ cold, ...(await pingsAt(s, 50 * MIN)) ]).toEqual([ 0, 0, 1 ]);
  },
);

// FRM-729 slice H: a thread cools after hours in which every turn was a keep-hot ping, never after a count of pings
async function pingOnly(
  s: { clock: { advance: (ms: number) => Promise<void> }; pings: string[] },
  $: Engine,
  everyMs: number,
  forMs: number,
) {
  for (let at = everyMs; at <= forMs; at += everyMs) {
    await s.clock.advance(everyMs);
    await endTurn($);
  }

  return s.pings.length;
}

test(
  'a thread with no own value still pings at 4 h 59 of pings only, never past 5 h, and a real turn warms it again',
  { timeoutMs: 30_000 },
  async ($, on) => {
    const s = await started(
      $,
      on,
      { 'hot-minutes': 13 },
      undefined,
      HOURS_POLL,
    );
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    // 13 min × 23 = 4 h 59, the 24th due at 5 h 12
    const cooled = await pingOnly(s, $, 13 * MIN, 26 * 13 * MIN);
    await say($);
    await endTurn($);
    await s.clock.advance(13 * MIN);
    expect([ cooled, s.pings.length ]).toEqual([ 23, 24 ]);
  },
);

// FRM-784:W8: the last ping asks for a handoff where none stands. `hours` since the last real turn, an hour of cache left
for (const [ what, role, hours, handoff, asks ] of [
  [
    'with none asks for one at 5 h, then no ping follows',
    undefined,
    4.5,
    undefined,
    [ true ],
  ],
  [ 'with one asks for none', undefined, 4.5, { file: 'it.md' }, [ false ]],
  [
    'long before its limit is only pinged',
    undefined,
    1,
    undefined,
    [ false, false ],
  ],
  [ 'in the main seat asks at 24 h', 'coordinator', 23.5, undefined, [ true ]],
  [
    'in the main seat is only pinged at 5 h',
    'coordinator',
    4.5,
    undefined,
    [ false, false ],
  ],
] as const)
  test(`the ping of a thread ${ what }`, { timeoutMs: 20_000 }, async ($, on) => {
    seatOf(on, role);
    const s = await started(
      $,
      on,
      {
        [ `hot:${ SID }` ]: { since: NOW },
        ...(handoff ? { [ HANDOFF ]: handoff } : {}),
      },
      { ended: NOW - 10 * MIN, hotRealEnd: NOW - hours * 60 * MIN },
      HOURS_POLL,
    );
    await s.clock.advance(40 * MIN);
    await endTurn($);
    await s.clock.advance(50 * MIN);
    expect(s.pings.map(isAsk)).toEqual([ ...asks ]);
  });

test(
  'a handoff that fails is asked once more 5 minutes on, never a third time, and anew after real work',
  { timeoutMs: 30_000 },
  async ($, on) => {
    const s = await started($, on, { 'hot-hours': 1 }, undefined, HOURS_POLL);
    await s.ui.press({ key: 'hot' });
    s.handoffs.isFailing = true;
    await endTurn($);
    // the engine drops the first ask: it never went in, so it counts for none
    s.drops.n = 1;
    await s.clock.advance(50 * MIN);
    const asked = async (ms: number) => {
      const before = s.pings.length;
      await s.clock.advance(ms);
      if (s.pings.length > before) await endTurn($);

      return s.pings.slice(before).map(isAsk);
    };
    const tries = [
      await asked(5 * MIN),
      await asked(5 * MIN),
      await asked(5 * MIN),
      await asked(180 * MIN),
    ];
    await say($);
    await endTurn($);
    expect([ ...tries, await asked(50 * MIN) ]).toEqual([
      [ true ],
      [ true ],
      [],
      [],
      [ true ],
    ]);
  },
);

test(
  'a handoff somebody took over is asked for no more',
  { timeoutMs: 20_000 },
  async ($, on) => {
    const s = await started($, on, { 'hot-hours': 1 }, undefined, HOURS_POLL);
    s.handoffs.isTaken = true;
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    expect(await pingOnly(s, $, 50 * MIN, 150 * MIN)).toBe(1);
  },
);

test(
  'his longer limit after an ask that failed goes back to a ping every 50 minutes',
  { timeoutMs: 20_000 },
  async ($, on) => {
    const store: Record<string, unknown> = { 'hot-hours': 1 };
    const s = await started($, on, store, undefined, HOURS_POLL);
    await s.ui.press({ key: 'hot' });
    s.handoffs.isFailing = true;
    await endTurn($);
    await s.clock.advance(50 * MIN);
    store[ 'hot-hours' ] = 24;
    await endTurn($);
    await s.clock.advance(49 * MIN);
    expect(s.pings.map(isAsk)).toEqual([ true ]);
  },
);

test(
  'a thread emptied by /clear is asked for no handoff',
  { timeoutMs: 20_000 },
  async ($, on) => {
    const id = { now: SID };
    on('session.id', () => ({ value: id.now }));
    on('command.run', () => ({ text: '' }));
    const store = { 'hot-hours': 1, [ `hot:${ SID }` ]: { since: NOW } };
    const s = await started($, on, store, undefined, HOURS_POLL);
    await endTurn($);
    id.now = 'c1ea0000-bbbb';
    await run($, 'clear');
    await s.clock.advance(55 * MIN);
    expect(s.pings.map(isAsk)).toEqual([ false ]);
  },
);

test('a handoff from before a quit is old once a turn ended after the resume', async ($, on) => {
  const store: Record<string, unknown> = { [ HANDOFF ]: { file: 'it.md' } };
  await started($, on, store);
  await say($);
  await endTurn($);
  expect(store[ HANDOFF ]).toBeUndefined();
});

test(
  'a last ping that writes its handoff starts no second wind he asked for',
  { timeoutMs: 20_000 },
  async ($, on) => {
    on('tool.call', () => ({ result: {}, text: '' }) as never);
    const store: Record<string, unknown> = { 'hot-hours': 1 };
    const s = await started($, on, store, undefined, HOURS_POLL);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    const asked = { at: NOW, state: 'asked' };
    store[ `wind:${ SID }` ] = asked;
    await s.clock.advance(50 * MIN);
    const r = await $.tool.call({ command: 'x handoff write', tool: 'Bash' });
    expect([ s.pings.map(isAsk), r.context ?? [], store[ `wind:${ SID }` ] ]).toEqual(
      [[ true ], [], asked ],
    );
  },
);

for (const [ what, asks, sent ] of [
  [ 'asks for the handoff a cooling thread owes', undefined, [ true ]],
  [ 'never follows the one that asked for it', { asks: 1, file: 'it.md' }, []],
] as const)
  test(`the last ping before a 5h reset ${ what }`, async ($, on) => {
    usageResetsIn(on, 55 * MIN);
    const s = await started(
      $,
      on,
      {
        [ `hot:${ SID }` ]: { since: NOW },
        ...(asks ? { [ HANDOFF ]: asks } : {}),
      },
      { ended: NOW - 10 * MIN, hotRealEnd: NOW - 4.4 * 60 * MIN },
    );
    await s.clock.advance(30 * MIN);
    expect(s.pings.map(isAsk)).toEqual([ ...sent ]);
  });

// the seat a thread holds, as x writes it in threads.json
function seatOf(on: On, role: string | undefined) {
  on('fs.read', (_$, e) =>
    e.path === THREADS_FILE && role
      ? { value: threadsFile([{ role, sessionId: SID, wing: 1 }]) }
      : { deny: 'no such file' },
  );
}

for (const [ role, pings ] of [
  [ 'coordinator', 9 ],
  [ 'wing', 9 ],
  [ 'adviser', 5 ],
  [ undefined, 5 ],
] as const)
  test(
    `a ${ role ?? 'role-less' } seat with no own value pings ${ pings } times in 8 h of pings only`,
    { timeoutMs: 30_000 },
    async ($, on) => {
      seatOf(on, role);
      const s = await started($, on, {}, undefined, HOURS_POLL);
      await s.ui.press({ key: 'hot' });
      await endTurn($);
      expect(await pingOnly(s, $, 50 * MIN, 8 * 60 * MIN)).toBe(pings);
    },
  );

// slice H round 1: a threads.json read that fails mid-run keeps the role last read
test(
  'a coordinator seat keeps its 24 h when threads.json stops reading',
  { timeoutMs: 30_000 },
  async ($, on) => {
    const reads = { isOk: true };
    on('fs.read', (_$, e) =>
      e.path === THREADS_FILE && reads.isOk
        ? {
            value: threadsFile([{ role: 'coordinator', sessionId: SID }]),
          }
        : { deny: 'no such file' },
    );
    const s = await started($, on, {}, undefined, HOURS_POLL);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    await s.clock.advance(50 * MIN);
    await endTurn($);
    reads.isOk = false;
    expect(await pingOnly(s, $, 50 * MIN, 7 * 60 * MIN)).toBe(9);
  },
);

// slice H round 1: the last ping before a 5h reset obeys the cool-off too
test(
  'a cooled thread gets no last ping before the reset',
  { timeoutMs: 10_000 },
  async ($, on) => {
    usageResetsIn(on, 55 * MIN);
    const s = await started(
      $,
      on,
      { [ `hot:${ SID }` ]: { since: NOW } },
      { ended: NOW - 10 * MIN, hotRealEnd: NOW - 6 * 60 * MIN },
    );
    await s.clock.advance(30 * MIN);
    expect(s.pings).toEqual([]);
  },
);

test(
  "a thread's own 2 h cools it after 2 h of pings, over the default",
  { timeoutMs: 20_000 },
  async ($, on) => {
    const s = await started(
      $,
      on,
      { [ `hot:${ SID }` ]: { hours: 2, since: NOW } },
      undefined,
      HOURS_POLL,
    );
    await endTurn($);
    expect(await pingOnly(s, $, 50 * MIN, 5 * 60 * MIN)).toBe(2);
  },
);

test(
  "the 🎛️ default's new value reaches the next ping",
  { timeoutMs: 20_000 },
  async ($, on) => {
    const store: Record<string, unknown> = {};
    const s = await started($, on, store, undefined, HOURS_POLL);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    store[ 'hot-hours' ] = 2;
    expect(await pingOnly(s, $, 50 * MIN, 5 * 60 * MIN)).toBe(2);
  },
);

test(
  'a ping due in a spent 5h window goes just past its reset, while the cache lives',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const usage = {
      rate_limits: {
        five_hour: {
          resets_at:       Math.round((NOW + 55 * MIN) / 1000),
          used_percentage: 100,
        },
      },
      written_at: Math.round(NOW / 1000),
    };
    on('fs.read', (_$, e) =>
      e.path.endsWith('/cc-usage-window.json')
        ? { value: JSON.stringify(usage) }
        : { deny: 'no such file' },
    );
    const s = await started($, on);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    const atDue = await pingsAt(s, 50 * MIN);
    await s.clock.advance(5 * MIN + 5000);
    expect([ ...atDue, s.pings.length ]).toEqual([ 0, 0, 1 ]);
  },
);

const run = ($: Engine, command: 'clear' | 'resume') =>
  $.command.run({
    args:         '',
    command,
    origin:       { kind: 'composer' },
    presentation: { columns: 80, isFullscreen: false },
  });

test(
  "a ping the engine drops tries again 5 minutes on, never past the cache's hour",
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    s.drops.n = 10;
    await s.clock.advance(56 * MIN);
    const retried = s.pings.length;
    await s.clock.advance(124 * MIN);
    expect([ retried, s.pings.length ]).toEqual([ 2, 2 ]);
  },
);

// FRM-729 slice H review: a thread's own cool-off goes with it into the conversation /clear opens
test(
  "/clear carries the thread's own cool-off to its new id",
  { timeoutMs: 10_000 },
  async ($, on) => {
    const id = { now: SID };
    on('session.id', () => ({ value: id.now }));
    on('command.run', () => ({ text: '' }));
    const store: Record<string, unknown> = {
      [ `hot:${ SID }` ]: { hours: 2, since: NOW },
    };
    await started($, on, store);
    await endTurn($);
    id.now = 'c1ea0000-bbbb';
    await run($, 'clear');
    expect(store[ 'hot:c1ea0000-bbbb' ]).toMatchObject({ hours: 2 });
  },
);

// FRM-729:W13: idle counts from the thread's last turn end, whatever happened since
for (const command of [ 'clear', 'resume' ] as const)
  test(
    `/${ command } at minute 30 keeps the ping at 50, counted from the thread's last turn end`,
    { timeoutMs: 10_000 },
    async ($, on) => {
      on('command.run', () => ({ text: '' }));
      const s = await started($, on);
      await s.ui.press({ key: 'hot' });
      await endTurn($);
      await s.clock.advance(30 * MIN);
      await run($, command);
      expect(await pingsAt(s, 20 * MIN)).toEqual([ 0, 1 ]);
    },
  );

test(
  "a reload 30 minutes after the last turn's end pings 20 minutes on",
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started(
      $,
      on,
      { [ `hot:${ SID }` ]: { since: NOW } },
      { ended: NOW - 30 * MIN },
    );
    expect(await pingsAt(s, 20 * MIN)).toEqual([ 0, 1 ]);
  },
);

test(
  'a start that cannot read the last turn end reads the cache as dead: no ping until a real turn',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started($, on, { [ `hot:${ SID }` ]: { since: NOW } });
    await s.clock.advance(120 * MIN);
    const cold = s.pings.length;
    await say($);
    await endTurn($);
    expect([ cold, ...(await pingsAt(s, 50 * MIN)) ]).toEqual([ 0, 0, 1 ]);
  },
);

test(
  '/clear warms a thread that had cooled after 5 h of pings',
  { timeoutMs: 20_000 },
  async ($, on) => {
    on('command.run', () => ({ text: '' }));
    const s = await started($, on, {}, undefined, HOURS_POLL);
    await s.ui.press({ key: 'hot' });
    await endTurn($);
    await pingOnly(s, $, 50 * MIN, 6 * 50 * MIN);
    await run($, 'clear');
    expect(await pingsAt(s, 50 * MIN)).toEqual([ 5, 6 ]);
  },
);

// the last ping before a 5h reset keeps the same two rests as the 50-min ping
function usageResetsIn(on: On, ms: number) {
  const usage = {
    rate_limits: {
      five_hour: {
        resets_at:       Math.round((NOW + ms) / 1000),
        used_percentage: 50,
      },
    },
    written_at: Math.round(NOW / 1000),
  };
  on('fs.read', (_$, e) =>
    e.path.endsWith('/cc-usage-window.json')
      ? { value: JSON.stringify(usage) }
      : { deny: 'no such file' },
  );
}

test(
  'the last ping before a reset never goes to a cache already past its hour',
  { timeoutMs: 10_000 },
  async ($, on) => {
    usageResetsIn(on, 200 * MIN);
    const s = await started($, on);
    await endTurn($);
    await s.clock.advance(180 * MIN);
    await s.ui.press({ key: 'hot' });
    await s.clock.advance(19 * MIN);
    expect(s.pings).toEqual([]);
  },
);

test(
  'a cooled thread stays cooled through a mod reload',
  { timeoutMs: 10_000 },
  async ($, on) => {
    const s = await started(
      $,
      on,
      { [ HANDOFF ]: { file: 'it.md' }, [ `hot:${ SID }` ]: { since: NOW } },
      { ended: NOW - 10 * MIN, hotRealEnd: NOW - 5 * 60 * MIN },
    );
    await s.clock.advance(60 * MIN);
    expect(s.pings).toEqual([]);
  },
);

// a store the start finds empty, as a new session's is
const freshStart = new WeakSet<Record<string, unknown>>();

test('a session with no role starts with 🔥 on and pings 50 minutes after its turn', async ($, on) => {
  const store: Record<string, unknown> = {};
  freshStart.add(store);
  const s = await started($, on, store);
  await endTurn($);
  await s.clock.advance(50 * MIN);
  expect([ Boolean(store[ `hot:${ SID }` ]), s.pings.length ]).toEqual([ true, 1 ]);
});

test('a later turn end takes the ping over: the one armed before it never fires', async ($, on) => {
  const s = await started($, on, { [ `hot:${ SID }` ]: { since: NOW } });
  await endTurn($);
  await s.clock.advance(20 * MIN);
  await endTurn($);
  await s.clock.advance(30 * MIN);
  expect(s.pings).toEqual([]);
});

test('🔥 survives a reload', async ($, on) => {
  const s = await started(
    $,
    on,
    { [ `hot:${ SID }` ]: { since: NOW } },
    { ended: NOW },
  );
  await s.clock.advance(50 * MIN);
  expect([ (await s.button())?.props.variant, s.pings.length ]).toEqual([
    'secondary',
    1,
  ]);
});

test('a 🔥 key written after the session started arms the ping when its turn ends', async ($, on) => {
  const store: Record<string, unknown> = {};
  const s = await started($, on, store);
  store[ `hot:${ SID }` ] = { since: NOW };
  await endTurn($);
  await s.clock.advance(50 * MIN);
  expect([ (await s.button())?.props.variant, s.pings ]).toEqual([
    'secondary',
    [ expect.stringContaining('keep-hot ping') ],
  ]);
});

test('a 🔥 key deleted while the session idles arms no ping when the next turn ends', async ($, on) => {
  const store: Record<string, unknown> = { [ `hot:${ SID }` ]: { since: NOW } };
  const s = await started($, on, store);
  delete store[ `hot:${ SID }` ];
  await endTurn($);
  await s.clock.advance(50 * MIN);
  expect(s.pings).toEqual([]);
});

test('🔥 switched off on the band stays off when the next turn ends', async ($, on) => {
  const s = await started($, on, { [ `hot:${ SID }` ]: { since: NOW } });
  await s.ui.press({ key: 'hot' });
  await endTurn($);
  await s.clock.advance(50 * MIN);
  expect([ (await s.button())?.props.variant, s.pings ]).toEqual([ undefined, []]);
});

// FRM-499: a 🌌 sessions row's 🔥 chip writes the key from another session; an idle member takes no turn to see it
test('a 🔥 key another session writes while this one idles arms the ping within a minute, no turn taken', async ($, on) => {
  const store: Record<string, unknown> = {};
  const s = await started($, on, store, undefined, MIN);
  await endTurn($);
  await s.clock.advance(10 * MIN);
  store[ `hot:${ SID }` ] = { since: NOW + 10 * MIN };
  await s.clock.advance(MIN);
  const lit = (await s.button())?.props.variant;
  await s.clock.advance(40 * MIN);
  expect([ lit, s.pings ]).toEqual([
    'secondary',
    [ expect.stringContaining('keep-hot ping') ],
  ]);
});

test('a 🔥 key another session deletes while this one idles cancels the armed ping', async ($, on) => {
  const store: Record<string, unknown> = { [ `hot:${ SID }` ]: { since: NOW } };
  const s = await started($, on, store);
  await endTurn($);
  await s.clock.advance(10 * MIN);
  delete store[ `hot:${ SID }` ];
  await s.clock.advance(50 * MIN);
  expect([ (await s.button())?.props.variant, s.pings ]).toEqual([ undefined, []]);
});

// the poll runs every 4 s: a delete just before the ping is due lands between two ticks
test('a 🔥 key another session deletes a second before the ping is due cancels it', async ($, on) => {
  const store: Record<string, unknown> = { [ `hot:${ SID }` ]: { since: NOW } };
  const s = await started($, on, store);
  await endTurn($);
  await s.clock.advance(50 * MIN - 1_000);
  delete store[ `hot:${ SID }` ];
  await s.clock.advance(MIN);
  expect(s.pings).toEqual([]);
});

// sixth sense's round-1 break (SS-W1): the turn end read the key, then wrote it back over a chip's delete
test('a 🔥 key another session deletes right after the turn end reads it is never written back', async ($, on) => {
  const raw: Record<string, unknown> = {};
  let isArmed = false;
  const store = new Proxy(raw, {
    get(t, k) {
      const v = Reflect.get(t, k);
      if (isArmed && k === `hot:${ SID }` && v) {
        isArmed = false;
        void Promise.resolve().then(() => delete raw[ `hot:${ SID }` ]);
      }

      return v;
    },
  });
  const s = await started($, on, store);
  await endTurn($);
  raw[ `hot:${ SID }` ] = { since: NOW };
  await s.clock.advance(MIN);
  await $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'a turn',
    wait:   false,
  });
  await s.clock.advance(MIN);
  isArmed = true;
  await endTurn($);
  const isKept = `hot:${ SID }` in raw;
  await s.clock.advance(60 * MIN);
  expect([ isKept, s.pings ]).toEqual([ false, []]);
});

test('🔥 stays on through a 5h window reset', async ($, on) => {
  const s = await started($, on);
  await measure($, 50, 30 * MIN);
  await s.ui.press({ key: 'hot' });
  await endTurn($);
  await s.clock.advance(50 * MIN);
  expect([ (await s.button())?.props.variant, s.pings ]).toEqual([
    'secondary',
    [ expect.stringContaining('keep-hot ping') ],
  ]);
});

test('🔥 switched off on the band writes off', async ($, on) => {
  const store: Record<string, unknown> = { [ `hot:${ SID }` ]: { since: NOW } };
  const s = await started($, on, store);
  await s.ui.press({ key: 'hot' });
  expect(store[ `hot:${ SID }` ]).toEqual({ off: true });
});

// the mod's own ping skips the mod's own prompt.submit hook (mods AGENTS, probe (d)), so the ping turn is known only
// where the mod submits it
test("a keep-hot ping's one-character reply keeps the 🔭 wait the last real reply set", async ($, on) => {
  const clock = mock.clock(on, { now: NOW });
  const store = new Map<string, unknown>();
  hostStore(on, store);
  on('session.id', () => ({ value: SID }));
  on('env.get', (_$, e) => ({
    value: e.name === 'X_STASH_POLL_MS' ? String(POLL) : '/home',
  }));
  on('ui.log', () => ({ value: undefined }));
  on('classic.Stop', () => ({}));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('turn.complete', () => ({ text: '' }));
  let pings = 0;
  on('prompt.submit', (_$, e) => {
    if (e.origin?.kind === 'plugin') pings++;

    return { text: e.text };
  });
  const ui = await $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props,
    surface:   'desktop',
  });
  await ui.press({ key: 'hot' });
  const stop = (text: string) =>
    $.classic.Stop({
      last_assistant_message: text,
      session_id:             SID,
      stop_hook_active:       false,
    });
  const wait = () => (store.get(`reply:${ SID }`) as { wait?: string }).wait;
  await stop('done.\n\n🔭 waiting on ci');
  await endTurn($);
  const before = wait();
  await clock.advance(50 * MIN);
  await stop('.');
  await endTurn($);
  const { at, turnAt } = store.get(`reply:${ SID }`) as {
    at:     number;
    turnAt: number;
  };
  expect(turnAt).toBe(at);
  expect([ before, pings, wait() ]).toEqual([
    'waiting on ci',
    1,
    'waiting on ci',
  ]);
});

/* 💨 afk warms every remote-controlled session (o161): its own stash pings it, no new button */

const PID = 5151;

// this session in the registry, remote-controlled when `isBridged`, its stash store holding `store`
async function rcSession(
  $: Engine,
  on: On,
  { isBridged = true, store = {} as Record<string, unknown> } = {},
) {
  on('fs.list', (_$, e) => ({
    value: e.path === '/home/.claude/sessions' ? [ fileRow(`${ PID }.json`) ] : [],
  }));
  on('fs.read', (_$, e) =>
    e.path === `/home/.claude/sessions/${ PID }.json`
      ? {
          value: JSON.stringify({
            pid:       PID,
            sessionId: SID,
            ...(isBridged ? { bridgeSessionId: 'session_01rc' } : {}),
          }),
        }
      : { deny: 'no such file' },
  );
  heldReader(on, () => `${ PID }\n`);
  on('process.run', () => processAnswer(`${ PID }\n`));
  const s = await started($, on, store);
  await endTurn($);

  return { ...s, store };
}

const afkOn = { afk: { at: NOW, by: 'hand', on: true } };

test('with 💨 afk on, a remote-controlled session with 🔥 off gets its keep-hot ping', async ($, on) => {
  const s = await rcSession($, on, { store: { ...afkOn } });
  await s.clock.advance(50 * MIN);
  expect(s.pings).toEqual([ expect.stringContaining('keep-hot ping') ]);
});

test('a last ping the engine drops on a thread 💨 alone keeps warm asks again 5 minutes on', async ($, on) => {
  const store = { ...afkOn, 'hot-hours': 1 };
  const s = await rcSession($, on, { store });
  s.drops.n = 1;
  await s.clock.advance(56 * MIN);
  expect(s.pings.map(isAsk)).toEqual([ true, true ]);
});

test('💨 afk switched on while idle warms a remote-controlled session at its next poll', async ($, on) => {
  const s = await rcSession($, on);
  s.store.afk = { ...afkOn.afk };
  await s.clock.advance(50 * MIN + 5_000);
  expect(s.pings).toEqual([ expect.stringContaining('keep-hot ping') ]);
});

test('a 💨 the clock turned on warms no remote-controlled session', async ($, on) => {
  const s = await rcSession($, on, {
    store: { afk: { at: NOW, by: 'clock', on: true } },
  });
  await s.clock.advance(51 * MIN);
  expect(s.pings).toEqual([]);
});

test('with 💨 afk on, a session no remote control holds is never pinged', async ($, on) => {
  const s = await rcSession($, on, { isBridged: false, store: { ...afkOn } });
  await s.clock.advance(60 * MIN);
  expect(s.pings).toEqual([]);
});

test('with 💨 afk off, a remote-controlled session with 🔥 off is never pinged', async ($, on) => {
  const s = await rcSession($, on);
  await s.clock.advance(60 * MIN);
  expect(s.pings).toEqual([]);
});

test('💨 afk switched off before the interval passes cancels the warm ping', async ($, on) => {
  const s = await rcSession($, on, { store: { ...afkOn } });
  await s.clock.advance(20 * MIN);
  s.store.afk = { at: NOW, on: false };
  await s.clock.advance(40 * MIN);
  expect(s.pings).toEqual([]);
});
