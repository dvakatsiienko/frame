import type { On } from 'claude-code';

import {
  A,
  BACK,
  endTurn,
  JOINS,
  row,
  say,
  session,
  step,
  TOOL,
} from './herdr-world.ts';
import { type Engine, expect, test } from './shared-boot.ts';

// FRM-764: a message he wrote in herdr goes into the running turn as his own prompt as a tool call ends, so every surface
// draws it; a press joins as context, as before
const TRANSCRIPT = `/home/.claude/projects/p/${ A }.jsonl`;
const joins = (s: Awaited<ReturnType<typeof session>>) => s.read(A)?.joins;
const listing = (names: string[]) =>
  `${ JSON.stringify({ attachment: { names, type: 'skill_listing' }, type: 'attachment' }) }\n`;
const sentRow = (s: Awaited<ReturnType<typeof session>>, text: string) =>
  `${ JSON.stringify({
    attachment: {
      origin: { asUser: true, kind: 'plugin', name: 'x-mod-stash' },
      prompt: text,
      type:   'queued_command',
    },
    timestamp: new Date(s.clock.now()).toISOString(),
    type:      'attachment',
    uuid:      'u1',
  }) }\n`;
// a message handed in and still in the queue
async function queued($: Engine, on: On, text = 'mango') {
  const s = await session($, on);
  s.sends.isHeld = true;
  await say($);
  s.files.set(JOINS, row('j1', text));
  await step($);

  return s;
}
// the module's copy of what it waits for is gone, as after a hot reload: another session id's send stands in for it
const lost = (s: Awaited<ReturnType<typeof session>>, text: string) => {
  s.store.set(`join-sent:${ A }`, [{ at: s.clock.now(), id: 'j1', text }]);
  s.store.set(`join-taken:${ A }`, [ 'j1' ]);
};

test('three messages go in as his own prompts, in order, once, and none as context', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.files.set(
    JOINS,
    row('j1', 'fig') + row('j2', 'dima on "kiwi" said') + row('j3', 'date'),
  );
  const context = `${ await step($) }${ await step($) }`;
  expect([ s.sends.texts, context.includes('fig') ]).toEqual([
    [ 'fig', 'dima on "kiwi" said', 'date' ],
    false,
  ]);
});

test('a delivered message reads joined, an Esc on its turn after that included', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.files.set(JOINS, row('j1', 'fig'));
  await step($);
  await endTurn($, true);
  await say($);
  await step($);
  expect([ s.sends.texts, joins(s) ]).toEqual([
    [ 'fig' ],
    { joined: [ 'j1' ], taken: [], waiting: [] },
  ]);
});

test('an Esc before its delivery puts it back to waiting, and the next turn takes it once', async ($, on) => {
  const s = await queued($, on);
  await endTurn($, true);
  const held = joins(s);
  s.sends.answers[ 0 ]?.(true);
  await s.clock.advance(1);
  const back = joins(s);
  s.sends.isHeld = false;
  await say($);
  await step($);
  await endTurn($);
  expect([ held, back, joins(s) ]).toEqual([
    { joined: [], taken: [ 'j1' ], waiting: [ 'j1' ] },
    { joined: [], taken: [], waiting: [ 'j1' ] },
    { joined: [ 'j1' ], taken: [], waiting: [] },
  ]);
});

test('a turn that ends with a message still queued leaves it handed in, never joined', async ($, on) => {
  const s = await queued($, on);
  await endTurn($);
  expect(joins(s)).toEqual({
    joined: [],

    taken:   [ 'j1' ],
    waiting: [ 'j1' ],
  });
});

test('a send whose answer a reload lost: its transcript row proves it, no row sends it again', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'mango'));
  lost(s, 'mango');
  s.files.set(TRANSCRIPT, sentRow(s, 'mango'));
  await say($);
  await step($);
  const proven = [ ...s.sends.texts ];
  s.store.delete(`join-done:${ A }`);
  lost(s, 'mango');
  s.files.set(TRANSCRIPT, '');
  // the queue may hold it still, so no step of this turn sends it again
  await step($);
  await endTurn($);
  await say($);
  expect([ proven, s.sends.texts, s.typed.at(-1) ]).toEqual([
    [],
    [],
    'mango\n\ngo',
  ]);
});

