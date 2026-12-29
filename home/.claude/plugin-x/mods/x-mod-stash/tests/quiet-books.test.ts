import { MOD_LINES } from '../hooks/quiet.ts';
import {
  answering,
  CODIE,
  CODIE_SID,
  codiePeer,
  DAY,
  endTurn,
  EVEN,
  FORGED,
  fromAppText,
  gluedPrompt,
  heldLine,
  linesFor,
  logOf,
  MEMBER,
  message,
  MIN,
  PID,
  ping,
  quiet,
  say,
  SENT_1604,
  SID,
  start,
  world,
} from './quiet-helpers.ts';
import { expect, test } from './shared-boot.ts';
import { recordOf, THREADS_FILE, threadsFile } from './threads.ts';

test('the log names the arm from the switch', async ($, on) => {
  const w = world(on);
  await start($);
  await quiet($, 'off');
  await ping($, 'a');
  const day = new Date(EVEN).toISOString().slice(0, 10);
  expect(w.logLines(day).map((l) => l.arm)).toEqual([ 'off' ]);
});

test('each delivery logs its sender, tag, verdict and whether it started a turn', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'step 2 landed');
  await ping($, '[done] landed, final', '🔎 sixth sense');
  const day = new Date(EVEN).toISOString().slice(0, 10);
  expect(
    w
      .logLines(day)
      .map((l) => [ l.from, l.tag, l.verdict, l.startedTurn, l.arm ]),
  ).toEqual([
    [ '☕️ 🔧 codie: mods', 'none', 'held', false, 'on' ],
    [ '🔎 sixth sense', 'done', 'passed', true, 'on' ],
  ]);
});

test('a [done] naming final or linking its pr logs as handed over, a middle one does not', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, '[done] step 2 landed');
  await ping($, '[done] landed, final');
  await ping($, '[done] https://github.com/o/r/pull/7 at abc1234');
  const day = new Date(EVEN).toISOString().slice(0, 10);
  expect(w.logLines(day).map((l) => l.handedOver === true)).toEqual([
    false,
    true,
    true,
  ]);
});

// FRM-750: `x hang-heal` reads the log alone, so a ping it never sees is one nobody is told of
test('a member’s [done] to a wing is logged with its sender and the wing it reached', async ($, on) => {
  const w = world(on, {
    files: {
      [ THREADS_FILE ]: threadsFile([
        { pid: PID, sessionId: SID, ...recordOf('🦉🪽 clio: wing 2') },
      ]),
    },
    name:  '🦉🪽 clio: wing 2',
    peers: [ codiePeer ],
  });
  await start($);
  await ping($, '[done] final, 4d83d11b', codiePeer.name);
  expect(logOf(w)).toEqual([
    expect.objectContaining({
      handedOver: true,
      sid:        CODIE_SID,
      tag:        'done',
      to:         'clio-wing-2',
      verdict:    'passed',
    }),
  ]);
});

// FRM-658: every read of the store parses the whole of it, so the log lives in a file a day
test('a logged delivery adds nothing to the store under the log', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'step 2 landed');
  expect([
    logOf(w).length,
    [ ...w.store.keys() ].filter((k) => k.startsWith('quiet-log')),
  ]).toEqual([ 1, []]);
});

test("a delivery keeps the lines another session wrote to the day's log", async ($, on) => {
  const w = world(on);
  await start($);
  w.seedLog(DAY, [ heldLine('🔎 sixth sense', EVEN) ]);
  await ping($, 'step 2 landed');
  expect(logOf(w).map((l) => l.from)).toEqual([
    '🔎 sixth sense',
    '☕️ 🔧 codie: mods',
  ]);
});

// FRM-658:W2, dima's ages: the log's files 30 days, a gone session's keys 7
const DAY_MS = 24 * 60 * MIN;
const dayOf = (ago: number) =>
  new Date(EVEN - ago * DAY_MS).toISOString().slice(0, 10);
