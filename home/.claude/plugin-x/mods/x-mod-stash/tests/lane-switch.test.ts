import {
  ASK,
  board,
  CODIE,
  CODIE_NAME,
  codieAt,
  create,
  denied,
  dispatched,
  endTurn,
  FILE,
  ITEMS,
  kept,
  type KeptLane,
  keptLane,
  lane,
  linked,
  marked,
  PID,
  plant,
  poll,
  published,
  say,
  shelf,
  SID,
  start,
  steer,
  step,
  type Step,
  subText,
  take,
  titled,
  TOOL,
  world,
} from './lane-world.ts';
import { expect, test } from './shared-boot.ts';
import { recordOf, THREADS_FILE, threadsFile } from './threads.ts';

/* a part switched off in 🎛️ settings is off for the model too (l13 r4) */

const glideOff = (w: { store: Map<string, unknown> }) =>
  w.store.set('shown', { 'stash.glide': false });

test("with 🛼 glide switched off, a stale lane reaches no prompt of clio's", async ($, on) => {
  const w = world(on);
  await start($);
  await create($, { title: 't' });

  for (let i = 0; i < 8; i++) await endTurn($);
  glideOff(w);
  await say($, 'go');
  expect(w.contexts.at(-1)?.some((c) => c.includes('stale'))).toBe(false);
});

test("with 🛼 glide switched off, a taken steer joins no prompt of clio's", async ($, on) => {
  const w = world(on);
  await start($);
  const ui = await board($);
  await create($);
  await steer(ui, 'cards first');
  await take(ui);
  glideOff(w);
  await say($, 'go');
  expect(w.contexts.at(-1)?.some((c) => c.includes('cards first'))).toBe(false);
});

test("with 🛼 glide switched off, a taken steer joins no tool call of clio's", async ($, on) => {
  const w = world(on);
  await start($);
  const ui = await board($);
  await create($);
  await say($, 'go');
  await steer(ui, 'stop and look');
  await take(ui);
  glideOff(w);
  const r = await $.tool.call({ command: 'ls', tool: 'Bash' } as never);
  expect(r.context?.some((c) => c.includes('stop and look')) ?? false).toBe(
    false,
  );
});

test('with 🛼 glide switched off, op glide is refused in one line naming the switch', async ($, on) => {
  const w = world(on);
  await start($);
  glideOff(w);
  const r = (await create($)) as { deny?: string };
  expect([ r.deny?.includes('\n'), r.deny ]).toEqual([
    false,
    expect.stringContaining('🛼 glide is switched off in 🎛️ settings'),
  ]);
});

test('every board card folds by one rule: open until folded, a member subcard folded until opened', async ($, on) => {
  const w = world(on, { files: linked() });
  published(w, CODIE, [ ASK ]);
  await start($);
  await $.tool.call({
    lines: [ 'probe: one' ],
    op:    'plan',
    tool:  TOOL,
  } as never);
  const ui = await board($);
  const label = async (card: string) =>
    (await ui.find({ key: `fold:${ card }`, type: 'Button' }))?.text;
  // the subcard first: a folded glide card hides it
  const cards = [ 'lane:l1:codie', 'orbit', 'phases' ];
  const before = await Promise.all(cards.map(label));
  const after: (string | undefined)[] = [];

  for (const card of cards) {
    await ui.press({ key: `fold:${ card }` });
    after.push(await label(card));
  }
  await ui.press({ key: 'fold:lane:l1' });
  expect([ before, after, await label('lane:l1') ]).toEqual([
    [ '📁', '📂', '📂' ],
    [ '📂', '📁', '📁' ],
    '📁',
  ]);
});

test("the current step's ticket leads its text, the tick and steer follow on its own line, tick first (dima's shots, 17:41, 17:46, 19:44)", async ($, on) => {
  world(on);
  await start($);
  const ui = await board($);
  await create($);
  await lane($, { act: 'step', current: 1, id: 'l1' });
  const step = await ui.find({ key: 'lane:l1:1', type: 'Box' });
  expect([ step?.props.flexDirection, step?.text ]).toEqual([
    'row',
    expect.stringMatching(/^➡️ .*FRM-391the board in cards🛎️ tick$/u),
  ]);
});

