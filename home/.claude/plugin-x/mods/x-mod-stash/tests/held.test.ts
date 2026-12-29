import {
  codiePeer,
  endTurn,
  EVEN,
  fromAppText,
  HELD,
  held,
  laneCard,
  LANES,
  logOf,
  MIN,
  noteOf,
  PID,
  ping,
  say,
  send,
  SID,
  start,
  stored,
  world,
} from './quiet-helpers.ts';
import { expect, test } from './shared-boot.ts';
import { recordOf, THREADS_FILE, threadsFile } from './threads.ts';

test("clio cd'd out of ~/frame/_clio still holds an untagged ping", async ($, on) => {
  const w = world(on, { cwd: '/home/frame/home/.claude/plugin-x/mods' });
  await start($);
  await ping($, 'step 2 landed');
  expect(w.queued).toEqual([]);
});

test('a session the registry names other than clio passes an untagged ping, even in her dir', async ($, on) => {
  const w = world(on, { name: '☕️ 🔧 codie: mods' });
  await start($);
  await ping($, 'step 2 landed');
  expect(w.queued).toHaveLength(1);
});

test("the held pings reach the store for clio's sessions row", async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'a');
  await ping($, 'b');
  expect(stored(w).map((p) => [ p.from, p.text ])).toEqual([
    [ '☕️ 🔧 codie: mods', 'a' ],
    [ '☕️ 🔧 codie: mods', 'b' ],
  ]);
});

// B1-4 of the FRM-703 hunt: the pings his prompt took were lost, and logged flushed, when a lower hook dropped it
test('a held ping his dropped prompt took joins his next one', async ($, on) => {
  let isDropped = true;
  const w = world(on, { dropSubmit: (t) => isDropped && t === 'next' });
  await start($);
  await ping($, 'step 2 landed');
  await say($, 'next');
  const kept = stored(w).length;
  isDropped = false;
  await say($, 'again');
  expect([ kept, held(w).join('\n') ]).toEqual([
    1,
    expect.stringContaining('step 2 landed'),
  ]);
});

/* the envelope */

test('a held list that does not save passes the ping, failed-open, nothing held', async ($, on) => {
  let isBroken = false;
  const w = world(on, {
    refuseSet: (key) => isBroken && key.startsWith('held:'),
  });
  await start($);
  isBroken = true;
  await ping($, 'step 2 landed');
  expect([ w.queued.length, logOf(w).map((l) => l.verdict) ]).toEqual([
    1,
    [ 'failed-open' ],
  ]);
});

test('a message whose hold did not save is never delivered again', async ($, on) => {
  let isBroken = false;
  const w = world(on, {
    refuseSet: (key) => isBroken && key.startsWith('held:'),
  });
  await start($);
  isBroken = true;
  await ping($, 'once only');
  isBroken = false;
  await say($, 'status?');
  expect(held(w)).toEqual([]);
});

test('a list that will not empty waits, and reaches the prompt after once', async ($, on) => {
  let isBroken = false;
  const w = world(on, {
    refuseSet: (key) => isBroken && key.startsWith('held:'),
  });
  await start($);
  await ping($, 'once only');
  isBroken = true;
  await say($, 'one');
  const during = held(w);
  isBroken = false;
  await endTurn($);
  await say($, 'two');
  const reached = held(w).join('\n');
  await endTurn($);
  await say($, 'three');
  expect([ during, reached.includes('once only'), held(w) ]).toEqual([
    [],
    true,
    [],
  ]);
});

// FRM-816: a read that failed read as an empty list, and the next save wrote it over the held messages
const THREE = [ 'one', 'two', 'three' ];
const MEMBER_NAME = '☕️ 🔧 codie: mods';
const seeded = () =>
  THREE.map((text, i) => ({ at: i + 1, from: MEMBER_NAME, tag: 'none', text }));
const entries = () =>
  seeded().map((m) => ({ ...m, id: m.text, isQuiet: true }));