// the log's dir holds these files, and what the mod removed
const logDir = (names: string[]) => {
  const removed: string[] = [];

  return {
    removed,
    world: {
      listed: {
        '/home/.claude/shelf/logs/quiet-log': names.map((name) => ({
          mtimeMs: 0,
          name,
        })),
      },
      run: (argv: readonly string[]) => {
        if (argv[ 0 ] === 'trash') removed.push(...argv.slice(1));

        return undefined;
      },
    },
  };
};

test("a day's first log line drops the log's files past 30 days", async ($, on) => {
  const dir = logDir([
    ...Array.from({ length: 40 }, (_, i) => `${ dayOf(i + 1) }.jsonl`),
    '2020-notes.md',
  ]);
  world(on, dir.world);
  await start($);
  await ping($, 'step 2 landed');
  expect(dir.removed.sort()).toEqual(
    Array.from(
      { length: 10 },
      (_, i) => `/home/.claude/shelf/logs/quiet-log/${ dayOf(i + 31) }.jsonl`,
    ).sort(),
  );
});

test("a day's sends file past 30 days leaves with the log's", async ($, on) => {
  const dir = logDir([ `${ dayOf(1) }.sends.jsonl`, `${ dayOf(35) }.sends.jsonl` ]);
  world(on, dir.world);
  await start($);
  await ping($, 'step 2 landed');
  expect(dir.removed).toEqual([
    `/home/.claude/shelf/logs/quiet-log/${ dayOf(35) }.sends.jsonl`,
  ]);
});

test("a later log line of the day looks at no file's age", async ($, on) => {
  const dir = logDir([ `${ dayOf(40) }.jsonl` ]);
  const w = world(on, dir.world);
  await start($);
  w.seedLog(DAY, [ heldLine('🔎 sixth sense', EVEN) ]);
  await ping($, 'step 2 landed');
  expect(dir.removed).toEqual([]);
});

test("a test child's log sits beside its store, the fleet's untouched", async ($, on) => {
  const w = world(on, { isTestChild: true });
  await start($);
  await ping($, 'step 2 landed');
  expect(Object.keys(w.files).filter((f) => f.includes('quiet-log'))).toEqual([
    `/run/plugin-cache/quiet-log/${ DAY }.jsonl`,
  ]);
});

const GONE_SID = '11111111-1111-4111-8111-111111111111';
const RECENT_SID = '22222222-2222-4222-8222-222222222222';
const LIVE_SID = '33333333-3333-4333-8333-333333333333';
const FAMILIES = [
  'asks:',
  'band-read:',
  'band-refused:',
  'boot:',
  'compacting:',
  'context:',
  'fill:',
  'held:',
  'hot:',
  'join-done:',
  'join-owed:',
  'join-reactions:',
  'join-taken:',
  'model:',
  'waker:',
  'waker-claim:',
  'waker-limit:',
  'waker-rung:',
  'quiet-held:',
  'reply:',
  'seat-seen:',
  'seat-told:',
  'second-wind-auto:',
  'wind:',
];
const KEPT_FAMILIES = [ 'herdr-read:', 'words:2026-10-01:', 'lane-step:' ];
// a start over a store holding each family's key of a gone, a recent and a live session; `find` lists recent transcripts
const pruneStart = async (
  $: Parameters<typeof start>[ 0 ],
  on: Parameters<typeof world>[ 0 ],
  find: string | { exitCode: number; stdout: string },
  listed = {},
  tear = (_files: Record<string, string>) => {},
) => {
  const w = world(on, {
    listed,
    peers: [{ name: 'peer', pid: 77, sessionId: LIVE_SID }],
    // a whole `7d`: a bare number rounds each age up to full days
    run:   (argv) =>
      argv[ 0 ] === 'find' && argv.includes('-7d') ? find : undefined,
  });

  for (const sid of [ GONE_SID, RECENT_SID, LIVE_SID ])
    for (const family of [ ...FAMILIES, ...KEPT_FAMILIES ])
      w.store.set(family + sid, { at: 1 });
  w.store.set('model:a name, no session id', 'x');
  tear(w.files);
  await start($);

  return w;
};
const goneKeys = (w: { store: Map<string, unknown> }) =>
  [ ...w.store.keys() ].filter((k) => k.endsWith(GONE_SID));