test('the same words sent twice need a transcript row each', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'ok') + row('j2', 'ok'));
  const at = s.clock.now();
  s.store.set(`join-sent:${ A }`, [
    { at, id: 'j1', text: 'ok' },
    { at, id: 'j2', text: 'ok' },
  ]);
  s.files.set(TRANSCRIPT, sentRow(s, 'ok'));
  await say($);
  expect(s.typed).toEqual([ 'ok\n\ngo' ]);
});

test('a thread cleared with a message handed in: delivered stays, undelivered goes back', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'in') + row('j2', 'not in'));
  const at = s.clock.now();
  s.store.set(`join-sent:${ A }`, [
    { at, id: 'j1', text: 'in' },
    { at, id: 'j2', text: 'not in' },
  ]);
  s.files.set(TRANSCRIPT, sentRow(s, 'in'));
  await $.session.end({ reason: 'clear', sessionId: A } as never);
  expect([
    s.files.get(BACK),
    [ ...s.store.keys() ].filter((k) => k.startsWith('join-')),
  ]).toEqual([ row('j2', 'not in'), []]);
});

test('a skill the model may run goes in as «run /name args»; a command only his hand runs joins as context', async ($, on) => {
  const s = await session($, on);
  s.files.set(TRANSCRIPT, listing([ 'x:cmt' ]));
  await say($);
  s.files.set(
    JOINS,
    row('j1', '/x:cmt y+') + row('j2', '/cost') + row('j3', 'run /cost'),
  );
  const context = await step($);
  expect([ s.sends.texts, context ]).toEqual([
    [ 'run /x:cmt y+' ],
    expect.stringContaining('«/cost»\n«run /cost»'),
  ]);
});

test('a message waits for the last of the calls that run together, and calls that end together send it once', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.files.set(JOINS, row('j1', 'fig'));
  let end = () => {};
  s.sends.onCall = () =>
    new Promise<void>((resolve) => {
      end = resolve;
    });
  const long = step($);
  await s.clock.advance(1);
  s.sends.onCall = undefined;
  await step($);
  const during = [ ...s.sends.texts ];
  end();
  await long;
  s.files.set(JOINS, row('j1', 'fig') + row('j2', 'kiwi'));
  await Promise.all([ step($), step($) ]);
  expect([ during, s.sends.texts ]).toEqual([[], [ 'fig', 'kiwi' ]]);
});

test("orbit's own call carries a message in, a subagent's never", async ($, on) => {
  const s = await session($, on);
  await say($);
  s.files.set(JOINS, row('j1', 'fig'));
  await $.tool.call({ agentId: 'a', command: 'ls', tool: 'Bash' } as never);
  const before = [ ...s.sends.texts ];
  await $.tool.call({ lines: [ 'a' ], op: 'plan', tool: TOOL } as never);
  expect([ before, s.sends.texts ]).toEqual([[], [ 'fig' ]]);
});

test('switched off, no message goes in and none is lost', async ($, on) => {
  const s = await session($, on);
  s.store.set('shown', { 'stash.joins': false });
  await say($);
  s.files.set(JOINS, row('j1', 'fig'));
  await step($);
  expect([ s.sends.texts, s.files.get(JOINS) ]).toEqual([[], row('j1', 'fig') ]);
});

test('what no tool call took goes on top of his next prompt, once, an Esc on that turn included', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'fig') + row('j2', 'kiwi'));
  await say($, 'one');
  await endTurn($, true);
  await say($, 'two');
  await step($);
  expect([ s.typed, s.sends.texts, joins(s)?.joined ]).toEqual([
    [ 'fig\n\nkiwi\n\none', 'two' ],
    [],
    [ 'j1', 'j2' ],
  ]);
});

test('a prompt a hook below drops gives its fold back to the next', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'fig'));
  s.dropped.add('fig');
  await say($, 'one');
  s.dropped.clear();
  await say($, 'two');
  expect(s.typed).toEqual([ 'fig\n\ntwo' ]);
});

test('his own slash command goes alone: a waiting message goes in at that turn’s first tool call', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'fig'));
  await $.prompt.submit({
    origin: { kind: 'composer' } as never,
    text:   '/x:cmt',
    wait:   false,
  });
  const before = [ ...s.sends.texts ];
  await step($);
  expect([ s.typed, before, s.sends.texts ]).toEqual([[ '/x:cmt' ], [], [ 'fig' ]]);
});