const STORES = [
  [ HELD, () => ({ messages: entries() }), [ ...THREE, 'four' ]],
  [ 'held:🦉clio', () => ({ messages: entries() }), [ ...THREE, 'four' ]],
  // a steer's own block stands behind quiet comms' in a prompt
  [ 'steer-held:🦉clio', () => ({ steers: seeded() }), [ 'four', ...THREE ]],
  [ `quiet-held:${ SID }`, seeded, [ ...THREE, 'four' ]],
] as const;
const textsOf = (w: ReturnType<typeof world>) =>
  (w.contexts.at(-1) ?? [])
    .join('\n')
    .match(/(?<=: )(?:one|two|three|four)(?=\n|$)/g);

for (const [ key, list, inOrder ] of STORES)
  // a hold reads the store twice: its own share, then the whole list it saves over
  for (const nth of [ 1, 2 ])
    test(`failed read ${ nth } of ${ key.split(':')[ 0 ] }:${ key === HELD ? '<sid>' : '<older>' } loses none of its messages`, async ($, on) => {
      let left = 0;
      const w = world(on, { refuseGet: (k) => k === key && left-- === 1 });
      await start($);
      w.store.set(key, list());
      left = nth;
      await ping($, 'four');
      await say($, 'next');
      const first = textsOf(w);
      await endTurn($);
      await say($, 'again');
      expect([ first, textsOf(w), w.queued ]).toEqual([ inOrder, null, []]);
    });

test('a held list that never reads lets his prompt out as typed, and nothing is written', async ($, on) => {
  let isBroken = false;
  const w = world(on, { refuseGet: (k) => isBroken && k.includes('held:') });
  await start($);
  w.store.set(HELD, { messages: entries() });
  isBroken = true;
  await ping($, 'four');
  await say($, 'next');
  const during = [
    w.submitted.at(-1),
    (w.contexts.at(-1)?.length ?? 0) > 0,
    textsOf(w),
    w.queued.length,
  ];
  expect([ during, stored(w).map((m) => m.text) ]).toEqual([
    [ 'next', true, null, 1 ],
    THREE,
  ]);
});

for (const [ how, tries ] of [
  [ 'once', 1 ],
  [ 'every time', 99 ],
] as const)
  test(`a dropped prompt's messages outlive a give-back whose save fails ${ how }`, async ($, on) => {
    let left = 0;
    const w = world(on, {
      dropSubmit: (t) => {
        if (t !== 'next') return false;
        left = tries;

        return true;
      },
      refuseSet: (key) => key === HELD && left-- > 0,
    });
    await start($);
    await ping($, 'one');
    await say($, 'next');
    left = 0;
    const isTold = w.logged.some(
      (l) => l.includes('did not take back') && l.includes(MEMBER_NAME),
    );
    await ping($, 'two');
    const kept = stored(w).map((m) => m.text);
    await say($, 'again');
    const first = textsOf(w);
    await endTurn($);
    await say($, 'later');
    expect([ isTold, kept, first, textsOf(w) ]).toEqual([
      how === 'every time',
      [ 'one', 'two' ],
      [ 'one', 'two' ],
      null,
    ]);
  });

/* the late push (FRM-727): a riding line waits like an untagged one, and past its wait it is pushed once instead of appended hidden */
const NOTE_HEAD = 'held member ping';

// a [done] held while its kind is off, then switched back on: a held line of a riding kind
async function heldDone(
  w: ReturnType<typeof world>,
  $: Parameters<typeof start>[ 0 ],
) {
  w.store.set('quiet-done', false);
  await start($);
  await ping($, '[done] FRM-1 landed');
  await ping($, 'step 2 landed');
  w.store.set('quiet-done', true);
}

// FRM-727 B: a middle [done] past its old wait pushes nothing; it joins her next turn with the rest
test('a middle [done] past its old wait while clio is idle starts no turn: the hidden row takes it', async ($, on) => {
  const w = world(on);
  await heldDone(w, $);
  await w.clock.advance(11 * MIN);
  expect([
    w.submitted,
    w.appended.filter((a) => /FRM-1 landed[\s\S]*step 2 landed/.test(a)).length,
    stored(w),
  ]).toEqual([[], 1, []]);
});