test("the step's text gives way before its link: it truncates, the link keeps its width", async ($, on) => {
  world(on);
  await start($);
  const ui = await board($);
  await create($);
  await lane($, { act: 'step', current: 1, id: 'l1' });
  const text = await ui.find({ text: /the board in cards$/, type: 'Text' });
  const link = (await ui.findAll({ type: 'Box' })).find(
    (n) => n.text?.endsWith('FRM-391') && !n.text.includes('cards'),
  );
  expect([ text?.props.wrap, link?.props.flexShrink ]).toEqual([
    'truncate-end',
    0,
  ]);
});

test("a link by the member's desktop id keeps its registry name", async ($, on) => {
  const w = world(on, { peers: [ codieAt(CODIE) ] });
  await start($);
  await create($);
  await lane($, {
    act:     'link',
    id:      'l1',
    role:    'codie',
    session: 'local_94d65a2a',
  });
  expect(kept(w)[ 0 ]?.members.codie).toBe(CODIE_NAME);
});

test("a link by an 8-char session prefix keeps the member's registry name", async ($, on) => {
  const w = world(on, { peers: [ codieAt(CODIE) ] });
  await start($);
  await create($);
  await lane($, {
    act:     'link',
    id:      'l1',
    role:    'codie',
    session: 'c0c0c0c0',
  });
  expect(kept(w)[ 0 ]?.members.codie).toBe(CODIE_NAME);
});

test("after a /clear mints a new session id, the card still shows the member's asks", async ($, on) => {
  const w = world(on, {
    files: shelf(keptLane({ members: { codie: CODIE_NAME } })),
    peers: [ codieAt('n3n3n3n3-after-clear') ],
  });
  published(w, 'n3n3n3n3-after-clear', [ ASK ]);
  await start($);
  const ui = await board($);
  expect(await subText(ui, 'codie')).toContain('1 ask');
});

// FRM-617 exit 4: a dispatch retitles a member to its next ticket; the card follows its linked id, never the old name
test('a member renamed after its link still shows its asks on the card', async ($, on) => {
  const w = world(on, {
    files: shelf(
      keptLane({
        linkedIds: { codie: CODIE },
        members:   { codie: '⚡ 🔧 mods | FRM-1' },
      }),
    ),
    peers: [ codieAt(CODIE, { name: '⚡ 🔧 mods | FRM-2' }) ],
  });
  published(w, CODIE, [ ASK ]);
  await start($);
  expect(await subText(await board($), 'codie')).toContain('1 ask');
});

test('two lanes whose codies share an old name each show their own linked codie’s asks', async ($, on) => {
  const OTHER = 'd0d0d0d0-other';
  const STALE = '⚡ 🔧 mods | FRM-1';
  const w = world(on, {
    files: shelf(
      keptLane({
        linkedIds: { codie: CODIE },
        members:   { codie: STALE },
      }),
      keptLane({
        id:        'l2',
        linkedIds: { codie: OTHER },
        members:   { codie: STALE },
      }),
    ),
    peers: [
      codieAt(CODIE, { name: '⚡ 🔧 mods | FRM-2' }),
      codieAt(OTHER, { name: '⚡ 🔧 mods | FRM-3', pid: 5002 }),
    ],
  });
  published(w, CODIE, [ ASK ]);
  published(w, OTHER, [ ASK, { ...ASK, id: 'o4' }]);
  await start($);
  const ui = await board($);
  expect([
    await subText(ui, 'codie'),
    (await ui.find({ key: 'lane:l2:codie', type: 'Box' }))?.text,
  ]).toEqual([
    expect.stringContaining('1 ask'),
    expect.stringContaining('2 asks'),
  ]);
});

