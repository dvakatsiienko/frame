import { RETURN_TELLS } from '../hooks/keep-warm.ts';
import { CATCH_UP_HEAD } from '../hooks/prompt-notes.ts';
import { hostStore } from './fake-host.ts';
import {
  A,
  endTurn,
  JOINS,
  row,
  say,
  session,
  step,
  TOOL,
} from './herdr-world.ts';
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

for (const surface of [ 'terminal', 'desktop' ] as const) {
  test(`the button flips afk on ${ surface }`, async ($, on) => {
    mock.clock(on);
    mock.store(on);
    on('session.start', (_$, e) => ({ cwd: e.cwd }));
    on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
    await $.session.start({ cwd: '/tmp', isInteractive: true, surface });
    const ui = await $.ui.mount({
      component: 'AbovePrompt',
      plugin:    'x-mod-stash',
      props,
      surface,
    });
    // one icon either way; the secondary chip is the state
    const before = (await ui.find({ key: 'afk' }))?.props.variant;
    await ui.press({ key: 'afk' });
    const after = (await ui.find({ key: 'afk' }))?.props.variant;
    expect([ before, after ]).toEqual([ undefined, 'secondary' ]);
  });
}

test('the button flips what the store holds, even when another session flipped it since the last poll', async ($, on) => {
  mock.clock(on);
  const store = new Map<string, unknown>();
  hostStore(on, store);
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  const ui = await $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props,
    surface:   'terminal',
  });
  store.set('afk', { at: 0, on: true });
  await ui.press({ key: 'afk' });
  expect((store.get('afk') as { on?: boolean }).on).toBe(false);
});

test('every prompt carries the local clock', async ($, on) => {
  mock.clock(on, { now: new Date(2026, 9, 7, 14, 5).getTime() });
  mock.store(on);
  const seen: (readonly string[] | undefined)[] = [];
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('prompt.submit', (_$, e) => {
    seen.push(e.context);

    return { text: e.text };
  });
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  await $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'hi',
    wait:   false,
  });
  const offset = -new Date(2026, 9, 7, 14, 5).getTimezoneOffset() / 60;
  expect(seen[ 0 ]).toContainEqual(
    `now 14:05 UTC${ offset >= 0 ? '+' : '' }${ offset }`,
  );
});

test('a prompt carries the away note only while afk is on', async ($, on) => {
  const clock = mock.clock(on);
  mock.store(on);
  const seen: (readonly string[] | undefined)[] = [];
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('prompt.submit', (_$, e) => {
    seen.push(e.context);

    return { text: e.text };
  });
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  const ui = await $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props,
    surface:   'terminal',
  });
  await $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'hi',
    wait:   false,
  });
  await ui.press({ key: 'afk' });
  // in effect once its 30 s quiet grace passes (FRM-751:W5)
  await clock.advance(31_000);
  // from his phone: a line typed at the mac once afk is in effect ends it (FRM-751)
  await $.prompt.submit({
    origin: { kind: 'bridge' } as never,
    text:   'hi again',
    wait:   false,
  });
  expect(seen[ 0 ] ?? []).not.toContainEqual(expect.stringContaining('afk'));
  expect(seen[ 1 ]).toContainEqual(
    expect.stringMatching(
      /^dima is afk since \d\d:\d\d: run on your own\. anything that waits only on his hands .*\(a real-pointer click, a probe, a clean landing that restarts his chats, a pick with a clear default\) is yours: do it, log it with its undo\. a look or a design call never holds a merge or a lane: .* still waiting for him: .*a deletion.* his own words, rules and guards, .* send no ping\.$/,
    ),
  );
});

// FRM-747: a member's turn comes from clio's SendMessage, never his typing; it carries the same line
test("a member's turn a peer message starts carries the AFK line, and none while AFK is off", async ($, on) => {
  const clock = mock.clock(on);
  mock.store(on);
  const seen: (readonly string[] | undefined)[] = [];
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('prompt.submit', (_$, e) => {
    seen.push(e.context);

    return { text: e.text };
  });
  on('turn.complete', () => ({ text: '' }));
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  const ui = await $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props,
    surface:   'terminal',
  });
  const peer = (text: string) =>
    $.prompt.submit({
      origin: { kind: 'peer' } as never,
      text,
      wait:   false,
    });
  const end = () =>
    $.turn.complete({
      answer:     '',
      durationMs: 1,
      isAborted:  false,
      reason:     'answer',
      turnId:     't',
    });
  await peer('[ask] step 1?');
  await end();
  await ui.press({ key: 'afk' });
  // in effect once its 30 s quiet grace passes (FRM-751:W5)
  await clock.advance(31_000);
  await peer('🟢 go');
  const afk = (c: readonly string[] | undefined) =>
    (c ?? []).filter((l) => l.startsWith('dima is afk'));
  expect([ afk(seen[ 0 ]), afk(seen[ 1 ]) ]).toEqual([
    [],
    [
      expect.stringMatching(
        /^dima is afk since \d\d:\d\d: run on your own\. .*a real-pointer click.* send no ping\.$/,
      ),
    ],
  ]);
});