test('a line that needs clio past its 2 min pushes the whole held list once: a turn, no hidden row', async ($, on) => {
  const w = world(on);
  await heldDone(w, $);
  await ping($, '[progress] dima wants you to know the vm is down');
  await w.clock.advance(3 * MIN);
  const flushed = logOf(w).filter((l) => l.verdict === 'flushed');
  expect([
    w.submitted.filter((s) => s.includes(NOTE_HEAD)),
    w.appended,
    stored(w),
    flushed.map((l) => [ l.tag, l.why, l.startedTurn ]),
  ]).toEqual([
    [
      expect.stringMatching(
        /FRM-1 landed[\s\S]*step 2 landed[\s\S]*vm is down/,
      ),
    ],
    [],
    [],
    [
      [ 'progress', 'late', true ],
      [ 'done', undefined, false ],
      [ 'none', undefined, false ],
    ],
  ]);
});

test('the hidden row never takes a riding line short of its own wait; it pushes at its own', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, 'step 2 landed');
  await w.clock.advance(9 * MIN);
  await ping($, '[answer] the cap is per chunk, or per slice?');
  await w.clock.advance(MIN + 1_000);
  const atTen = [
    w.appended.filter((a) => a.includes('step 2 landed')).length,
    stored(w).map((m) => m.text),
  ];
  await w.clock.advance(MIN);
  expect([
    atTen,
    w.submitted.filter((s) => s.includes('[answer] the cap')).length,
    w.appended.some((a) => a.includes('[answer]')),
  ]).toEqual([[ 1, [ '[answer] the cap is per chunk, or per slice?' ]], 1, false ]);
});

test('before its wait a riding line goes nowhere', async ($, on) => {
  const w = world(on);
  await heldDone(w, $);
  await w.clock.advance(9 * MIN);
  expect([ w.submitted, w.appended, stored(w).length ]).toEqual([[], [], 2 ]);
});

test("a switched-off kind's line never pushes: it lands in the hidden row", async ($, on) => {
  const w = world(on);
  w.store.set('quiet-done', false);
  await start($);
  await ping($, '[done] FRM-1 landed');
  await w.clock.advance(11 * MIN);
  expect([ w.submitted, w.appended.length ]).toEqual([[], 1 ]);
});

test('a refused late push is not tried again: the hidden row takes it', async ($, on) => {
  const w = world(on, { dropSubmit: (text) => text.includes(NOTE_HEAD) });
  await heldDone(w, $);
  await ping($, '[progress] dima wants you to know the vm is down');
  await w.clock.advance(13 * MIN);
  expect([
    w.submitted.filter((s) => s.includes(NOTE_HEAD)).length,
    w.appended.filter((a) => a.includes(NOTE_HEAD)).length,
    stored(w),
  ]).toEqual([ 1, 1, []]);
});

test('an [answer] and a [progress] are held, and join her next turn named by their kinds', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, '[answer] the cap is per chunk');
  await ping($, '[progress] slice B landed');
  await say($, 'next');
  expect([ w.queued, held(w).join('\n') ]).toEqual([
    [],
    expect.stringMatching(
      /\(answer\): \[answer\][\s\S]*\(progress\): \[progress\]/,
    ),
  ]);
});

// FRM-748: a late flush pushes only a line that needs clio; the comms run's 13 late wakes were mostly status lines. an
// [answer] asking nothing and a parked [done] never push; a [progress] pushes, late, at 30 min (clio's call on round 2)
// FRM-727 B: a [progress] no longer pushes at 30 min (b135415c retired)
test('an [answer] asking nothing, a parked [done] and a [progress] take the hidden row and never push', async ($, on) => {
  const w = world(on);
  w.store.set('quiet-done', false);
  await start($);
  await ping($, '[done] slice 2 landed; parked until your greenlight');
  await ping($, '[progress] slice B landed');
  await ping($, '[answer] the cap is per chunk');
  w.store.set('quiet-done', true);
  await w.clock.advance(11 * MIN);
  const atEleven = [
    w.submitted.filter((s) => s.includes(NOTE_HEAD)).length,
    w.appended,
  ];
  await w.clock.advance(20 * MIN);
  expect([ atEleven, w.submitted.filter((s) => s.includes(NOTE_HEAD)) ]).toEqual([
    [ 0, [ expect.stringMatching(/parked[\s\S]*slice B landed[\s\S]*the cap/) ]],
    [],
  ]);
});