test('two live sessions under one name: the card follows the newer', async ($, on) => {
  const w = world(on, {
    files: shelf(keptLane({ members: { codie: CODIE_NAME } })),
    peers: [
      codieAt('o1o1o1o1-older', { pid: 5001, startedAt: 1 }),
      codieAt('n2n2n2n2-newer', { pid: 5002, startedAt: 2 }),
    ],
  });
  published(w, 'o1o1o1o1-older', [ ASK ]);
  published(w, 'n2n2n2n2-newer', [ ASK, { ...ASK, id: 'o4' }]);
  await start($);
  const ui = await board($);
  expect(await subText(ui, 'codie')).toContain('2 asks');
});

/* rider (clio's ask, 18:01): a card edits in place, up to 7 steps */

test('seven steps make a card', async ($, on) => {
  const w = world(on);
  await start($);
  await create($, { items: [ ...ITEMS, ...ITEMS, ITEMS[ 0 ] ] });
  expect(kept(w)[ 0 ]?.items.length).toBe(7);
});

test('an edit keeps the lane id, its members (old role keys read as the new ones) and its history, adding one edit entry', async ($, on) => {
  const w = world(on, {
    files: shelf(
      keptLane({
        history: [{ act: 'create', at: 1, current: 0, done: 0 }],
        members: {
          coder:    'c0c0c0c0-codie',
          verifier: 'v0v0v0v0-sixth',
        }, // read-both
      }),
    ),
  });
  await start($);
  await lane($, { act: 'edit', id: 'l1', title: 'kept, renamed' });
  const l = kept(w)[ 0 ];
  expect([ l?.id, l?.title, l?.members, l?.history.map((h) => h.act) ]).toEqual([
    'l1',
    'kept, renamed',
    { codie: 'c0c0c0c0-codie', 'sixth-sense': 'v0v0v0v0-sixth' },
    [ 'create', 'edit' ],
  ]);
});

test('a step whose text stays keeps its done flag, and the pointer lands on the first step not done', async ($, on) => {
  const w = world(on, {
    files: shelf(keptLane({ current: 1, items: [ step('a', true), step('b') ] })),
  });
  await start($);
  await lane($, {
    act:   'edit',
    id:    'l1',
    items: [{ text: 'a' }, { text: 'new' }, { text: 'b' }],
  });
  const l = kept(w)[ 0 ];
  expect([ l?.items.map((x) => x.isDone), l?.current ]).toEqual([
    [ true, false, false ],
    1,
  ]);
});

test("an edit that keeps the current step keeps dima's steer on it", async ($, on) => {
  const w = world(on, {
    files: shelf(keptLane({ current: 1, items: [ step('a', true), step('b') ] })),
  });
  w.store.set('lane-steer:l1', { steer: 'cards first' });
  await start($);
  await lane($, {
    act:   'edit',
    id:    'l1',
    items: [{ done: true, text: 'z0' }, { text: 'a' }, { text: 'b' }],
  });
  expect([ kept(w)[ 0 ]?.current, w.store.has('lane-steer:l1') ]).toEqual([
    2,
    true,
  ]);
});

test('an edit that puts another step current drops the steer', async ($, on) => {
  const w = world(on, {
    files: shelf(keptLane({ current: 1, items: [ step('a', true), step('b') ] })),
  });
  w.store.set('lane-steer:l1', { steer: 'cards first' });
  await start($);
  await lane($, {
    act:   'edit',
    id:    'l1',
    items: [{ text: 'a' }, { text: 'c' }, { text: 'b' }],
  });
  expect(w.store.has('lane-steer:l1')).toBe(false);
});

test('an edit with a step past 60 chars is refused and the card stays', async ($, on) => {
  const w = world(on, { files: shelf(keptLane()) });
  await start($);
  const r = await denied($, {
    act:   'edit',
    id:    'l1',
    items: [{ text: 'x'.repeat(61) }],
  });
  expect([ r, kept(w)[ 0 ]?.items.length ]).toEqual([
    expect.stringMatching(/keep it ≤60/),
    2,
  ]);
});

const threeQueued = () =>
  keptLane({
    items: [
      { isDone: false, text: 'a' },
      { isDone: false, text: 'b' },
      { isDone: false, text: 'c' },
      { isDone: false, text: 'd' },
    ],
  });