test('an AFK pressed on an earlier day names its date in the line', async ($, on) => {
  const clock = mock.clock(on);
  const entries: Record<string, unknown> = {};
  hostStore(on, entries);
  const seen: (readonly string[] | undefined)[] = [];
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('prompt.submit', (_$, e) => {
    seen.push(e.context);

    return { text: e.text };
  });
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  entries.afk = { at: clock.now() - 30 * 60 * 60 * 1000, on: true };
  // from his phone: a typed prompt at the mac would end the afk (FRM-751)
  await $.prompt.submit({
    origin: { kind: 'bridge' } as never,
    text:   'still away?',
    wait:   false,
  });
  expect((seen[ 0 ] ?? []).filter((l) => l.startsWith('dima is afk'))).toEqual([
    expect.stringMatching(/^dima is afk since [A-Z][a-z]{2} \d\d \d\d:\d\d: /),
  ]);
});

test('an afk flip mid-turn reaches the next tool call once', async ($, on) => {
  const clock = mock.clock(on);
  mock.store(on);
  on('session.start', (_$, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}));
  on('prompt.submit', (_$, e) => ({ text: e.text }));
  on('tool.call', () => ({ result: {}, text: 'done' }));
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  const ui = await $.ui.mount({
    component: 'AbovePrompt',
    plugin:    'x-mod-stash',
    props,
    surface:   'terminal',
  });
  await $.prompt.submit({
    origin: { kind: 'composer' },
    text:   'go',
    wait:   false,
  });
  await ui.press({ key: 'afk' });
  // in effect once its 30 s quiet grace passes (FRM-751:W5)
  await clock.advance(31_000);
  const bash = () => $.tool.call({ command: 'ls', tool: 'Bash' });
  expect((await bash()).context).toContainEqual(
    expect.stringMatching(
      /^dima is afk since \d\d:\d\d: run on your own\. .* send no ping\.$/,
    ),
  );
  expect((await bash()).context ?? []).toHaveLength(0);
});

// FRM-751: 💨 takes effect after a quiet grace (default 30 s, herdr's «AFK grace» row); each line he types inside it
// starts it again; once in effect, his next typed line switches it off
type World = Awaited<ReturnType<typeof session>>;
type By = 'clock' | 'hand';
const afkOn = (s: World, by: By = 'hand') => {
  s.store.set('afk', { at: s.clock.now(), by, on: true });
};
// 🔥 on, its ping 2 min after the turn: his 50 of them cost a poll every 4 s of mock time
const pingSoon = (s: World) => {
  s.store.set('hot-minutes', 2);
  s.store.set(`hot:${ A }`, { at: s.clock.now(), on: true });
};
const isAfk = (s: World) => (s.store.get('afk') as { on?: boolean }).on;
const lines = (s: World, at: number) =>
  (s.contexts[ at ] ?? []).filter((l) => /^(?:afk off|dima is afk)/.test(l));
const prompt = ($: Engine, kind: string) =>
  $.prompt.submit({ origin: { kind } as never, text: 'hi', wait: false });
// what a turn's start reads: in effect or not, through the line every thread's turn carries
async function isInEffect($: Engine, s: World) {
  await prompt($, 'peer');
  await endTurn($);

  return lines(s, s.contexts.length - 1).length > 0;
}

test('a line typed inside the grace keeps afk pressed but not yet in effect; once in effect the next line switches it off', async ($, on) => {
  const s = await session($, on);
  afkOn(s);
  await s.clock.advance(5_000);
  await say($, "i'm afk");
  await endTurn($);
  const early = [ isAfk(s), lines(s, 0) ];
  await s.clock.advance(31_000);
  const inEffect = await isInEffect($, s);
  await s.clock.advance(10_000);
  await say($, 'back');
  expect([ ...early, inEffect, isAfk(s), lines(s, 2) ]).toEqual([
    true,
    [],
    true,
    false,
    [ expect.stringMatching(/^afk off: dima typed at \d\d:\d\d$/) ],
  ]);
});