test('an [answer] asking back is pushed past 2 min, the [progress] before it riding along', async ($, on) => {
  const w = world(on);
  await start($);
  await ping($, '[progress] slice B landed');
  await w.clock.advance(3 * MIN);
  const atThree = w.submitted.length;
  await ping($, '[answer] the cap is per chunk; per slice too?');
  await w.clock.advance(3 * MIN);
  expect([
    atThree,
    w.submitted.filter((s) => s.includes(NOTE_HEAD)),
    w.appended,
  ]).toEqual([
    0,
    [
      expect.stringMatching(
        /\[progress\] slice B landed[\s\S]*\[answer\] the cap/,
      ),
    ],
    [],
  ]);
  expect(
    logOf(w)
      .filter((l) => l.verdict === 'held')
      .map((l) => l.needsHer ?? false),
  ).toEqual([ false, true ]);
});

test('a refused late push keeps the push of a riding line not due yet', async ($, on) => {
  const w = world(on, { dropSubmit: (text) => text.includes(NOTE_HEAD) });
  await start($);
  await ping($, '[progress] crow: his question waits');
  await w.clock.advance(90_000);
  await ping($, '[answer] the cap is per chunk?');
  await w.clock.advance(31_000);
  const marks = (
    w.store.get(HELD) as { messages: { isPushed?: true; text: string }[] }
  ).messages.map((m) => [ m.text.slice(0, 10), m.isPushed ?? false ]);
  expect(marks).toEqual([
    [ '[progress]', true ],
    [ '[answer] t', false ],
  ]);
  // hang-heal reads both marks off the log: which held line waits on her, and which push failed
  const log = logOf(w);
  expect(log.map((l) => [ l.verdict, l.needsHer ?? false ])).toEqual([
    [ 'held', true ],
    [ 'held', true ],
    [ 'push-failed', false ],
  ]);
  expect(log[ 2 ]?.heldAt).toBe(log[ 0 ]?.at);
});

/* the middle done (FRM-727): a lane codie's bare [done] waits while its chunk has build steps left; «final», or any other
sender, pushes */

const SENSE = {
  hostSessionId: 'local_sense',
  name:          '⚡ 🔎 sixth sense: mods',
  pid:           72,
  sessionId:     'sense-sid',
};
const WING = {
  hostSessionId: 'local_wing',
  name:          '🦉🪽 clio: wing 2',
  pid:           73,
  sessionId:     'wing-sid',
};
const DESIGNER = {
  hostSessionId: 'local_designer',
  name:          '🎨 designer: speak',
  pid:           74,
  sessionId:     'designer-sid',
};
const CODIE = codiePeer.name;
// slice A done, slice B on, the close last; the next chunk's ticket after it
const laneAt = (current: number, isBuilt = false) => ({
  [ LANES ]: JSON.stringify({
    lanes: [
      laneCard({
        current,
        items: [
          { isDone: true, text: 'A', ticket: 'FRM-1' },
          { isDone: isBuilt, text: 'B', ticket: 'FRM-1' },
          {
            isDone: false,
            text:   'reviewed and closed',
            ticket: 'FRM-1',
          },
          { isDone: false, text: 'A', ticket: 'FRM-2' },
        ],
        members: { codie: CODIE, 'sixth-sense': SENSE.name },
      }),
    ],
  }),
});

for (const [ why, body, from, files, isPushing ] of [
  [
    "a lane codie's bare [done] with a build step left is held",
    '[done] slice A landed',
    CODIE,
    laneAt(1),
    false,
  ],
  [
    "a lane codie's bare [done] with only the close left pushes",
    '[done] slice B landed',
    CODIE,
    laneAt(2, true),
    true,
  ],
  [
    'a [done] naming final pushes',
    '[done] FRM-1 final: clean on main',
    CODIE,
    laneAt(1),
    true,
  ],
  [
    "a lane's sixth sense's [done] pushes",
    '[done] FRM-1 is clean',
    SENSE.name,
    laneAt(1),
    true,
  ],
  [
    "a wing's bare [done] pushes",
    '[done] the sweep is in',
    WING.name,
    laneAt(1),
    true,
  ],
  [
    "a designer's bare [done] pushes",
    '[done] three takes on the canvas',
    DESIGNER.name,
    laneAt(1),
    true,
  ],
  [
    'a «final» in a code span is no final',
    '[done] slice A, `final` next',
    CODIE,
    laneAt(1),
    false,
  ],
] as const)
  test(`${ why }, and the quiet log keeps its tag`, async ($, on) => {
    const w = world(on, {
      files,
      peers: [ codiePeer, SENSE, WING, DESIGNER ],
    });
    await start($);
    await ping($, body, from);
    expect([ w.queued.length, logOf(w).map((l) => [ l.tag, l.verdict ]) ]).toEqual([
      isPushing ? 1 : 0,
      [[ 'done', isPushing ? 'passed' : 'held' ]],
    ]);
  });