// FRM-783:W3: a coder holds one open card, a lane another live codie runs or a card made since the dispatch apart
for (const [ name, linked, other, madeAt, isReplaced ] of [
  [ "takes the old card's place", CODIE, undefined, 100, true ],
  [ 'linked before a /clear too', 'e0e0e0e0-cleared', undefined, 100, true ],
  [
    'leaves the old lane to its other codie',
    CODIE,
    'd0d0d0d0-older',
    100,
    false,
  ],
  [ 'leaves a card made since', CODIE, undefined, 300, false ],
] as const)
  test(`a coder dispatched on another lane: ${ name }`, async ($, on) => {
    const d = dispatched([
      { dispatchedAt: 200, lane: 'mods-lane-9', pid: 5001, sessionId: CODIE },
      ...(other
        ? [{ dispatchedAt: 50, lane: 'old-lane', pid: 5002, sessionId: other }]
        : []),
    ]);
    const w = world(on, {
      ...d,
      files: {
        ...d.files,
        ...shelf(
          keptLane({
            history:   [{ act: 'create', at: madeAt, current: 0, done: 0 }],
            linkedIds: { codie: linked },
            plan:      '~/.local/state/x/lanes/old-lane/lane-plan.md',
            title:     'herdr — the old one',
          }),
          keptLane({ id: 'l2', title: 'speak — a peer' }),
        ),
      },
    });
    w.store.set('succ:e0e0e0e0-cleared', { at: w.clock.now(), sid: CODIE });
    w.store.set('lane-steer:l1', { steer: 'cut it' });
    // the old lane's file is as its card holds it
    plant(
      w,
      [
        [ ' ', 'FRM-1', 'a' ],
        [ ' ', 'FRM-1', 'b' ],
      ],
      '/home/.local/state/x/lanes/old-lane/lane-plan.md',
    );
    titled(w, marked('x  '));
    await start($);
    await poll(w);
    const open = kept(w).filter((l) => !l.endedAt);
    expect(open.map((l) => l.id).sort()).toEqual(
      isReplaced ? [ 'l2', 'l3' ] : [ 'l1', 'l2', 'l3' ],
    );
    // in the old one's place, before the peer's
    if (isReplaced) expect(open[ 0 ]?.id).toBe('l3');
    await say($, 'go');
    expect(
      w.contexts.flat().filter((c) => c.includes('gave its place to l3')),
    ).toEqual(
      isReplaced
        ? [
            expect.stringMatching(
              /2 open: a \/ b; its plan stays in ~\/.*old-lane.*dima's steer on it: «cut it»/s,
            ),
          ]
        : [],
    );
  });

// the records a tick read are older than the lock: a codie dispatched into the old lane between the two keeps its card
test('an old card whose lane another codie enters as the lanes lock is taken stays open', async ($, on) => {
  const OTHER = 'd0d0d0d0-older';
  const records = (lane: string, at: number) =>
    dispatched([
      { dispatchedAt: 200, lane: 'mods-lane-9', pid: 5001, sessionId: CODIE },
      { dispatchedAt: at, lane, pid: 5002, sessionId: OTHER },
    ]);
  const held: { w?: ReturnType<typeof world> } = {};
  let locks = 0;
  on('process.run', (_$, e, next) => {
    const isLock =
      e.argv[ 0 ] === 'mkdir' &&
      String(e.argv.at(-1)).endsWith('lanes.json.lock');
    if (held.w && isLock) {
      locks += 1;
      Object.assign(held.w.files, records('old-lane', 300).files);
    }

    return next(e);
  });
  const d = records('elsewhere', 50);
  const plan = (lane: string) => `~/.local/state/x/lanes/${ lane }/lane-plan.md`;
  const w = world(on, {
    ...d,
    files: {
      ...d.files,
      ...shelf(
        keptLane({
          history:   [{ act: 'create', at: 100, current: 0, done: 0 }],
          linkedIds: { codie: CODIE },
          plan:      plan('old-lane'),
        }),
        keptLane({
          history:   [{ act: 'create', at: 250, current: 0, done: 0 }],
          id:        'l2',
          linkedIds: { codie: CODIE },
          members:   { codie: CODIE_NAME },
          plan:      plan('mods-lane-9'),
        }),
      ),
    },
  });
  titled(w, marked('x  '));
  held.w = w;
  await start($);
  await poll(w);
  expect([ locks > 0, kept(w).find((l) => l.id === 'l1')?.endedAt ]).toEqual([
    true,
    undefined,
  ]);
});