test('each line typed inside the grace pushes it out: on at T, lines at T+20 s and T+45 s, in effect only at T+75 s', async ($, on) => {
  const s = await session($, on);
  afkOn(s);

  for (const wait of [ 20_000, 25_000 ]) {
    await s.clock.advance(wait);
    await say($);
    await endTurn($);
  }
  await s.clock.advance(25_000);
  const at70 = await isInEffect($, s);
  await s.clock.advance(5_000);
  expect([ at70, await isInEffect($, s), isAfk(s) ]).toEqual([ false, true, true ]);
});

test("herdr's «AFK grace» at 60 s holds afk out of effect for 60 s", async ($, on) => {
  const s = await session($, on);
  s.store.set('afk-grace', 60);
  afkOn(s);
  await s.clock.advance(45_000);
  const at45 = await isInEffect($, s);
  await s.clock.advance(16_000);
  expect([ at45, await isInEffect($, s) ]).toEqual([ false, true ]);
});

for (const by of [ 'hand', 'clock' ] as const)
  test(`a phone prompt, a peer message and a plugin turn after the grace leave afk on, pressed by his ${ by }`, async ($, on) => {
    const s = await session($, on, { pollMs: 30_000 });
    afkOn(s, by);
    await s.clock.advance(5 * 60_000);

    for (const kind of [ 'bridge', 'peer', 'plugin' ]) {
      await prompt($, kind);
      await endTurn($);
    }
    expect(isAfk(s)).toBe(true);
  });

for (const [ name, row, isAway ] of [
  [ 'off', false, true ],
  [ 'on', true, false ],
] as const)
  test(`herdr's «turns off by itself» ${ name }: afk after a line he types in effect is ${ isAway ? 'on' : 'off' }`, async ($, on) => {
    const s = await session($, on);
    s.files.set(
      '/home/.claude/shelf/board/herdr-settings/settings.json',
      JSON.stringify({ rows: { 'stash.afk.clock.off': row } }),
    );
    afkOn(s);
    await s.clock.advance(5 * 60_000);
    await say($);
    expect(isAfk(s)).toBe(isAway);
  });

test('switching afk on again starts a fresh grace', async ($, on) => {
  const s = await session($, on);
  afkOn(s);
  await s.clock.advance(5 * 60_000);
  afkOn(s);
  await s.clock.advance(10_000);
  await say($);
  expect(isAfk(s)).toBe(true);
});

test('a herdr line he typed after the grace turns afk off at the next tool step', async ($, on) => {
  const s = await session($, on);
  await say($);
  afkOn(s);
  await s.clock.advance(60_000);
  s.files.set(JOINS, row('j1', 'still here'));
  s.mtimes.set(JOINS, s.clock.now());
  expect([ await step($), isAfk(s) ]).toEqual([
    expect.stringMatching(/(?:^|\n)afk off: dima typed at \d\d:\d\d$/),
    false,
  ]);
});

test('a herdr line sent as a turn ends turns afk off, and the turn it opens is told at its first step', async ($, on) => {
  const s = await session($, on);
  await say($);
  afkOn(s);
  await s.clock.advance(60_000);
  await step($);
  s.files.set(JOINS, row('j1', 'still here'));
  s.mtimes.set(JOINS, s.clock.now());
  await $.classic.Stop({
    last_assistant_message: 'done',
    session_id:             A,
    stop_hook_active:       false,
  } as never);
  await endTurn($);
  await $.turn.start({ text: 'still here', turnId: 't2' });
  expect([ s.sends.texts, isAfk(s), await step($) ]).toEqual([
    [ 'still here' ],
    false,
    expect.stringContaining('dima is back from afk'),
  ]);
});

// a long tool step takes his row late: the file's write time, never the take, says when he typed
test('a herdr line typed inside the grace and taken after it keeps afk on', async ($, on) => {
  const s = await session($, on);
  await say($);
  afkOn(s);
  await s.clock.advance(10_000);
  s.files.set(JOINS, row('j1', "i'm afk"));
  s.mtimes.set(JOINS, s.clock.now());
  await s.clock.advance(3 * 60_000);
  await step($);
  expect(isAfk(s)).toBe(true);
});