// FRM-748: a [done] whose sender already has an ask on dima's deck needs nothing of clio: it rides her next prompt and never
// pushes, late or at once; a «final» one still pushes (the comms run's #73, #76, #86, #137, #139)
// the ask published a minute before the [done], unless `at` says otherwise
const onDeck = (
  w: ReturnType<typeof world>,
  mark?: string,
  sid = DESIGNER.sessionId,
  at = EVEN - MIN,
) =>
  w.store.set(`asks:${ sid }`, {
    asks:  [ 'look: FRM-591 round four' ],
    at,
    items: [
      {
        id:   'o1',
        text: 'look: FRM-591 round four',
        ...(mark ? { mark } : {}),
      },
    ],
    label: 'designer',
  });

test("a [done] whose next step sits on dima's deck rides, and its late flush pushes nothing", async ($, on) => {
  const w = world(on, { peers: [ codiePeer, DESIGNER ] });
  onDeck(w);
  await start($);
  await ping($, '[done] FRM-591 round four is on the canvas', DESIGNER.name);
  await w.clock.advance(11 * MIN);
  expect([
    w.queued.length,
    w.submitted.filter((s) => s.includes(NOTE_HEAD)),
    w.appended.filter((a) => a.includes('round four')).length,
  ]).toEqual([ 0, [], 1 ]);
});

for (const [ why, body, mark ] of [
  [
    'a final [done] pushes beside an open ask',
    '[done] FRM-591 final: round four',
    undefined,
  ],
  [
    'a [done] pushes once dima ticked the ask',
    '[done] FRM-591 round four',
    'tick',
  ],
  [
    'a [done] asking clio pushes beside an open ask',
    '[done] FRM-591 round four; land it now or after the siesta?',
    undefined,
  ],
  [
    'a [done] beside an ask on another ticket pushes',
    '[done] FRM-592 dock icons redrawn',
    undefined,
  ],
  [
    'a [done] naming no ticket pushes beside an open ask',
    '[done] the dock icons are redrawn',
    undefined,
  ],
  [
    'a [done] beside an ask published long before it pushes',
    '[done] FRM-591 dock icons redrawn',
    'old',
  ],
] as const)
  test(why, async ($, on) => {
    const w = world(on, { peers: [ codiePeer, DESIGNER ] });
    if (mark === 'old') onDeck(w, undefined, undefined, EVEN - 40 * MIN);
    else onDeck(w, mark);
    await start($);
    await ping($, body, DESIGNER.name);
    expect(w.queued.length).toBe(1);
  });

test("a lane's sixth sense's [done] pushes beside an open ask of its own", async ($, on) => {
  const w = world(on, {
    files: laneAt(1),
    peers: [ codiePeer, SENSE, WING, DESIGNER ],
  });
  onDeck(w, undefined, SENSE.sessionId);
  await start($);
  await ping($, '[done] FRM-591 is clean', SENSE.name);
  expect(w.queued.length).toBe(1);
});

/* the still lane (FRM-729:W19–W22) */
// FRM-729:W19–W22, 15 and 17 Dec: a lane stalled when every member sat parked and the ping that moved it was held in its
// parked receiver, an [answer] or an untagged line; the quiet wait appended it hidden and started no turn
const LANE_CODIE = '⚡ 🔧 herdr | FRM-591';
const LANE_SENSE = '⚡ 🔎 herdr | FRM-591';
const LANE_TILDE = '🪼 tilde';
const lanePeer = (name: string, pid: number, status = 'idle') => ({
  name,
  pid,
  sessionId: `${ pid }-sid`,
  status,
});
const laneFiles = {
  [ LANES ]: JSON.stringify({
    lanes: [
      laneCard({
        members: { codie: LANE_CODIE, 'sixth-sense': LANE_SENSE },
      }),
    ],
  }),
};
// tilde's own session, its lane's two members beside it
const atTilde = (on: Parameters<typeof world>[ 0 ], codieStatus = 'idle') =>
  world(on, {
    files: { ...laneFiles },
    name:  LANE_TILDE,
    peers: [
      lanePeer(LANE_CODIE, 901, codieStatus),
      lanePeer(LANE_SENSE, 902),
      lanePeer('🦉 clio', 904),
    ],
  });