const RECENT = `/home/.claude/projects/-p/${ RECENT_SID }.jsonl\n`;

// FRM-750: the alarms that wrote them left
test('a start drops every key the old alarms kept', async ($, on) => {
  const w = await pruneStart($, on, RECENT, {}, () => {});
  w.store.set('pruned-at', EVEN - DAY_MS);
  const old = [
    `parked-woke:${ LIVE_SID }`,
    'parked-over:l198',
    'quiet-alarmed',
    'quiet-sent:clio-wing-1',
    'quiet-tagged',
  ];

  for (const key of [ ...old, 'quiet-asked' ]) w.store.set(key, {});
  await start($);
  expect([ ...old, 'quiet-asked' ].filter((k) => w.store.has(k))).toEqual([
    'quiet-asked',
  ]);
});

test('a start drops a gone session’s keys, and no key of a recent or a live one', async ($, on) => {
  const w = await pruneStart($, on, RECENT);
  expect([
    goneKeys(w),
    [ ...w.store.keys() ].filter(
      (k) => k.endsWith(RECENT_SID) || k.endsWith(LIVE_SID),
    ).length,
    w.store.has('model:a name, no session id'),
  ]).toEqual([
    KEPT_FAMILIES.map((f) => f + GONE_SID),
    2 * (FAMILIES.length + KEPT_FAMILIES.length),
    true,
  ]);
});

for (const [ why, find ] of [
  [ 'fails halfway', { exitCode: 1, stdout: RECENT }],
  [ 'finds none', '' ],
] as const)
  test(`a transcript lookup that ${ why } drops no key`, async ($, on) => {
    const w = await pruneStart($, on, find);
    expect(goneKeys(w).length).toBe(FAMILIES.length + KEPT_FAMILIES.length);
  });

test('a registry that lists no session drops no key', async ($, on) => {
  const w = await pruneStart($, on, RECENT, { '/home/.claude/sessions': [] });
  expect(goneKeys(w).length).toBe(FAMILIES.length + KEPT_FAMILIES.length);
});

test("a gone session's 🔥 off outlives it", async ($, on) => {
  const w = world(on, {
    run: (argv) => (argv[ 0 ] === 'find' ? RECENT : undefined),
  });
  // 🔋 off and 🍃 off outlive it the same way: a seat's default would turn each back on at a resume
  w.store.set(`hot:${ GONE_SID }`, { off: true });
  w.store.set(`waker:${ GONE_SID }`, { off: true });
  w.store.set(`second-wind-auto:${ GONE_SID }`, { at: 1, on: false });
  await start($);
  expect([
    w.store.has(`hot:${ GONE_SID }`),
    w.store.has(`waker:${ GONE_SID }`),
    w.store.has(`second-wind-auto:${ GONE_SID }`),
    w.store.has('pruned-at'),
  ]).toEqual([ true, true, true, true ]);
});

test("a gone session's 🔋 off inside a shift outlives it", async ($, on) => {
  const w = world(on, {
    run: (argv) => (argv[ 0 ] === 'find' ? RECENT : undefined),
  });
  w.store.set(`waker:${ GONE_SID }`, { since: 1, was: { off: true } });
  await start($);
  expect(w.store.has(`waker:${ GONE_SID }`)).toBe(true);
});