/* o138: the glide card reads as a status — no reorder arrows on any step */

test('no glide row carries ↑ or ↓, queued steps included', async ($, on) => {
  world(on, { files: shelf(threeQueued()) });
  await start($);
  const ui = await board($);
  const arrows = await Promise.all(
    [ 0, 1, 2, 3 ]
      .flatMap((i) => [ `lane:l1:${ i }:up`, `lane:l1:${ i }:down` ])
      .map(async (key) => Boolean(await ui.find({ key }))),
  );
  expect(arrows.some(Boolean)).toBe(false);
});

/* FRM-784 exit 6: a plan stepped past its last ticket moves its members' records, and a finished card ends by itself */

const PAIR_SIXTH = 'sx6sx6sx-sixth';
const pairWorld = (
  on: Parameters<typeof world>[ 0 ],
  {
    codie = 'FRM-1',
    sixth = 'FRM-1',
    files = {},
    alive = [ CODIE, PAIR_SIXTH ],
    dispatchedAt = 1,
  } = {},
) =>
  world(on, {
    files: {
      [ THREADS_FILE ]: threadsFile([
        { pid: PID, sessionId: SID, ...recordOf('🦉 clio') },
        ...[
          { pid: 5001, role: 'codie', sessionId: CODIE, ticket: codie },
          {
            pid:       5002,
            role:      'sixth-sense',
            sessionId: PAIR_SIXTH,
            ticket:    sixth,
          },
        ].map((t) => ({
          dispatchedAt,
          dispatchedBy: 'clio-main',
          lane:         'mods-lane-9',
          ...t,
        })),
      ]),
      ...files,
    },
    peers: [
      codieAt(CODIE),
      codieAt(PAIR_SIXTH, { name: '⚡ 🔎 mods | FRM-1', pid: 5002 }),
    ].filter((p) => alive.includes(p.sessionId)),
  });
const BOTH = [ `${ CODIE } FRM-2`, `${ PAIR_SIXTH } FRM-2` ];
/** the plan's card stands with no step ticked, then the ticks land */
const ticked = async (w: ReturnType<typeof world>, steps: Step[]) => {
  titled(
    w,
    steps.map(([ , t, text ]) => [ ' ', t, text ]),
  );
  await poll(w);
  titled(w, steps);
  await poll(w);
};
const NEXT: Step[] = [
  [ 'x', 'FRM-1', 'one' ],
  [ ' ', 'FRM-2', 'two' ],
];

for (const [ name, steps, tickets, want ] of [
  [ 'moves the pair on once its ticket is all done', NEXT, {}, BOTH ],
  [
    'moves no one while a step of the ticket is open',
    [ ...NEXT, [ ' ', 'FRM-1', 'closed' ]],
    {},
    [],
  ],
  [
    'moves the pair past an older chunk left open, never back to it',
    [[ ' ', 'FRM-0', 'left open' ], ...NEXT ],
    {},
    BOTH,
  ],
  [
    'moves the pair on when a fix line of its ticket closes the plan',
    [ ...NEXT, [ 'x', 'FRM-1', 'the fix' ]],
    {},
    BOTH,
  ],
  [
    'moves the pair to the greenlit step before its fix line, a later chunk past it',
    [ ...NEXT, [ 'x', 'FRM-1', 'the fix' ], [ ' ', 'FRM-3', 'later' ]],
    {},
    BOTH,
  ],
  [
    'moves no one sent back to a done ticket after it was written',
    NEXT,
    { dispatchedAt: 1e12 },
    [],
  ],
  [
    'moves no one off a ticket the plan does not name yet',
    NEXT,
    { codie: 'FRM-7', sixth: 'FRM-7' },
    [],
  ],
  [
    'gives a landed codie the next ticket',
    NEXT,
    { codie: '', sixth: '' },
    BOTH,
  ],
  [
    'gives the sixth sense the ticket its codie was sent on, never an older open one',
    [
      [ ' ', 'FRM-1', 'left open' ],
      [ ' ', 'FRM-2', 'two' ],
    ],
    { codie: 'FRM-2', sixth: '' },
    [ BOTH[ 1 ] ],
  ],
] as [
  string,
  Step[],
  { codie?: string; sixth?: string; dispatchedAt?: number },
  string[],
][])
  test(`a lane plan ${ name }`, async ($, on) => {
    const w = pairWorld(on, tickets);
    await start($);
    await ticked(w, steps);
    await poll(w);
    expect(w.ticketRuns).toEqual(want);
  });