// main clio, tilde and the lane's members parked
const atClio = (on: Parameters<typeof world>[ 0 ]) =>
  world(on, {
    files: { ...laneFiles },
    peers: [
      lanePeer(LANE_CODIE, 901),
      lanePeer(LANE_SENSE, 902),
      lanePeer(LANE_TILDE, 903),
    ],
  });
const turnsOf = (w: ReturnType<typeof world>) =>
  w.queued.length + w.submitted.length;

test('every member parked: a held [answer] wakes tilde past the quiet wait', async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping($, '[answer] the probe window is free now', LANE_SENSE);
  const atOnce = turnsOf(w);
  await w.clock.advance(11 * MIN);
  expect([ atOnce, turnsOf(w), stored(w) ]).toEqual([ 0, 1, []]);
});

// FRM-727: the short wait only makes a line earlier, so a push it lost leaves the parked lane's net its own
test('every member parked: a line whose short push was dropped is pushed again past the quiet wait, once', async ($, on) => {
  const w = world(on, {
    dropSubmit: (text) => text.includes(NOTE_HEAD),
    files:      { ...laneFiles },
    name:       LANE_TILDE,
    peers:      [ lanePeer(LANE_CODIE, 901), lanePeer(LANE_SENSE, 902) ],
  });
  await start($);
  await ping($, '[progress] slice B needs your seal', LANE_SENSE);
  await w.clock.advance(5 * MIN);
  const short = turnsOf(w);
  await w.clock.advance(20 * MIN);
  expect([ short, turnsOf(w), stored(w) ]).toEqual([ 1, 2, []]);
});

test("a sixth sense's verdict tagged [answer] wakes a parked tilde at once", async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping(
    $,
    '[answer] FRM-591 slice K round 2 on fb5ac5a5: clean so far, only the live leap left',
    LANE_SENSE,
  );
  expect([ w.queued.length, stored(w) ]).toEqual([ 1, []]);
});

// FRM-727:W4: a member's question to its coordinator pushes whatever its tag (codie's 15:55 [answer] sat held at tilde)
test('a member asking a parked tilde a question in an [answer] wakes it at once', async ($, on) => {
  const w = world(on, {
    files: {
      ...laneFiles,
      [ THREADS_FILE ]: threadsFile([
        { pid: PID, sessionId: SID, ...recordOf(LANE_TILDE) },
        { coordinator: 'tilde', pid: 901, sessionId: '901-sid' },
      ]),
    },
    name:  LANE_TILDE,
    peers: [ lanePeer(LANE_CODIE, 901), lanePeer(LANE_SENSE, 902) ],
  });
  await start($);
  await ping($, '[answer] slice C is built; B first, or C?', LANE_CODIE);
  expect([ w.queued.length, stored(w) ]).toEqual([ 1, []]);
});

test('a question from a thread on no lane of the receiver rides', async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping($, 'the board moved; is that yours?', '🐦‍⬛ crow');
  expect([ w.queued.length, stored(w).length ]).toEqual([ 0, 1 ]);
});

test("tilde's summon ask wakes a parked clio at once", async ($, on) => {
  const w = atClio(on);
  await start($);
  await ping(
    $,
    'tilde: FRM-591 slice K round-1 final is in, please summon the sixth sense',
    LANE_TILDE,
  );
  expect([ w.queued.length, stored(w) ]).toEqual([ 1, []]);
});

test('a [progress] rides while codie works: no wake past the wait', async ($, on) => {
  const busy = atTilde(on, 'busy');
  await start($);
  await ping($, '[progress] slice B: the tests run', LANE_CODIE);
  await busy.clock.advance(11 * MIN);
  expect(turnsOf(busy)).toBe(0);
});

test('a [progress] held with every member parked wakes tilde past the wait', async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping($, '[progress] slice B: the tests run', LANE_CODIE);
  await w.clock.advance(11 * MIN);
  expect(turnsOf(w)).toBe(1);
});

