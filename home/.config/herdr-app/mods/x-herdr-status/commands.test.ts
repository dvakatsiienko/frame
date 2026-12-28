import { beforeEach, expect, test, vi } from 'vitest';

const herdr = vi.hoisted(() => ({
  active:   'chat',
  agents:   [] as unknown[],
  commands: [] as string[],
  focused:  null as unknown,
  ran:      [] as unknown[],
  wrote:    [] as unknown[],
}));
vi.mock('herdr', () => ({
  agents:  () => herdr.agents,
  focused: () => herdr.focused,
  shared:  () => null,
  exec:    vi.fn(),
  layout:  () => ({
    root: {
      children: [
        {
          active:   herdr.active,
          children: [
            {
              content: {
                mod:   'x-herdr-chat',
                props: { self: 'chat', stack: 'views' },
              },
              id: 'chat',
            },
            { content: { tab: 'active' }, id: 'main' },
          ],
          id:   'views',
          type: 'stack',
        },
        { content: { mod: 'x-herdr-orbit' }, id: 'orbit' },
      ],
      id:   'root',
      type: 'row',
    },
  }),
  nextCommand: () =>
    herdr.commands.length
      ? Promise.resolve(herdr.commands.shift())
      : new Promise(() => {}),
  openOverlay: vi.fn(),
  run:         (...args: unknown[]) => herdr.ran.push(args),
  setShared:   (...args: unknown[]) => herdr.wrote.push(args),
}));

const { DECK_TOGGLED } = await import('../_shared/chat-asks.js');
const { takeCommands } = await import('./commands.js');

beforeEach(() => {
  herdr.ran.length = 0;
  herdr.wrote.length = 0;
});

// FRM-585 A4: with no words selected it moves no view, and the words that stood are its press's
test('F6 hands the chat when it was pressed, and moves no view', async () => {
  vi.useFakeTimers({ now: 5000, toFake: [ 'Date' ] });
  herdr.commands.push('annotate');
  takeCommands();
  await new Promise((done) => setTimeout(done, 0));
  expect([ herdr.ran, herdr.wrote ]).toEqual([[], [[ 'chat.annotate', 5000 ]]]);
  vi.useRealTimers();
});

// FRM-620:W61: herdr tells the deck no leave of a hidden element, so it forgets a hover made before this time
test('⌘E toggles the deck and writes when', async () => {
  const before = Date.now();
  herdr.commands.push('deck');
  takeCommands();
  await new Promise((done) => setTimeout(done, 0));
  expect(herdr.ran).toEqual([[ 'layout.toggle', { id: 'orbit' }]]);
  expect(herdr.wrote).toEqual([[ DECK_TOGGLED, expect.any(Number) ]]);
  expect((herdr.wrote[ 0 ] as [string, number])[ 1 ]).toBeGreaterThanOrEqual(
    before,
  );
});

// FRM-798:W4: he sees the wrong view, or a press on the opener moves one
const CLAUDE = { address: 't2', app: 'claude-code', tab: 'tab1' };
const IN_TAB = { agent: null, tab: 'tab1', terminal: 't2' };
test.each([
  [ 'nothing on the opener', 'chat', [ CLAUDE ], null, null ],
  [ 'the chat to the terminal', 'chat', [ CLAUDE ], 'main' ],
  [ 'the terminal to the chat', 'main', [ CLAUDE ], 'chat' ],
  [
    'nothing in a tab with no thread',
    'chat',
    [{ ...CLAUDE, tab: 'tab2' }],
    null,
  ],
])('⌘S flips %s', async (_name, active, agents, child, focused = IN_TAB) => {
  Object.assign(herdr, { active, agents, focused });
  herdr.commands.push('flip');
  takeCommands();
  await new Promise((done) => setTimeout(done, 0));
  expect(herdr.ran).toEqual(
    child
      ? [
          [ 'pane.focus', { terminal: 't2' }],
          [ 'layout.select', { child, stack: 'views' }],
        ]
      : [],
  );
});