test("a gone session's unjoined herdr rows go back before its joined list is dropped", async ($, on) => {
  const joins = `/home/.claude/shelf/board/herdr-joins/${ GONE_SID }.jsonl`;
  const line = (id: string) => JSON.stringify({ id, text: id });
  const w = world(on, {
    files: { [ joins ]: `${ line('j1') }\n${ line('j2') }\n` },
    run:   (argv) => (argv[ 0 ] === 'find' ? RECENT : undefined),
  });
  w.store.set(`join-done:${ GONE_SID }`, [ 'j1' ]);
  await start($);
  expect([
    w.files[ `/home/.claude/shelf/board/herdr-joins/back/${ GONE_SID }.jsonl` ],
    w.store.has(`join-done:${ GONE_SID }`),
  ]).toEqual([ `${ line('j2') }\n`, false ]);
});

test('a torn registry file drops no key', async ($, on) => {
  const w = await pruneStart($, on, RECENT, {}, (files) => {
    files[ '/home/.claude/sessions/77.json' ] = '{"pid":7';
  });
  expect(goneKeys(w).length).toBe(FAMILIES.length + KEPT_FAMILIES.length);
});

test('a resumed session keeps its own keys, its transcript old', async ($, on) => {
  on('session.id', () => ({ value: GONE_SID }));
  const w = await pruneStart($, on, RECENT);
  expect(goneKeys(w)).toContain(`reply:${ GONE_SID }`);
});

test('a second start of the day looks for nothing to drop', async ($, on) => {
  const w = await pruneStart($, on, RECENT);
  w.store.set(`reply:${ GONE_SID }`, { at: 1 });
  await start($);
  const same = w.store.has(`reply:${ GONE_SID }`);
  w.store.set('pruned-at', EVEN - DAY_MS);
  await start($);
  expect([ same, w.store.has(`reply:${ GONE_SID }`) ]).toEqual([ true, false ]);
});

// exit 6: 40 days of each family, 12 sessions a day, each value as long as the live store's is on 23 Nov
const PER_DAY = 12;
const CAP = 160_000;
const sidAt = (ago: number, n: number) =>
  `${ String(ago).padStart(8, '0') }-1111-4111-8111-${ String(n).padStart(12, '0') }`;
const longAs = (bytes: number) => 'x'.repeat(bytes);
const seedOldStore = (store: Map<string, unknown>) => {
  for (let ago = 0; ago < 40; ago++)
    for (let n = 0; n < PER_DAY; n++) {
      const sid = sidAt(ago, n);
      const at = EVEN - ago * DAY_MS;
      store.set(`reply:${ sid }`, { at, text: longAs(80) });
      store.set(`band-read:${ sid }`, at);
      store.set(`model:${ sid }`, 'Opus 5.5 (xhigh)');
      store.set(`hot:${ sid }`, { at, isOn: true });
      store.set(`context:${ sid }`, 41);
      store.set(`quiet-held:${ sid }`, []);
      store.set(`kept:${ sid }`, { asks: longAs(420), at });
      store.set(`succ:${ sid }`, { at, to: sid });
    }
};
// the oldest day each family still holds a key of, in days
const oldestDays = (store: Map<string, unknown>) => {
  const oldest: Record<string, number> = {};

  for (const key of store.keys()) {
    const ago = Number(/(\d{8})-1111-/.exec(key)?.[ 1 ] ?? -1);
    const family = key.split(':')[ 0 ] ?? '';
    if (ago >= 0) oldest[ family ] = Math.max(oldest[ family ] ?? 0, ago);
  }

  return oldest;
};

test('a store fed 40 days of each family keeps its ages and stays under the cap', async ($, on) => {
  const recent = Array.from({ length: 7 }, (_, ago) =>
    Array.from(
      { length: PER_DAY },
      (__, n) => `/home/.claude/projects/-p/${ sidAt(ago, n) }.jsonl\n`,
    ).join(''),
  ).join('');
  const w = world(on, {
    run: (argv) => (argv[ 0 ] === 'find' ? recent : undefined),
  });
  seedOldStore(w.store);
  await start($);
  expect(oldestDays(w.store)).toEqual({
    'band-read':  6,
    context:      6,
    hot:          6,
    kept:         6,
    model:        6,
    'quiet-held': 6,
    reply:        6,
    succ:         6,
  });
  expect(JSON.stringify(Object.fromEntries(w.store)).length).toBeLessThan(CAP);
});