test("tilde: a [done], then clio's ack: one wake over 10 minutes", async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping($, '[done] FRM-591 slice K, final: fb5ac5a5 pushed', LANE_CODIE);
  await ping($, 'ok, noted', '🦉 clio');
  await w.clock.advance(10 * MIN);
  expect(turnsOf(w)).toBe(1);
});

test("clio: tilde's close ask, then its thanks: one wake over 10 minutes", async ($, on) => {
  const w = atClio(on);
  await start($);
  await ping($, 'tilde: FRM-591 is ready to close', LANE_TILDE);
  await ping($, 'tilde: thanks', LANE_TILDE);
  await w.clock.advance(10 * MIN);
  expect(turnsOf(w)).toBe(1);
});

test('a member [ask] to a parked tilde starts its turn at once', async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping($, '[ask] lane-plan ready to greenlight', LANE_SENSE);
  expect(w.queued).toHaveLength(1);
});

test("clio's go that opens with «ok» still wakes a parked tilde at once", async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping($, 'ok, go ahead with slice C', '🦉 clio');
  expect(w.queued).toHaveLength(1);
});

for (const go of [ 'yes', 'yes, do it', 'clio: yes', 'sure, on it' ])
  test(`clio's «${ go }» answering tilde wakes it at once`, async ($, on) => {
    const w = atTilde(on);
    await start($);
    await ping($, go, '🦉 clio');
    expect(w.queued).toHaveLength(1);
  });

for (const verdict of [
  'verdict: clean\nhead: ab902b1b (verify tree)',
  'K riders on f39e6d0e: clean so far',
])
  test(`a verdict in the sixth sense's own shape wakes a parked tilde at once: ${ verdict.slice(0, 20) }`, async ($, on) => {
    const w = atTilde(on);
    await start($);
    await ping($, verdict, LANE_SENSE);
    expect(w.queued).toHaveLength(1);
  });

for (const ask of [
  'tilde: summon the sixth sense now',
  'tilde: the lane is done, close it',
])
  test(`tilde's imperative «${ ask.slice(7, 27) }» wakes a parked clio at once`, async ($, on) => {
    const w = atClio(on);
    await start($);
    await ping($, ask, LANE_TILDE);
    expect(w.queued).toHaveLength(1);
  });

test('a verdict with its sha in a code span wakes a parked tilde at once', async ($, on) => {
  const w = atTilde(on);
  await start($);
  await ping($, '[answer] round 3 on `c7de955b`: clean', LANE_SENSE);
  expect(w.queued).toHaveLength(1);
});

test("tilde's line naming «close» with no ask in it waits at clio", async ($, on) => {
  const w = atClio(on);
  await start($);
  await ping($, '[progress] codie is close to clean on slice B', LANE_TILDE);
  expect(w.queued).toHaveLength(0);
});

test("a tilde-run member's verdict reaching main clio waits: tilde moves the lane", async ($, on) => {
  const w = world(on, {
    files: {
      ...laneFiles,
      [ THREADS_FILE ]: threadsFile([
        {
          pid:       4242,
          sessionId: 'q1q1q1q1-clio',
          ...recordOf('🦉 clio'),
        },
        { coordinator: 'tilde', pid: 902, sessionId: '902-sid' },
        { pid: 903, sessionId: '903-sid', ...recordOf(LANE_TILDE) },
      ]),
    },
    peers: [
      lanePeer(LANE_CODIE, 901, 'busy'),
      lanePeer(LANE_SENSE, 902),
      lanePeer(LANE_TILDE, 903),
    ],
  });
  await start($);
  await ping($, '[answer] round 2 on fb5ac5a5: clean', LANE_SENSE);
  expect(w.queued).toHaveLength(0);
});

// FRM-729:W28, 17 Dec: tilde's «FRM-753 is clean» waited 41 min at an idle clio. a line wakes the clio that leads its
// teller; a tilde-run member's is a copy, and a thread on no running card tells her nothing she waits for
const LANDED = 'FRM-753 is on main';

