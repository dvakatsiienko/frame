import type { On } from 'claude-code';

import { lastRequestIn } from '../hooks/cold-send.ts';
import { EVEN, MIN, send, SID, start, world } from './quiet-helpers.ts';
import { type Engine, expect, test } from './shared-boot.ts';
import { recordOf, THREADS_FILE, threadsFile } from './threads.ts';

// FRM-784:W9: a message to a cold thread comes back; a warm one refused would stall a lane in the night

const TOOL = 'mcp__x-mod-stash__orbit';
const TICKS = `/home/.claude/shelf/board/orbit-ticks/${ SID }.jsonl`;
const CODIE = '⚡ 🔧 mods | FRM-1';
const TILDE = '🪼 tilde';
const CLIO = '🦉 clio';

const peer = (name: string, pid: number, status = 'idle') => ({
  cwd:       '/work',
  name,
  pid,
  sessionId: `sid-${ pid }`,
  status,
});
// a real row of 23 Dec, cut to what the clock and the count read
const request = (at: number) =>
  `${ JSON.stringify({
    isSidechain: false,
    message:     {
      usage: {
        cache_creation_input_tokens: 3219,
        cache_read_input_tokens:     353_151,
        input_tokens:                2,
        output_tokens:               1925,
      },
    },
    timestamp: new Date(at).toISOString(),
    type:      'assistant',
  }) }\n`;

// `idle`: the minutes since each peer's last turn, by the mod's record, and by its transcript when that differs
function fleet(
  on: On,
  peers: ReturnType<typeof peer>[],
  idle: Record<number, number>,
  {
    me = CLIO,
    sent,
    transcripts = {},
  }: {
    me?:          string;
    sent?:        Record<string, unknown>;
    transcripts?: Record<number, number | undefined>;
  } = {},
) {
  const w = world(on, {
    files: {
      [ THREADS_FILE ]: threadsFile([
        {
          sessionId: SID,
          ...recordOf(me),
          ...(me === CODIE ? { coordinator: 'tilde', role: 'codie' } : {}),
        },
        ...peers.map((p) => ({ sessionId: p.sessionId, ...recordOf(p.name) })),
      ]),
    },
    name: me,
    peers,
    run:  (argv) => {
      if (argv.join(' ') === 'id -P')
        return 'me:*:501:20::0:0:me:/home:/bin/zsh';
      if (argv[ 0 ] !== 'tail') return undefined;
      const p = peers.find((x) => argv[ 3 ]?.includes(x.sessionId));
      if (!p) return 1;
      const min = p.pid in transcripts ? transcripts[ p.pid ] : idle[ p.pid ];

      return min === undefined ? 1 : request(EVEN - min * MIN);
    },
    ...(sent ? { sent } : {}),
  });

  for (const p of peers) {
    const min = idle[ p.pid ];
    if (min === undefined) w.store.delete(`reply:${ p.sessionId }`);
    else w.store.set(`reply:${ p.sessionId }`, { at: EVEN - min * MIN });
  }

  return w;
}
const denyOf = (r: unknown) => (r as { deny?: string }).deny;
const notesOf = (r: unknown) =>
  ((r as { context?: string[] }).context ?? []).filter((c) =>
    c.startsWith('❄️'),
  );

test('a message to a thread idle 61 minutes comes back: since when, what a wake reads, and who to ask', async ($, on) => {
  fleet(on, [ peer(CODIE, 71, 'shell') ], { 71: 61 });
  await start($);
  const deny = denyOf(await send($, CODIE, 'the next chunk'));
  expect(deny).toContain(`not sent: ${ CODIE } is cold`);
  expect(deny).toContain('1h 1m ago, and a wake reads about 358k tokens anew');
  expect(deny).toContain(`opening «wake \`${ CODIE }\`»`);
});

for (const [ what, status, idle, transcript, note ] of [
  [ 'idle 59 minutes, its transcript never read', 'idle', 59, undefined, 0 ],
  [ 'three hours into one turn', 'busy', 180, 180, 0 ],
  [ 'in its first turn, none on record', 'busy', undefined, undefined, 0 ],
  [ 'whose record is old and whose transcript is not', 'idle', 180, 20, 0 ],
  [ 'whose transcript cannot be read', 'idle', 180, undefined, 1 ],
  [ 'with no turn on record', 'idle', undefined, 180, 1 ],
] as const)
  test(`a message to a thread ${ what } goes`, async ($, on) => {
    fleet(
      on,
      [ peer(CODIE, 71, status) ],
      idle === undefined ? {} : { 71: idle },
      {
        transcripts: { 71: transcript },
      },
    );
    await start($);
    const r = await send($, CODIE, 'the next chunk');
    expect([ denyOf(r), notesOf(r).length ]).toEqual([ undefined, note ]);
  });