test('a held ping that rides the next prompt logs flushed', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'step 2 landed');
  await say($, 'status?');
  expect(logOf(w).map((l) => l.verdict)).toEqual([ 'held', 'flushed' ]);
});

// FRM-368 part 3: the delivery ledger x reads before a merge, one line per peer message reaching this session
const ledgerOf = (w: ReturnType<typeof world>) =>
  (w.files[ `/home/.claude/shelf/board/delivery-ledger/${ SID }.jsonl` ] ?? '')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);

test('a held ping writes a held ledger line, and a delivered one naming it once it rides a prompt', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'step 2 landed');
  await say($, 'status?');
  const [ held, delivered ] = ledgerOf(w);
  expect([
    ledgerOf(w).map((l) => [ l.verdict, l.to, l.toName ]),
    delivered?.heldAt === held?.at,
  ]).toEqual([
    [
      [ 'held', SID, '🦉 clio' ],
      [ 'delivered', SID, '🦉 clio' ],
    ],
    true,
  ]);
});

// x keeps a lane's merge on a hold by the lane and the role beside it, its sender's as it wrote (FRM-792)
test('a ledger line names the lane and the role its sender stood in', async ($, on) => {
  const w = world(on, { peers: [ CODIE ] });
  w.files[ THREADS_FILE ] = threadsFile([
    { lane: 'one', role: 'codie', sessionId: CODIE.sessionId, ticket: 'FRM-1' },
  ]);
  await start($);
  await ping($, '[hold] the merge waits', CODIE.name);
  expect(
    ledgerOf(w).map((l) => [ l.tag, l.lane, l.ticket, l.role, l.fromSid ]),
  ).toEqual([[ 'hold', 'one', 'FRM-1', 'codie', CODIE.sessionId ]]);
});

test('a coordinator runs no lane, so her line names the one she wrote to', async ($, on) => {
  const w = world(on, { peers: [ CODIE ] });
  w.files[ THREADS_FILE ] = threadsFile([
    { role: 'coordinator', sessionId: CODIE.sessionId },
    { lane: 'two', role: 'codie', sessionId: SID, ticket: 'FRM-2' },
  ]);
  await start($);
  await ping($, '[hold] the merge waits', CODIE.name);
  expect(ledgerOf(w).map((l) => [ l.lane, l.ticket, l.role ])).toEqual([
    [ 'two', 'FRM-2', 'coordinator' ],
  ]);
});

// a compact holds what quiet comms let through: read as passed, a merge would go past it (the hunt's bugs-cc 35)
test('an ask held while clio compacts is held in the ledger, never passed', async ($, on) => {
  const w = world(on);
  await start($);
  w.store.set(`compacting:${ SID }`, EVEN);
  const r = (await ping($, '[ask] land it now?')) as { consumed?: string };
  expect([
    r.consumed?.includes('while this thread compacts'),
    ledgerOf(w).map((l) => [ l.verdict, l.from ]),
  ]).toEqual([ true, [[ 'held', CODIE.name ]]]);
});

// a prompt queued behind a running turn may be taken back: nothing it carried would come back (the hunt's bugs-cc 11)
test('a prompt queued mid-turn leaves the held pings, and the next turn of his carries them', async ($, on) => {
  const w = world(on);
  await start($);
  await say($, 'run the long job');
  await ping($, 'step 2 landed');
  await say($, 'and this, once you are done');
  const queued = w.contexts.at(-1)?.join('\n') ?? '';
  const before = ledgerOf(w).map((l) => l.verdict);
  await endTurn($);
  await say($, 'status?');
  expect([
    queued.includes('step 2 landed'),
    before,
    w.contexts.at(-1)?.join('\n').includes('step 2 landed'),
    ledgerOf(w).map((l) => l.verdict),
  ]).toEqual([ false, [ 'held' ], true, [ 'held', 'delivered' ]]);
});