test('the merge override’s words go alone: a waiting message goes in at that turn’s first tool call', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'fig'));
  await $.prompt.submit({
    origin: { kind: 'composer' } as never,
    text:   'Operator override PRs.',
    wait:   false,
  });
  const before = [ ...s.sends.texts ];
  await step($);
  expect([ s.typed, before, s.sends.texts ]).toEqual([
    [ 'Operator override PRs.' ],
    [],
    [ 'fig' ],
  ]);
});

test('a turn another thread woke: a waiting message goes in at that turn’s first tool call', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'fig'));
  await $.prompt.submit({
    origin: { kind: 'peer' } as never,
    text:   'ping',
    wait:   false,
  });
  const before = [ ...s.sends.texts ];
  await step($);
  expect([ s.typed, before, s.sends.texts ]).toEqual([[ 'ping' ], [], [ 'fig' ]]);
});

const stop = ($: Engine) =>
  $.classic.Stop({
    background_tasks:       [],
    last_assistant_message: '💤',
    session_id:             A,
    stop_hook_active:       false,
  });

// 30 Dec, 12:41 to 12:46: a line sent as a reply's last words came sat over the end of that turn, and over a turn another
// thread woke that ran no tool
test('a message sent after a turn’s last tool call goes in as that turn ends, once', async ($, on) => {
  const s = await session($, on);
  await say($);
  await step($);
  s.files.set(JOINS, row('j1', 'fig'));
  await stop($);
  await endTurn($);
  await $.prompt.submit({
    origin: { kind: 'peer' } as never,
    text:   'ping',
    wait:   false,
  });
  await stop($);
  await endTurn($);
  expect([ s.sends.texts, joins(s) ]).toEqual([
    [ 'fig' ],
    { joined: [ 'j1' ], taken: [], waiting: [] },
  ]);
});

test('a turn another thread woke that runs no tool: a waiting message goes in as it ends', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'fig'));
  await $.prompt.submit({
    origin: { kind: 'peer' } as never,
    text:   'ping',
    wait:   false,
  });
  const before = [ ...s.sends.texts ];
  await stop($);
  expect([ before, s.sends.texts ]).toEqual([[], [ 'fig' ]]);
});

test('a turn’s end sends no press, no command only his hand runs, and nothing past an Esc', async ($, on) => {
  const s = await session($, on);
  s.files.set(TRANSCRIPT, listing([]));
  await say($);
  const presses = `${ JSON.stringify({ id: 'g1', kind: 'grade', text: '🎚️ grade: 👍' }) }\n${ row('j1', '/cost') }`;
  s.files.set(JOINS, presses);
  await stop($);
  s.files.set(JOINS, presses + row('j2', 'fig'));
  await endTurn($, true);
  await stop($);
  expect([ s.sends.texts, joins(s)?.waiting ]).toEqual([[], [ 'g1', 'j1', 'j2' ]]);
});

test('a reply sent back runs on: a waiting message goes in at its own end', async ($, on) => {
  const s = await session($, on);
  await say($);
  await $.tool.call({
    asks: [
      { area: 'mods', body: 'b', pick: 'yes', title: 't', why: 'two words' },
    ],
    op:   'add',
    tool: TOOL,
  } as never);
  await $.tool.call({
    ask:   'Commit now?',
    recap: 'shipped',
    tool:  'mcp__ccd_turn__wrap_up',
  } as never);
  s.files.set(JOINS, row('j1', 'fig'));
  const red = await stop($);
  const before = [ ...s.sends.texts ];
  await stop($);
  expect([ typeof red.block, before, s.sends.texts ]).toEqual([
    'string',
    [],
    [ 'fig' ],
  ]);
});

test('a message sent as a keep-hot ping ends opens a turn of his, none of the ping’s', async ($, on) => {
  const s = await session($, on, { pollMs: 60_000 });
  await say($);
  await endTurn($);
  await s.clock.advance(50 * 60_000);
  s.files.set(JOINS, row('j1', 'fig'));
  await stop($);
  await endTurn($);
  await $.turn.start({ text: 'fig', turnId: 't2' });
  s.files.set(JOINS, row('j1', 'fig') + row('j2', '/cost'));
  s.files.set(TRANSCRIPT, listing([]));
  await stop($);
  expect([
    s.sent.length,
    s.sends.texts,
    (s.store.get(`reply:${ A }`) as { pingedAt?: number }).pingedAt,
    JSON.parse(
      s.files.get(`/home/.claude/shelf/board/events/open/${ A }.json`) ?? '{}',
    ).starter,
  ]).toEqual([ 1, [ 'fig' ], undefined, 'typed' ]);
});