// a line typed before the press and still untaken counts for nothing once a later grade is the newest row
test('a herdr grade after the grace leaves afk on, a line typed before afk beside it', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.files.set(JOINS, row('j1', 'one more thing'));
  afkOn(s);
  await s.clock.advance(60_000);
  s.files.set(
    JOINS,
    `${ row('j1', 'one more thing') }${ JSON.stringify({ id: 'g1', kind: 'grade', text: '🎚️ grade: 👍' }) }\n`,
  );
  s.mtimes.set(JOINS, s.clock.now());
  await step($);
  expect(isAfk(s)).toBe(true);
});

test('a herdr line he typed after the grace turns afk off when a peer message starts the turn that takes it', async ($, on) => {
  const s = await session($, on);
  afkOn(s);
  await s.clock.advance(60_000);
  s.files.set(JOINS, row('j1', 'still here'));
  s.mtimes.set(JOINS, s.clock.now());
  await prompt($, 'peer');
  expect([ isAfk(s), lines(s, 0) ]).toEqual([
    false,
    [ expect.stringMatching(/^afk off: dima typed at \d\d:\d\d$/) ],
  ]);
});

// dima, 14 Dec: «if I type "steer note" into Orbit, it counts as AFK off but simple ticks do not»
const TICKS = `/home/.claude/shelf/board/orbit-ticks/${ A }.jsonl`;
async function tickedFromHerdr(
  $: Engine,
  s: World,
  press: Record<string, unknown>,
) {
  await $.tool.call({
    asks: [{ area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' }],
    op:   'add',
    tool: TOOL,
  } as never);
  afkOn(s);
  await s.clock.advance(60_000);
  s.files.set(
    TICKS,
    `${ JSON.stringify({ at: s.clock.now(), id: 'o1', pick: 'yes', text: 'ship it', verdict: 'tick', ...press }) }\n`,
  );
  await step($);

  return isAfk(s);
}

test('a steer he typed into an orbit ask after the grace turns afk off', async ($, on) => {
  const s = await session($, on);
  await say($);
  expect(await tickedFromHerdr($, s, { steer: 'after the siesta' })).toBe(
    false,
  );
});

test('a plain tick after the grace leaves afk on', async ($, on) => {
  const s = await session($, on);
  await say($);
  expect(await tickedFromHerdr($, s, {})).toBe(true);
});

// FRM-767: the Mac's idle clock presses 💨 from the herdr window, on after his minutes away and off at his touch
const PRESSES = '/home/.claude/shelf/board/band-presses/band.jsonl';
async function pressed(s: World, ...presses: Record<string, unknown>[]) {
  // the poll reads presses for a thread the registry knows, from its start on
  s.files.set(
    '/home/.claude/sessions/100.json',
    JSON.stringify({ pid: 100, sessionId: A, startedAt: -60_000 }),
  );
  s.files.set(
    PRESSES,
    presses
      .map((p) => JSON.stringify({ at: s.clock.now(), button: 'afk', ...p }))
      .join('\n'),
  );
  // one stash poll reads the press
  await s.clock.advance(4_000);
}
// 💨 pressed on `afterMs` ago, and a touch now
async function touched(s: World, afterMs = 60_000, by: By = 'hand') {
  s.store.set('afk', {
    at: s.clock.now() - afterMs,
    by,
    on: true,
  });
  await pressed(s, { by: 'clock', on: false });
}
const awayLine = async ($: Engine, s: World) => {
  await prompt($, 'peer');
  await endTurn($);

  return (
    s.contexts
      .at(-1)
      ?.find((l) => l.startsWith('dima is afk'))
      // the time is the test's own zone's
      ?.replace(/\d\d:\d\d/, 'HH:MM')
  );
};

for (const [ who, press, graceMs ] of [
  [ 'the clock, in effect at once', { by: 'clock', on: true }, 0 ],
  [ 'nobody named, its grace passed', { on: true }, 31_000 ],
] as const)
  test(`the away line of a press by ${ who }, hands over a real-pointer click and a landing, as his own does`, async ($, on) => {
    const s = await session($, on);
    await pressed(s, press);
    await s.clock.advance(graceMs);
    expect(await awayLine($, s)).toMatch(
      /^dima is afk since HH:MM: run on your own\. .*\(a real-pointer click, a probe, a clean landing that restarts his chats, .*\) is yours: .* still waiting for him: .*a deletion.* his own words, rules and guards, a yes he tied to a condition\. send no ping\.$/,
    );
  });

test('a clock press never takes the place of his own', async ($, on) => {
  const s = await session($, on);
  afkOn(s);
  const his = s.store.get('afk');
  await s.clock.advance(60_000);
  await pressed(s, { by: 'clock', on: true });
  expect(s.store.get('afk')).toEqual(his);
});

test('with the 💨 part switched off the clock turns nothing on', async ($, on) => {
  const s = await session($, on);
  s.store.set('shown', { 'stash.afk': false });
  await pressed(s, { by: 'clock', on: true });
  expect(s.store.get('afk')).toBeUndefined();
});

for (const [ what, afterMs, by, isKept ] of [
  [ 'inside the grace of his own press leaves afk on', 10_000, 'hand', true ],
  [ 'past that grace ends it', 60_000, 'hand', false ],
  [ 'right after a clock press ends it', 1_000, 'clock', false ],
] as const)
  test(`a touch ${ what }`, async ($, on) => {
    const s = await session($, on);
    await touched(s, afterMs, by);
    expect(isAfk(s)).toBe(isKept);
  });

test('a touch ended it, so the next line he types says nothing of afk', async ($, on) => {
  const s = await session($, on);
  await touched(s);
  await say($, 'back');
  expect(lines(s, 0)).toEqual([]);
});

test('a line he sends ends a clock-made afk at once', async ($, on) => {
  const s = await session($, on);
  afkOn(s, 'clock');
  await s.clock.advance(1_000);
  await say($, 'back');
  expect([ isAfk(s), lines(s, 0) ]).toEqual([
    false,
    [ expect.stringMatching(/^afk off: /) ],
  ]);
});

test('afk on again drops an «afk off» a dropped turn left', async ($, on) => {
  const s = await session($, on);
  afkOn(s);
  await s.clock.advance(60_000);
  s.dropped.add('lost');
  await say($, 'lost');
  await s.clock.advance(1_000);
  await pressed(s, { by: 'hand', on: true });
  const isOnAgain = isAfk(s);
  await say($, 'hi');
  expect([ isOnAgain, lines(s, 0) ]).toEqual([ true, []]);
});

// a shift reads the parks clause at its running step's own end, so the step is never cut short
const PARKS = '. your shift finishes the step it is in, then parks';
const BACK = 'dima is back from afk: orbit and pings reach him again';
const shiftOn = (s: World) =>
  s.store.set(`waker:${ A }`, { on: true, since: s.clock.now() });

for (const [ isShift, by ] of [
  [ true, 'hand' ],
  [ true, 'clock' ],
  [ false, 'hand' ],
] as const)
  test(`a touch mid-turn tells ${ isShift ? 'a running shift' : 'a turn with no shift' } he is back${ isShift && by === 'hand' ? ' and it parks' : '' }, afk pressed by his ${ by }, once`, async ($, on) => {
    const s = await session($, on);
    if (isShift) shiftOn(s);
    afkOn(s, by);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    const during = await step($);
    await touched(s, 60_000, by);
    const back = `${ BACK }${ isShift && by === 'hand' ? PARKS : '' }`;
    const backs = async () =>
      (await step($)).split('\n').filter((l) => l.startsWith(BACK));
    expect([ during.includes(BACK), await backs(), await backs() ]).toEqual([
      false,
      [ back ],
      [],
    ]);
  });

// FRM-786 exit 35: his list opens his return in the seats he talks to, and no member's turn pays for it
for (const role of [ 'coordinator', 'wing', 'codie' ] as const)
  test(`his return opens with his list of updates: ${ role }`, async ($, on) => {
    const s = await session($, on);
    s.files.set(THREADS_FILE, threadsFile([{ role, sessionId: A }]));
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await step($);
    await touched(s, 60_000);
    const back = (await step($)).split('\n').find((l) => l.startsWith(BACK));
    expect(back).toBe(`${ BACK }${ role === 'codie' ? '' : RETURN_TELLS }`);
  });

for (const role of [ 'coordinator', 'codie' ] as const)
  test(`his return to an idle seat is told at its next turn: ${ role }`, async ($, on) => {
    const s = await session($, on);
    s.files.set(THREADS_FILE, threadsFile([{ role, sessionId: A }]));
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await endTurn($);
    await touched(s, 60_000);
    await say($, 'hi');
    await say($, 'again');
    const backs = (at: number) =>
      (s.contexts[ at ] ?? []).filter((l) => l.startsWith(BACK));
    expect([ backs(1), backs(2) ]).toEqual([
      role === 'codie' ? [] : [ `${ BACK }${ RETURN_TELLS }` ],
      [],
    ]);
  });

test('a seat that ran no turn while he was away hears of his return too, once', async ($, on) => {
  const s = await session($, on);
  s.files.set(THREADS_FILE, threadsFile([{ role: 'wing', sessionId: A }]));
  await prompt($, 'peer');
  await endTurn($);
  afkOn(s);
  await s.clock.advance(31_000);
  await touched(s, 60_000);

  for (let i = 0; i < 2; i++) {
    await prompt($, 'peer');
    await endTurn($);
  }
  expect(s.contexts.map((c) => c.filter((l) => l.startsWith(BACK)))).toEqual([
    [],
    [ `${ BACK }${ RETURN_TELLS }` ],
    [],
  ]);
});

test('a 💨 that passed from his hand to the clock inside one tool call still parks his shift at its end', async ($, on) => {
  const s = await session($, on);
  shiftOn(s);
  afkOn(s);
  await s.clock.advance(31_000);
  await prompt($, 'peer');
  await touched(s);
  afkOn(s, 'clock');
  await step($);
  await touched(s, 60_000, 'clock');
  expect(await step($)).toContain(`${ BACK }${ PARKS }`);
});

// a press of his over the clock's is told to nobody
test('a 💨 the clock turned on and he pressed himself mid-turn parks his shift at its end', async ($, on) => {
  const s = await session($, on);
  shiftOn(s);
  afkOn(s, 'clock');
  await prompt($, 'peer');
  await step($);
  afkOn(s);
  await s.clock.advance(31_000);
  await step($);
  await touched(s);
  afkOn(s, 'clock');
  await step($);
  await touched(s, 60_000, 'clock');
  expect(await step($)).toContain(`${ BACK }${ PARKS }`);
});

test('a line he sent mid-turn parks a running shift the same way, in its «afk off» line', async ($, on) => {
  const s = await session($, on);
  shiftOn(s);
  await say($);
  afkOn(s);
  await s.clock.advance(60_000);
  s.files.set(JOINS, row('j1', 'still here'));
  s.mtimes.set(JOINS, s.clock.now());
  const off = (await step($)).split('\n').find((l) => l.startsWith('afk off'));
  expect(off?.replace(/\d\d:\d\d/, 'HH:MM')).toBe(
    `afk off: dima typed at HH:MM${ PARKS }`,
  );
});

for (const isShift of [ true, false ])
  test(`afk off between turns: ${ isShift ? 'an idle shift hears «then parks» in its next turn, once' : 'a thread with no shift hears nothing' }`, async ($, on) => {
    const s = await session($, on);
    if (isShift) shiftOn(s);
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await endTurn($);
    await touched(s);

    for (let i = 0; i < 2; i++) {
      await prompt($, 'peer');
      await endTurn($);
    }
    const backs = s.contexts.map((c) => c.filter((l) => l.startsWith(BACK)));
    expect(backs).toEqual([[], isShift ? [ `${ BACK }${ PARKS }` ] : [], []]);
  });

for (const isHeld of [ false, true ])
  test(`his own press, his touch, then a clock press ${ isHeld ? 'still on at' : 'come and gone before' } an idle shift's next turn: it still hears «then parks», once`, async ($, on) => {
    const s = await session($, on);
    shiftOn(s);
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await endTurn($);
    await touched(s);
    afkOn(s, 'clock');
    if (isHeld) {
      await prompt($, 'peer');
      await endTurn($);
    }
    await touched(s, 60_000, 'clock');

    for (let i = 0; i < 2; i++) {
      await prompt($, 'peer');
      await endTurn($);
    }
    expect(
      s.contexts
        .slice(isHeld ? 2 : 1)
        .map((c) => c.filter((l) => l.startsWith(BACK))),
    ).toEqual([[ `${ BACK }${ PARKS }` ], []]);
  });

test("a keep-hot ping's turn never takes his return, so a shift hears «then parks» at the next one, once", async ($, on) => {
  const s = await session($, on);
  pingSoon(s);
  shiftOn(s);
  afkOn(s);
  await s.clock.advance(31_000);
  await prompt($, 'peer');
  await endTurn($);
  await touched(s);
  // the keep-hot ping's turn, past this plugin's own prompt hook
  const sent = s.sent.length;
  await s.clock.advance(3 * 60_000);
  const isPinged = s.sent.length > sent;
  const during = await step($);
  await endTurn($);

  for (let i = 0; i < 2; i++) {
    await prompt($, 'peer');
    await endTurn($);
  }
  expect([
    isPinged,
    during.includes(BACK),
    s.contexts.slice(-2).map((c) => c.filter((l) => l.startsWith(BACK))),
  ]).toEqual([ true, false, [[ `${ BACK }${ PARKS }` ], []]]);
});

test("the clock pressing 💨 during the first step of a turn the mod started keeps the shift's «then parks» for his real return", async ($, on) => {
  const s = await session($, on);
  pingSoon(s);
  shiftOn(s);
  afkOn(s);
  await s.clock.advance(31_000);
  await prompt($, 'peer');
  await endTurn($);
  await touched(s);
  await s.clock.advance(3 * 60_000);
  const pings = s.sent.length;
  afkOn(s, 'clock');
  const during = await step($);
  await touched(s, 60_000, 'clock');
  const backs = (await step($)).split('\n').filter((l) => l.startsWith(BACK));
  expect([ pings, during.includes(PARKS), backs ]).toEqual([
    1,
    false,
    [ `${ BACK }${ PARKS }` ],
  ]);
});

test('a shift told to park once hears it no more when his line ends a 💨 the clock pressed later', async ($, on) => {
  const s = await session($, on);
  pingSoon(s);
  shiftOn(s);
  afkOn(s);
  await s.clock.advance(31_000);
  await prompt($, 'peer');
  await touched(s);
  const told = await step($);
  await endTurn($);
  afkOn(s, 'clock');
  await s.clock.advance(1_000);
  s.files.set(JOINS, row('j1', 'still here'));
  s.mtimes.set(JOINS, s.clock.now());
  await s.clock.advance(3 * 60_000);
  const ping = JSON.stringify(s.sent.at(-1));
  expect([
    told.includes(PARKS),
    ping.includes('afk off: '),
    ping.includes(PARKS),
  ]).toEqual([ true, true, false ]);
});

test('💨 on again between turns, its grace running, says no «back»', async ($, on) => {
  const s = await session($, on);
  shiftOn(s);
  afkOn(s);
  await s.clock.advance(31_000);
  await prompt($, 'peer');
  await endTurn($);
  await touched(s);
  afkOn(s);
  await prompt($, 'peer');
  expect(s.contexts.at(-1)?.some((l) => l.startsWith(BACK))).toBe(false);
});

// sixth sense, round 1: what a dropped prompt took of 💨 is said by the next turn that runs
test('a dropped line that itself ended afk keeps its «afk off» too', async ($, on) => {
  const s = await session($, on);
  afkOn(s);
  await s.clock.advance(60_000);
  s.dropped.add('lost');
  await say($, 'lost');
  await s.clock.advance(1_000);
  await say($, 'again');
  expect([ isAfk(s), lines(s, 0) ]).toEqual([
    false,
    [ expect.stringMatching(/^afk off: /) ],
  ]);
});

for (const [ what, lost ] of [
  [ "a member's", 'peer' ],
  [ 'his own', 'composer' ],
] as const)
  test(`a shift still hears «then parks» after ${ what } prompt that took it is dropped, once`, async ($, on) => {
    const s = await session($, on);
    shiftOn(s);
    afkOn(s);
    await s.clock.advance(31_000);
    await prompt($, 'peer');
    await endTurn($);
    await touched(s);
    s.dropped.add('hi');
    await prompt($, lost);
    s.dropped.clear();

    for (let i = 0; i < 2; i++) {
      await prompt($, 'peer');
      await endTurn($);
    }
    expect(s.contexts.map((c) => c.filter((l) => l.startsWith(BACK)))).toEqual([
      [],
      [ `${ BACK }${ PARKS }` ],
      [],
    ]);
  });

test('a dropped keep-hot ping leaves its «afk off» for the next one, and no step repeats it', async ($, on) => {
  const s = await session($, on, { pollMs: 15_000 });
  pingSoon(s);
  shiftOn(s);
  afkOn(s);
  await s.clock.advance(31_000);
  await prompt($, 'peer');
  await endTurn($);
  await s.clock.advance(60_000);
  s.files.set(JOINS, row('j1', 'still here'));
  s.mtimes.set(JOINS, s.clock.now());
  s.dropped.add(CATCH_UP_HEAD);
  await s.clock.advance(3 * 60_000);
  const isDropped = !isAfk(s) && !s.sent.some((t) => t.includes('afk off'));
  s.dropped.clear();
  await s.clock.advance(6 * 60_000);
  const told = s.sent.filter((t) => t.includes('afk off'));
  const after = await step($);
  expect([
    isDropped,
    told.length,
    told[ 0 ]?.includes(PARKS),
    after.includes(BACK),
  ]).toEqual([ true, 1, true, false ]);
});

// FRM-765, 21 Dec: `hc send` types an agent's line into a thread's terminal, and the engine calls it his prompt
const HC_LINE = '<hc from="t1p0 tilde">end your turn at your next step</hc>';

for (const by of [ 'clock', 'hand' ] as const)
  for (const [ what, text, touchedAgo, isKept ] of [
    [ 'a line hc sent', HC_LINE, 0, true ],
    [ 'a rename a script typed', '/rename ⚡ 🔧 herdr', 15 * 60_000, true ],
    [ 'a rename he typed', '/rename ⚡ 🔧 herdr', 1_000, false ],
    [ 'a line he typed', 'back', 1_000, false ],
  ] as const)
    test(`${ what } ${ isKept ? 'leaves' : 'ends' } an afk his ${ by } turned on`, async ($, on) => {
      const s = await session($, on, { now: 60 * 60_000 });
      afkOn(s, by);
      await s.clock.advance(31_000);
      s.mac.touchedAt = s.clock.now() - touchedAgo;
      const said = say($, text);
      await s.clock.advance(800);
      await said;
      expect(isAfk(s)).toBe(isKept);
    });

for (const [ what, heardAgo, touchedAgo, after, isKept ] of [
  [
    'his Enter not written yet at the first read',
    1_000,
    60_000,
    'touch',
    false,
  ],
  [ 'a listener that stopped 8 s before', 8_000, 11_000, 'nothing', false ],
  [ 'a listener that stopped 2 s before', 2_000, 13_000, 'nothing', false ],
  [ 'a proof from after the line and no touch', 3_000, 60_000, 'proof', true ],
] as const)
  test(`${ what } ${ isKept ? 'makes it a script’s' : 'leaves the line his' }`, async ($, on) => {
    const s = await session($, on, { now: 60 * 60_000 });
    afkOn(s, 'hand');
    await s.clock.advance(31_000);
    s.mac.heardAt = s.clock.now() - heardAgo;
    s.mac.touchedAt = s.clock.now() - touchedAgo;
    const said = say($, 'back');
    await s.clock.advance(100);
    if (after !== 'nothing') s.mac.heardAt = s.clock.now();
    if (after === 'touch') s.mac.touchedAt = s.clock.now() - 100;
    await s.clock.advance(6_000);
    await said;
    expect(isAfk(s)).toBe(isKept);
  });

test('a phone line is his with the Mac untouched: it carries his tick', async ($, on) => {
  const s = await session($, on, { now: 60 * 60_000 });
  s.mac.touchedAt = s.clock.now() - 15 * 60_000;
  await $.tool.call({
    asks: [{ area: 'mods', pick: 'yes', text: 'ship it', why: 'a test ask' }],
    op:   'add',
    tool: TOOL,
  } as never);
  s.files.set(
    TICKS,
    `${ JSON.stringify({ at: s.clock.now(), id: 'o1', pick: 'yes', text: 'ship it', verdict: 'tick' }) }\n`,
  );
  // a rename a script typed with 💨 off leaves the tick to him
  const said = say($, '/rename x');
  await s.clock.advance(800);
  await said;
  const script = s.contexts
    .at(-1)
    ?.some((l) => /marked|ticked|good to go/.test(l));
  await endTurn($);
  await prompt($, 'bridge');
  expect([
    script,
    s.contexts.at(-1)?.some((l) => /marked|ticked|good to go/.test(l)),
  ]).toEqual([ false, true ]);
});

test('his line from herdr’s quill ends afk with no touch read', async ($, on) => {
  const s = await session($, on, { now: 60 * 60_000 });
  afkOn(s);
  await s.clock.advance(31_000);
  s.mac.touchedAt = s.clock.now() - 15 * 60_000;
  s.files.set(JOINS, row('j1', 'back'));
  s.mtimes.set(JOINS, s.clock.now());
  await prompt($, 'peer');
  expect(isAfk(s)).toBe(false);
});

// a 💨 the code before FRM-765 turned on carries a copy of the old waker
test('an afk with an old waker copy in its record goes off at his touch and touches no waker', async ($, on) => {
  const s = await session($, on);
  s.store.set('afk', {
    at:          s.clock.now(),
    by:          'clock',
    on:          true,
    wakerBefore: true,
  });
  await s.clock.advance(60_000);
  const during = isAfk(s);
  await pressed(s, { by: 'clock', on: false });
  expect([ during, s.store.get('afk'), s.store.get('waker') ]).toEqual([
    true,
    { at: expect.any(Number), awayBy: 'clock', by: 'clock', on: false },
    undefined,
  ]);
});
