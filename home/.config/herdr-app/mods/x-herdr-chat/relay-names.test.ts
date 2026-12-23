import { expect, test } from 'vitest';

import { createRelayNames } from './relay-names.js';
import { createRowModel } from './row-model.js';

// dima, 23 Dec 13:32: clio's message to a fresh codie read «to another thread»
const TO = 'uds:/tmp/cc-socks/89550.sock';
const SENT = Date.parse('2026-12-23T11:32:00.000Z');
const OUT = JSON.stringify({
  parentUuid: null,
  message:    {
    content: [
      {
        id:    'toolu_1',
        input: { message: '[ask] two things', to: TO },
        name:  'SendMessage',
        type:  'tool_use',
      },
    ],
    role: 'assistant',
  },
  timestamp: new Date(SENT).toISOString(),
  type:      'assistant',
  uuid:      'u1',
});
const inFrom = (at: string) =>
  JSON.stringify({
    parentUuid: null,
    isMeta:     true,
    message:    { content: 'x', role: 'user' },
    origin:     {
      body: 'hi',
      from: TO,
      kind: 'peer',
      name: 'a later name',
    },
    timestamp: at,
    type:      'user',
    uuid:      'u2',
  });

function world() {
  const kept = new Map<string, string>();
  const session: { name?: string; startedAt: number } = {
    name:      '🪼 tilde',
    startedAt: SENT - 1000,
  };
  const read: string[] = [];
  const open = () => {
    const model = createRowModel();
    model.add([ OUT ]);
    const names = createRelayNames({
      readSession: async (pid) => {
        read.push(pid);

        return w.isMidWrite ? '' : JSON.stringify(session);
      },
      store: {
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, text) => kept.set(key, text),
      },
    });

    return {
      learn: () => names.learn(model.rows),
      model,
      to:    () => (model.rows[ 0 ]?.relay as { to?: string } | undefined)?.to,
    };
  };

  const w = { isMidWrite: false, open, read, session };

  return w;
}

test('a thread nobody heard from is named by its session file, and an old row keeps that name', async () => {
  const w = world();
  const chat = w.open();
  expect([ chat.to(), await chat.learn(), chat.to() ]).toEqual([
    'another thread',
    true,
    '🪼 tilde',
  ]);
  chat.model.add([ inFrom('2026-12-23T12:00:00.000Z') ]);
  expect(chat.to()).toBe('🪼 tilde');
  w.session.name = 'renamed since';
  const again = w.open();
  await again.learn();
  expect(again.to()).toBe('🪼 tilde');
});

test('a session younger than the message is another thread’s, asked once', async () => {
  const w = world();
  w.session.startedAt = SENT + 1;
  const chat = w.open();
  expect([ await chat.learn(), await chat.learn(), chat.to(), w.read ]).toEqual([
    false,
    false,
    'another thread',
    [ '89550' ],
  ]);
});

test('a session file caught empty mid-write is asked again', async () => {
  const w = world();
  w.isMidWrite = true;
  const chat = w.open();
  const first = await chat.learn();
  w.isMidWrite = false;
  expect([ first, await chat.learn(), chat.to() ]).toEqual([
    false,
    true,
    '🪼 tilde',
  ]);
});

test('a session with no name yet is asked again', async () => {
  const w = world();
  w.session.name = undefined;
  const chat = w.open();
  const first = await chat.learn();
  w.session.name = 'named now';
  expect([ first, await chat.learn(), chat.to() ]).toEqual([
    false,
    true,
    'named now',
  ]);
});