test('a call that ends after an Esc ended its turn takes nothing: the next turn has it', async ($, on) => {
  const s = await session($, on);
  s.files.set(TRANSCRIPT, listing([]));
  await say($);
  let end = () => {};
  s.sends.onCall = () =>
    new Promise<void>((resolve) => {
      end = resolve;
    });
  const cut = step($);
  await s.clock.advance(1);
  s.files.set(JOINS, row('j1', '/cost'));
  await endTurn($, true);
  end();
  await cut;
  s.sends.onCall = undefined;
  expect([ joins(s)?.taken, joins(s)?.waiting ]).toEqual([[], [ 'j1' ]]);
  await say($);
  expect(s.contexts.at(-1)?.join('\n')).toContain('«/cost»');
});

test('a message whose call an Esc cut starts no turn: it waits for his next prompt', async ($, on) => {
  const s = await session($, on);
  await say($);
  let end = () => {};
  s.sends.onCall = () =>
    new Promise<void>((resolve) => {
      end = resolve;
    });
  const cut = step($);
  await s.clock.advance(1);
  s.files.set(JOINS, row('j1', 'fig'));
  await endTurn($, true);
  end();
  await cut;
  expect([ s.sends.texts, joins(s)?.waiting ]).toEqual([[], [ 'j1' ]]);
});

test('a thread cleared as a turn takes a message, its answer still out: it never goes back', async ($, on) => {
  const s = await queued($, on);
  s.files.set(TRANSCRIPT, sentRow(s, 'mango'));
  await $.session.end({ reason: 'clear', sessionId: A } as never);
  expect(s.files.get(BACK)).toBeUndefined();
});

test('a line written while the sends go in waits for the next call, never taken as context', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.files.set(JOINS, row('j1', 'fig'));
  s.sends.onQueue = () => {
    s.files.set(JOINS, row('j1', 'fig') + row('j2', 'kiwi'));

    return undefined;
  };
  const context = await step($);
  const first = [ ...s.sends.texts ];
  s.sends.onQueue = undefined;
  await step($);
  expect([ context.includes('kiwi'), first, s.sends.texts ]).toEqual([
    false,
    [ 'fig' ],
    [ 'fig', 'kiwi' ],
  ]);
});

// a fold over a one-word prompt once read as the whole command to the guard (the security pass, 21 Dec)
test('a command of his own written in herdr as plain words never tops his prompt nor goes in as one', async ($, on) => {
  const s = await session($, on);
  const note = '<system-reminder>x</system-reminder>\n';
  const own = (id: string, kind: string, text: string) =>
    `${ JSON.stringify({ id, kind, text }) }\n`;
  const rows =
    own('j1', 'typed', '/clio:shift') +
    own('j2', 'annotation', 'operator-override prs') +
    own('j3', 'typed', `${ note }/clio:shift`);
  s.files.set(JOINS, rows);
  await say($, 'yes');
  const later = rows.replaceAll('"j', '"k');
  s.files.set(JOINS, rows + later);
  const context = await step($);
  expect([
    s.typed,
    s.sends.texts,
    context.includes('operator-override prs'),
  ]).toEqual([[ 'yes' ], [], true ]);
});

test('the merge override behind the app’s own notes goes alone', async ($, on) => {
  const s = await session($, on);
  s.files.set(JOINS, row('j1', 'fig'));
  const words =
    '<system-reminder>a note</system-reminder>\n\noperator-override off';
  await say($, words);
  expect(s.typed.at(-1)).not.toContain('fig');
});

test('a store that will not read sends nothing again, and the next call has the new line', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.files.set(JOINS, row('j1', 'fig'));
  await step($);
  s.files.set(JOINS, row('j1', 'fig') + row('j2', 'kiwi'));
  s.refused.getPrefix = 'join-done:';
  await step($);
  const during = [ ...s.sends.texts ];
  s.refused.getPrefix = '';
  await step($);
  expect([ during, s.sends.texts ]).toEqual([[ 'fig' ], [ 'fig', 'kiwi' ]]);
});