test('a pair sent back to a done ticket stays there through a note and a new step in the plan, and goes on at the next tick', async ($, on) => {
  const w = pairWorld(on, { codie: 'FRM-2', sixth: 'FRM-2' });
  await start($);
  await ticked(w, NEXT);
  const records = JSON.parse(w.files[ THREADS_FILE ] ?? '{}');

  for (const t of records.threads)
    if (t.lane) Object.assign(t, { dispatchedAt: 2, ticket: 'FRM-1' });
  w.files[ THREADS_FILE ] = JSON.stringify(records);
  const plan = Object.keys(w.steps)[ 0 ] ?? '';
  // the fake reads a file's time off its text: the ticked plan is older than the dispatch, the note newer
  const shelfLanes = JSON.parse(w.files[ FILE ] ?? '{}');
  shelfLanes.lanes[ 0 ].tickedAt = 1;
  w.files[ FILE ] = JSON.stringify(shelfLanes);
  titled(w, [ ...NEXT, [ ' ', 'FRM-3', 'written later' ]]);
  w.files[ plan ] += '\na note';
  await poll(w);
  await poll(w);
  const noted = [ ...w.ticketRuns ];
  titled(w, [ ...NEXT, [ 'x', 'FRM-1', 'the fix' ]]);
  await poll(w);
  await poll(w);
  expect([ noted, w.ticketRuns ]).toEqual([[], BOTH ]);
});

test('a card that ended with its plan finished comes back once the plan holds an open step', async ($, on) => {
  const w = pairWorld(on);
  titled(w, marked('x '));
  await start($);
  await poll(w);
  // the last tick and the end land between two polls
  titled(w, marked('xx'));
  await lane($, { act: 'end', id: kept(w)[ 0 ]?.id });
  const open = () => kept(w).filter((l) => !l.endedAt).length;
  await poll(w);
  const seen = [ open() ];
  titled(w, [ ...marked('xx'), [ ' ', 'FRM-2', 'three' ]]);
  const plan = Object.keys(w.steps)[ 0 ] ?? '';
  const [ one, two, three ] = w.steps[ plan ] as Record<string, unknown>[];
  w.steps[ plan ] = [ one, two, { ...three, held: true }];
  await poll(w);
  seen.push(open());
  w.steps[ plan ] = [ one, two, three ];
  w.files[ plan ] += '\n';
  await poll(w);
  await poll(w);
  expect([ ...seen, open(), w.ticketRuns ]).toEqual([ 0, 0, 1, BOTH ]);
});

test('a card ended with a step written since the last poll opens none again', async ($, on) => {
  const w = pairWorld(on);
  titled(w, marked('xx'));
  await start($);
  await poll(w);
  titled(w, marked('xx '));
  await lane($, { act: 'end', id: kept(w)[ 0 ]?.id });
  await poll(w);
  expect(kept(w).filter((l) => !l.endedAt)).toEqual([]);
});