// his 🛎️ in herdr on an ask that names the thread, heard at the next tool call
async function tick(
  $: Engine,
  w: ReturnType<typeof world>,
  afterAsk = () => {},
) {
  const press = await askWake($);
  afterAsk();
  w.files[ TICKS ] = press({});
  await $.tool.call({ command: 'ls', tool: 'Bash' });
}
async function askWake($: Engine, pick = `wake it, \`${ CODIE }\``) {
  const ask = {
    area:  'fleet',
    body:  'its cache is gone',
    pick,
    title: 'the mods codie is cold',
    why:   'its next chunk',
  };
  const r = (await $.tool.call({
    asks: [ ask ],
    op:   'add',
    tool: TOOL,
  } as never)) as {
    result?: string;
  };
  const id = r.result?.match(/\bo\d+\b/)?.[ 0 ];

  return (more: Record<string, unknown> = {}) =>
    `${ JSON.stringify({
      at:      EVEN + 1,
      id,
      pick:    ask.pick,
      text:    `${ ask.title }\n\n${ ask.body }`,
      verdict: 'tick',
      ...more,
    }) }\n`;
}

test('his tick on an ask naming the thread lets one message through, not two', async ($, on) => {
  const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 });
  await start($);
  await tick($, w);
  const first = denyOf(await send($, CODIE, 'the next chunk'));
  const second = denyOf(await send($, CODIE, 'and one more'));
  expect([ first, second?.startsWith('not sent') ]).toEqual([ undefined, true ]);
});

test('his tick pressed again with a steer lets no second message through', async ($, on) => {
  const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 });
  await start($);
  const press = await askWake($);
  w.files[ TICKS ] = press({});
  await $.tool.call({ command: 'ls', tool: 'Bash' });
  await send($, CODIE, 'the next chunk');
  w.files[ TICKS ] += press({ at: EVEN + 2, steer: 'and keep it short' });
  await $.tool.call({ command: 'ls', tool: 'Bash' });
  expect(denyOf(await send($, CODIE, 'and one more'))).toContain('not sent');
});

for (const [ what, idle, isSent ] of [
  [ 'one of them warm', { 71: 90, 72: 5 }, true ],
  [ 'both cold', { 71: 90, 72: 90 }, false ],
] as const)
  test(`a message to a name two live threads share, ${ what }`, async ($, on) => {
    fleet(on, [ peer(CODIE, 71), peer(CODIE, 72) ], idle);
    await start($);
    const r = await send($, CODIE, 'the next chunk');
    expect([ denyOf(r) === undefined, notesOf(r).length ]).toEqual([
      isSent,
      isSent ? 1 : 0,
    ]);
  });

test('a subagent reads why its message went to a thread nobody can read', async ($, on) => {
  fleet(on, [ peer(CODIE, 71) ], {});
  await start($);
  const r = await $.tool.call({
    agentId: 'a1',
    message: 'the next chunk',
    to:      CODIE,
    tool:    'SendMessage',
  } as never);
  expect(notesOf(r)).toHaveLength(1);
});

for (const scope of [ 'prs', 'all' ])
  test(`the override «${ scope }» lets no message through`, async ($, on) => {
    const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 });
    w.files[ '/home/.local/state/x/operator-override.json' ] = JSON.stringify({
      [ scope ]: { at: new Date(EVEN).toISOString(), by: 'band' },
    });
    await start($);
    await w.clock.advance(4000);
    expect(denyOf(await send($, CODIE, 'the next chunk'))).toContain(
      'not sent',
    );
  });

for (const pick of [
  `start \`${ CODIE }\` fresh from its handoff`,
  `leave \`${ CODIE }\` cold, don't wake it`,
])
  test(`his tick on «${ pick.replaceAll('`', '') }» wakes nobody`, async ($, on) => {
    const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 });
    await start($);
    w.files[ TICKS ] = (await askWake($, pick))();
    await $.tool.call({ command: 'ls', tool: 'Bash' });
    expect(denyOf(await send($, CODIE, 'the next chunk'))).toContain(
      'not sent',
    );
  });

test('a follow that wakes nobody takes the wake of the round before', async ($, on) => {
  const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 });
  await start($);
  const press = await askWake($);
  const ask = JSON.parse(press()) as { id: string; text: string };
  const pick = 'leave it cold, start a fresh one';
  await $.tool.call({
    area:  'fleet',
    body:  'its cache is gone',
    id:    ask.id,
    op:    'follow',
    pick,
    title: 'the mods codie is cold',
    tool:  TOOL,
    why:   'its next chunk',
  } as never);
  w.files[ TICKS ] = press({ pick });
  await $.tool.call({ command: 'ls', tool: 'Bash' });
  expect(denyOf(await send($, CODIE, 'the next chunk'))).toContain('not sent');
});