// the near-misses of that queue: every held ping joins one prompt, once, and the ledger pairs each with its own hold
const SHORT = 'step 2 landed';
const LONG = 'step 2 landed, and step 3';

for (const [ what, pings, queued, last ] of [
  [ 'one line queued twice', [ SHORT ], [ 'go on', 'go on' ], 'go on' ],
  [ 'a short line queued before the long one', [ SHORT ], [ 'go', 'go on' ], 'go' ],
  [
    'a long line queued before the short one',
    [ SHORT ],
    [ 'go on', 'go' ],
    'go on',
  ],
  [ 'a queued line taken back, then sent again', [ SHORT ], [ 'go on' ], 'go on' ],
  [ 'a short ping before a long one', [ SHORT, LONG ], [ 'go on' ], 'status?' ],
  [ 'a long ping before a short one', [ LONG, SHORT ], [ 'go on' ], 'status?' ],
  [ 'the same ping twice', [ SHORT, SHORT ], [ 'go on' ], 'status?' ],
  [ 'a prompt dropped, then sent again', [ SHORT, LONG ], [ 'dropped' ], 'dropped' ],
] as const)
  test(`held pings ride once: ${ what }`, async ($, on) => {
    let isDropping = false;
    const w = world(on, { dropSubmit: () => isDropping });
    await start($);
    await say($, 'run the long job');

    for (const p of pings) {
      await ping($, p);
      await w.skip(1_000);
    }
    const before = w.contexts.length;

    for (const q of queued) await say($, q);
    const isEarly = w.contexts
      .slice(before)
      .some((c) => c.join('\n').includes(SHORT));
    await endTurn($);
    if (what.startsWith('a prompt dropped')) {
      isDropping = true;
      await say($, last);
      isDropping = false;
    }
    const landed = w.contexts.length;
    const early = ledgerOf(w).map((l) => l.verdict);
    await say($, last);
    await endTurn($);
    await say($, 'and later');
    const rides = w.contexts
      .slice(landed)
      .flatMap((c) => c.join('\n').split('\n'))
      .filter((l) => l.includes(SHORT));
    const ledger = ledgerOf(w);
    const at = (verdict: string, key: string) =>
      ledger.filter((l) => l.verdict === verdict).map((l) => l[ key ]);
    expect([
      isEarly,
      early,
      rides.length,
      rides.filter((l) => l.includes(LONG)).length,
      at('delivered', 'heldAt'),
      new Set(at('held', 'at')).size,
    ]).toEqual([
      false,
      pings.map(() => 'held'),
      pings.length,
      pings.filter((p) => p === LONG).length,
      at('held', 'at'),
      pings.length,
    ]);
  });

test('a prompt queued mid-turn leaves the wind and the hang notes', async ($, on) => {
  const w = world(on);
  await start($);
  await say($, 'run the long job');
  w.store.set(`wind:${ SID }`, { at: EVEN, state: 'asked' });
  w.store.set('hang-notes:clio-main', [ '🩺 mods hangs' ]);
  w.store.set('hang-wake:clio-main', true);
  await say($, 'and this, once you are done');
  expect([
    (w.store.get(`wind:${ SID }`) as { state?: string }).state,
    w.store.get('hang-notes:clio-main'),
    w.store.get('hang-wake:clio-main'),
  ]).toEqual([ 'asked', [ '🩺 mods hangs' ], true ]);
});