for (const [ who, from, line, coordinator, verdict ] of [
  [ 'tilde', LANE_TILDE, 'FRM-753 is clean on 788e1dac', undefined, 'wakes' ],
  [ "clio's own codie", LANE_CODIE, LANDED, undefined, 'wakes' ],
  // the app's note of a turn end quotes what was told to dima, never her
  [
    'a turn-end report',
    LANE_CODIE,
    noteOf(LANE_CODIE, LANDED),
    undefined,
    'waits',
  ],
  [ "tilde's codie", LANE_CODIE, LANDED, 'tilde', 'waits' ],
  [ 'crow', '🐦‍⬛ crow', LANDED, undefined, 'waits' ],
  [
    'tilde, by [progress]',
    LANE_TILDE,
    '[progress] FRM-753 is on main',
    undefined,
    'waits',
  ],
] as const)
  test(`a landing told by ${ who } ${ verdict } a parked clio`, async ($, on) => {
    const w = world(on, {
      files: {
        ...laneFiles,
        [ THREADS_FILE ]: threadsFile([
          { pid: PID, sessionId: SID, ...recordOf('🦉 clio') },
          {
            ...(coordinator ? { coordinator } : {}),
            pid:       901,
            role:      'codie',
            sessionId: '901-sid',
          },
          { pid: 903, sessionId: '903-sid', ...recordOf(LANE_TILDE) },
          { pid: 905, sessionId: '905-sid', ...recordOf('🐦‍⬛ crow') },
        ]),
      },
      peers: [
        lanePeer(LANE_CODIE, 901),
        lanePeer(LANE_SENSE, 902),
        lanePeer(LANE_TILDE, 903),
        lanePeer('🐦‍⬛ crow', 905),
      ],
    });
    await start($);
    const isReport = line.startsWith('<system-reminder>');
    const note = isReport ? await fromAppText($, line) : undefined;
    if (!isReport) await ping($, line, from);
    const isWaiting = note ? note.drop !== undefined : !w.queued.length;
    expect(isWaiting ? 'waits' : 'wakes').toBe(verdict);
  });

// FRM-727:W3: the sender's line is the gate's own rule asked of the receiver's record: a verdict that woke tilde read
// «held», a question off every running card that waited read «pushed»
for (const [ line, card, verdict ] of [
  [ '[answer] round 3 on `c7de955b`: clean', {}, 'pushed' ],
  [ '[answer] slice C is built; B first, or C?', {}, 'pushed' ],
  [ '[answer] slice C is built; B first, or C?', { endedAt: EVEN }, 'held' ],
] as const)
  test(`a member whose lane ${ 'endedAt' in card ? 'ended' : 'runs' } reads «${ verdict }» of «${ line }»`, async ($, on) => {
    world(on, {
      files: {
        [ LANES ]: JSON.stringify({
          lanes: [
            laneCard({
              ...card,
              members: { codie: LANE_CODIE, 'sixth-sense': LANE_SENSE },
            }),
          ],
        }),
        [ THREADS_FILE ]: threadsFile([
          {
            coordinator: 'tilde',
            pid:         PID,
            sessionId:   SID,
            ...recordOf(LANE_SENSE),
          },
          { pid: 903, sessionId: '903-sid', ...recordOf(LANE_TILDE) },
        ]),
      },
      name:  LANE_SENSE,
      peers: [ lanePeer(LANE_CODIE, 901), lanePeer(LANE_TILDE, 903) ],
    });
    await start($);
    const r = await send($, LANE_TILDE, line);
    expect(r.context?.map((c) => c.split(':')[ 0 ])).toContain(verdict);
  });

for (const [ line, verdict ] of [
  [ 'FRM-753 is clean on 788e1dac', 'pushed' ],
  [ 'FRM-753 is not clean yet', 'held' ],
] as const)
  test(`tilde reads «${ verdict }» of «${ line }» sent to her clio`, async ($, on) => {
    world(on, {
      files: {
        ...laneFiles,
        [ THREADS_FILE ]: threadsFile([
          { pid: PID, sessionId: SID, ...recordOf(LANE_TILDE) },
          { pid: 904, sessionId: '904-sid', ...recordOf('🦉 clio') },
        ]),
      },
      name:  LANE_TILDE,
      peers: [ lanePeer(LANE_CODIE, 901), lanePeer('🦉 clio', 904) ],
    });
    await start($);
    const r = await send($, '🦉 clio', line);
    expect(r.context?.map((c) => c.split(':')[ 0 ])).toContain(verdict);
  });