test('a cold twin that took the same name since never gets the message he ticked for the other', async ($, on) => {
  const twin = peer('⚡ 🔧 other', 72);
  const w = fleet(on, [ peer(CODIE, 71), twin ], { 71: 90, 72: 90 });
  await start($);
  await tick($, w, () => {
    w.files[ '/home/.claude/sessions/72.json' ] = JSON.stringify({
      ...twin,
      name: CODIE,
    });
  });
  expect(denyOf(await send($, CODIE, 'the next chunk'))).toContain('not sent');
  expect(denyOf(await send($, 'sid-71', 'the next chunk'))).toBeUndefined();
});

test('his tick counts for 2 h', async ($, on) => {
  const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 });
  await start($);
  await tick($, w);
  await w.clock.advance(121 * MIN);
  expect(denyOf(await send($, CODIE, 'the next chunk'))).toContain('not sent');
});

test('while he is afk the refusal names the fresh start, since nobody can tick', async ($, on) => {
  const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 });
  w.store.set('afk', { at: EVEN - 90 * MIN, by: 'hand', on: true });
  await start($);
  expect(denyOf(await send($, CODIE, 'the next chunk'))).toContain(
    `thread:stop '${ CODIE }'`,
  );
});

for (const failure of [{ success: false }, { isError: true }])
  test(`a send that failed gives his tick back: ${ Object.keys(failure)[ 0 ] }`, async ($, on) => {
    const sent: Record<string, unknown> = { message: 'gone', ...failure };
    const w = fleet(on, [ peer(CODIE, 71) ], { 71: 90 }, { sent });
    await start($);
    await tick($, w);
    await send($, CODIE, 'the next chunk');
    sent.success = true;
    sent.isError = false;
    expect(denyOf(await send($, CODIE, 'the next chunk'))).toBeUndefined();
  });

test('a thread that took the name after the ask went up is not the one he ticked', async ($, on) => {
  const twin = peer('⚡ 🔧 other', 72);
  const w = fleet(on, [ peer(CODIE, 71), twin ], { 71: 90, 72: 90 });
  await start($);
  await tick($, w, () => {
    const at = '/home/.claude/sessions/';
    w.files[ `${ at }71.json` ] = JSON.stringify(peer('⚡ 🔧 old', 71));
    w.files[ `${ at }72.json` ] = JSON.stringify({ ...twin, name: CODIE });
  });
  expect(denyOf(await send($, CODIE, 'the next chunk'))).toContain('not sent');
  expect(denyOf(await send($, '⚡ 🔧 old', 'the next chunk'))).toBeUndefined();
});

test('a member writing to its cold coordinator is sent to main clio', async ($, on) => {
  fleet(
    on,
    [ peer(TILDE, 71), peer(CLIO, 72) ],
    { 71: 90, 72: 5 },
    { me: CODIE },
  );
  await start($);
  expect(denyOf(await send($, TILDE, '[done] final'))).toMatch(
    /send this to 🦉 clio$/u,
  );
});

for (const [ why, peers, to = TILDE ] of [
  [ 'main clio is cold too', [ peer(TILDE, 71), peer(CLIO, 72) ]],
  [ 'no main clio runs', [ peer(TILDE, 71) ]],
  [ 'nobody stands above it', [ peer(CLIO, 72) ], CLIO ],
] as const)
  test(`since ${ why } the message goes, else a «done» dies in the night`, async ($, on) => {
    fleet(on, [ ...peers ], { 71: 90, 72: 90 }, { me: CODIE });
    await start($);
    const r = await send($, to, '[done] final');
    expect([ denyOf(r), notesOf(r)[ 0 ] ]).toEqual([
      undefined,
      expect.stringContaining(why),
    ]);
  });

test('the newest request counts, past a cut line, a subagent’s row and an error with no tokens', () => {
  const at = EVEN - 5 * MIN;
  const side = request(EVEN).replace(
    '"isSidechain":false',
    '"isSidechain":true',
  );
  const failed = `${ JSON.stringify({
    message:   { usage: { input_tokens: 0 } },
    timestamp: new Date(at + MIN).toISOString(),
    type:      'assistant',
  }) }\n`;
  expect(
    lastRequestIn(`sage":{"type":"assistant"}\n${ request(at) }${ failed }${ side }`),
  ).toEqual({ at: at + MIN, tokens: 358_297 });
  const compact = `${ JSON.stringify({
    compactMetadata: { postTokens: 41_000 },
    subtype:         'compact_boundary',
    timestamp:       new Date(at + MIN).toISOString(),
    type:            'system',
  }) }\n`;
  expect(lastRequestIn(request(at) + compact)?.tokens).toBe(41_000);
});