// the hunt's bugs-cc 31: every other note went back, these were gone
test('a prompt a hook below drops gives the hang notes and their wake back', async ($, on) => {
  const w = world(on, { dropSubmit: (text) => text === 'dropped' });
  await start($);
  w.store.set('hang-notes:clio-main', [ '🩺 mods hangs' ]);
  w.store.set('hang-wake:clio-main', true);
  await say($, 'dropped');
  const after = [
    w.store.get('hang-notes:clio-main'),
    w.store.get('hang-wake:clio-main'),
  ];
  await say($, 'again');
  expect([
    after,
    w.contexts.at(-1)?.join('\n').includes('🩺 mods hangs'),
    w.store.has('hang-notes:clio-main'),
  ]).toEqual([[[ '🩺 mods hangs' ], true ], true, false ]);
});

test('a logged mod line and a pushed ask each write their verdict to the ledger', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, MOD_LINES.compacting('⚡ 🔧 mods'));
  await ping($, '[ask] land it now?');
  expect(ledgerOf(w).map((l) => l.verdict)).toEqual([ 'logged', 'passed' ]);
});

test('a ping glued to a prompt and held writes a held ledger line, the merge reading it', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText($, gluedPrompt(message(SENT_1604)));
  // the glued turn-end note beside it is logged, never held
  expect(ledgerOf(w).map((l) => l.verdict)).toEqual([ 'held', 'logged' ]);
});

test('a held ping that lands as the idle row logs flushed', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'step 2 landed');
  await w.skip(11 * MIN);
  expect(logOf(w).map((l) => l.verdict)).toEqual([ 'held', 'flushed' ]);
});

test("a delivery test ping's held and flushed lines carry its nonce", async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'quiet delivery test c42: a test ping');
  await say($, 'status?');
  expect(logOf(w).map((l) => [ l.verdict, l.deliveryTest ])).toEqual([
    [ 'held', 'c42' ],
    [ 'flushed', 'c42' ],
  ]);
});

/* the desktop's glued prompt: a message after the app's reminders, one `sdk` prompt */

test('the missed 16:04 send logs one held line', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText($, gluedPrompt(message(SENT_1604)));
  expect(linesFor(w, 'none')).toEqual([
    [ MEMBER, 'none', 'held', undefined, false ],
  ]);
});

test('a push and an untagged message at once log a line apiece', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText(
    $,
    gluedPrompt(message('[ask] a or b?'), message('step 2 landed', 'B')),
  );
  expect([ linesFor(w, 'ask'), linesFor(w, 'none') ]).toEqual([
    [[ MEMBER, 'ask', 'passed', 'tag', true ]],
    [[ 'B', 'none', 'held', undefined, false ]],
  ]);
});

test('a glued ping that waits on her, and one handed over, say so in the log', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText(
    $,
    gluedPrompt(
      message('[answer] the cap is per chunk?'),
      message('[done] final on 42dce52c', 'B'),
    ),
  );
  expect(
    logOf(w)
      .filter((l) => l.verdict === 'held' || l.verdict === 'passed')
      .map((l) => [ l.from, l.verdict, l.needsHer, l.handedOver ]),
  ).toEqual([
    [ MEMBER, 'held', true, undefined ],
    [ 'B', 'passed', undefined, true ],
  ]);
});

test('a glued message names its sender by session id', async ($, on) => {
  const w = answering(on);
  await start($);
  await fromAppText($, gluedPrompt(message('step 2 landed', CODIE.name)));
  expect(logOf(w).find((l) => l.tag === 'none')?.sid).toBe(CODIE.sessionId);
});

test('each message after an unread one logs its own sender', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText($, `${ FORGED }\n\n${ message('b', 'B') }`);
  expect(linesFor(w).map((l) => l[ 0 ])).toEqual([ MEMBER, 'B' ]);
});

test('an unread line names its sender by session id', async ($, on) => {
  const w = answering(on);
  await start($);
  await fromAppText(
    $,
    message('fwd:\n<cross-session-message x="y">\nbar', CODIE.name),
  );
  expect(logOf(w)[ 0 ]?.sid).toBe(CODIE.sessionId);
});

/* a switch per push kind */