test('a held next step moves no record, and a failed move is tried again after a minute', async ($, on) => {
  const w = pairWorld(on, { sixth: 'FRM-7' });
  await start($);
  await ticked(
    w,
    NEXT.map(([ , t, text ]) => [ ' ', t, text ]),
  );
  titled(w, NEXT);
  const plan = Object.keys(w.steps)[ 0 ] ?? '';
  const [ done, next ] = w.steps[ plan ] as Record<string, unknown>[];
  w.steps[ plan ] = [ done, { ...next, held: true }];
  await poll(w);
  await poll(w);
  const held = [ ...w.ticketRuns ];
  w.steps[ plan ] = [ done, next ];
  w.files[ plan ] += '\n';
  await poll(w);
  await poll(w);
  const once = [ ...w.ticketRuns ];
  await w.clock.advance(60_000);
  expect([ held, once, w.ticketRuns ]).toEqual([
    [],
    [ BOTH[ 0 ] ],
    [ BOTH[ 0 ], BOTH[ 0 ] ],
  ]);
});

for (const [ name, codie, held ] of [
  [ 'one held step', 'FRM-1', [ 'FRM-605' ]],
  [ 'two held chunks', 'FRM-1', [ 'FRM-605', 'FRM-607' ]],
  [ 'a held step without a ticket', 'FRM-1', [ '' ]],
  [ 'a held step, with a landed codie', '', [ 'FRM-605' ]],
] as [string, string, string[]][])
  test(`a lane plan moves the pair past ${ name } to the greenlit step below`, async ($, on) => {
    const w = pairWorld(on, { codie, sixth: codie });
    await start($);
    await ticked(w, NEXT);
    const plan = Object.keys(w.steps)[ 0 ] ?? '';
    const [ done, next ] = w.steps[ plan ] as Record<string, unknown>[];
    w.ticketRuns.length = 0;
    w.steps[ plan ] = [
      done,
      ...held.map((ticket) => ({ ...next, held: true, text: 'held', ticket })),
      { ...next, ticket: 'FRM-606' },
    ];
    w.files[ plan ] += '\n';
    await poll(w);
    await poll(w);
    expect(w.ticketRuns).toEqual([ `${ CODIE } FRM-606`, `${ PAIR_SIXTH } FRM-606` ]);
  });

const finishedCard = (over: Partial<KeptLane> = {}) =>
  shelf(
    keptLane({
      current:   2,
      items:     [ step('a', true), step('b', true) ],
      linkedIds: { codie: CODIE },
      members:   { codie: CODIE_NAME },
      ...over,
    }),
  );
const isEnded = (w: ReturnType<typeof world>) => Boolean(kept(w)[ 0 ]?.endedAt);

for (const [ name, alive, card, want ] of [
  [ 'ends once its members are gone for a minute', [], {}, true ],
  [ 'stays while its codie lives', [ CODIE ], {}, false ],
  [
    'stays while a sixth sense of its lane lives, linked or not',
    [ PAIR_SIXTH ],
    { plan: '~/.local/state/x/lanes/mods-lane-9/lane-plan.md' },
    false,
  ],
  [
    'with a step left stays, its members gone',
    [],
    { items: [ step('a', true), step('b') ] },
    false,
  ],
  [ 'that never had a member stays', [], { linkedIds: {}, members: {} }, false ],
] as [string, string[], Partial<KeptLane>, boolean][])
  test(`a finished glide card ${ name }`, async ($, on) => {
    const w = pairWorld(on, { alive, files: finishedCard(card) });
    titled(w, marked('xx'));
    await start($);
    await poll(w);
    const first = isEnded(w);
    await w.clock.advance(70_000);
    expect([ first, isEnded(w) ]).toEqual([ false, want ]);
  });

test('a finished glide card whose codie is back within the minute stays', async ($, on) => {
  const w = pairWorld(on, { alive: [ CODIE ], files: finishedCard() });
  const file = '/home/.claude/sessions/5001.json';
  const row = w.files[ file ] ?? '';
  await start($);
  delete w.files[ file ];
  await w.clock.advance(40_000);
  w.files[ file ] = row;
  await poll(w);
  delete w.files[ file ];
  await w.clock.advance(40_000);
  expect(isEnded(w)).toBe(false);
});