// the 🔎's round 1: a cut call can end inside his next turn
test('a cut call that ends in his next turn takes nothing, and that turn sends without waiting for it', async ($, on) => {
  const s = await session($, on);
  await say($);
  let end = () => {};
  s.sends.onCall = () =>
    new Promise<void>((resolve) => {
      end = resolve;
    });
  const cut = step($);
  await s.clock.advance(1);
  await endTurn($, true);
  s.sends.onCall = undefined;
  await say($, 'another');
  s.files.set(JOINS, row('j1', '/cost') + row('j2', 'fig'));
  s.files.set(TRANSCRIPT, listing([]));
  end();
  const dead = await cut;
  const before = [ ...s.sends.texts ];
  const live = await step($);
  expect([ dead.includes('/cost'), before, live.includes('/cost') ]).toEqual([
    false,
    [],
    true,
  ]);
  expect(s.sends.texts).toEqual([ 'fig' ]);
});

test('his next turn sends while a cut call still runs', async ($, on) => {
  const s = await session($, on);
  await say($);
  let end = () => {};
  s.sends.onCall = () =>
    new Promise<void>((resolve) => {
      end = resolve;
    });
  const cut = step($);
  await s.clock.advance(1);
  await endTurn($, true);
  s.sends.onCall = undefined;
  await say($, 'another');
  s.files.set(JOINS, row('j1', 'fig'));
  await step($);
  const sent = [ ...s.sends.texts ];
  end();
  await cut;
  expect(sent).toEqual([ 'fig' ]);
});

test('a prompt typed behind a running turn carries no message; it goes in late, once, on the prompt after', async ($, on) => {
  const s = await session($, on);
  await say($, 'a story');
  s.files.set(JOINS, row('j1', 'fig'));
  await say($, 'behind it');
  await endTurn($);
  await $.turn.start({ text: 'behind it', turnId: 't2' });
  await endTurn($);
  await say($, 'after');
  await endTurn($);
  await say($, 'last');
  expect([ s.typed, s.sends.texts ]).toEqual([
    [ 'a story', 'behind it', 'fig\n\nafter', 'last' ],
    [],
  ]);
});

test('a message the engine refuses as his prompt joins the same call as context, once, and says why', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.sends.isRefused = true;
  // the refusal comes well within the half second the queue is watched
  s.sends.onQueue = async () => {
    for (let i = 0; i < 50; i++) await Promise.resolve();
  };
  s.files.set(JOINS, row('j1', 'fig'));
  const context = await step($);
  await step($);
  await endTurn($);
  expect([ context, s.sends.texts, joins(s)?.joined ]).toEqual([
    expect.stringContaining('«fig»'),
    [],
    [ 'j1' ],
  ]);
  expect(
    s.logs.filter((l) => l.includes('refused as his prompt')),
  ).toHaveLength(1);
});

test('with no loop there to send it, a message joins as context and starts no turn later', async ($, on) => {
  const s = await session($, on);
  await $.session.end({ reason: 'prompt_input_exit', sessionId: A } as never);
  await say($);
  s.files.set(JOINS, row('j1', 'fig'));
  expect(await step($)).toContain('«fig»');
  await $.session.start({
    cwd:           '/tmp',
    isInteractive: true,
    surface:       'terminal',
  });
  await s.clock.advance(1);
  expect(s.sends.texts).toEqual([]);
});

test('a queue the transcript never shows is told once, the messages in all the same', async ($, on) => {
  const s = await session($, on);
  await say($);
  s.sends.queueCode = 1;
  s.files.set(JOINS, row('j1', 'fig'));
  await step($);
  s.files.set(JOINS, row('j1', 'fig') + row('j2', 'kiwi'));
  await step($);
  expect(s.sends.texts).toEqual([ 'fig', 'kiwi' ]);
  expect(s.logs.filter((l) => l.includes('never showed'))).toHaveLength(1);
});

test('skills that did not read are told once, a skill line joins as context', async ($, on) => {
  const s = await session($, on);
  s.files.set(TRANSCRIPT, listing([ 'x:cmt' ]));
  s.sends.skillsCode = 2;
  await say($);
  s.files.set(JOINS, row('j1', '/x:cmt y+'));
  const context = await step($);
  s.files.set(JOINS, row('j1', '/x:cmt y+') + row('j2', '/x:cmt'));
  await step($);
  expect([ s.sends.texts, context ]).toEqual([
    [],
    expect.stringContaining('«/x:cmt y+»'),
  ]);
  expect(s.logs.filter((l) => l.includes('did not read'))).toHaveLength(1);
});
