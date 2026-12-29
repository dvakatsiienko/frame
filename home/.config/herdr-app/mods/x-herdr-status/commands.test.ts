import { beforeEach, expect, test, vi } from 'vitest';

const herdr = vi.hoisted(() => ({
  commands: [] as string[],
  layout:   (): unknown => null,
  ran:      [] as unknown[],
  wrote:    [] as unknown[],
}));
vi.mock('herdr', () => ({
  exec:        vi.fn(),
  layout:      () => herdr.layout(),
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

/** his layout: the chat and the terminals in one stack, orbit beside it */
const views = (active: string) => ({
  root: {
    children: [
      {
        active,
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
});

beforeEach(() => {
  herdr.layout = () => views('chat');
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

// FRM-819 (dima, 29 Dec 18:52): a terminal opened behind the chat took the keyboard unseen, and phases lost his thread
test.each([
  [ 'the Chat view: nothing', () => views('chat'), 0 ],
  [ 'the Terminal view: a split', () => views('main'), 1 ],
  [ 'no layout to read: a split', () => null, 1 ],
  [
    'a layout that throws: a split',
    () => {
      throw new Error('no layout');
    },
    1,
  ],
])('⌘D and ⇧⌘D over %s', async (_name, layout, splits) => {
  herdr.layout = layout;
  herdr.commands.push('splitright', 'splitdown');
  takeCommands();
  await new Promise((done) => setTimeout(done, 0));
  expect(herdr.ran).toEqual(
    splits
      ? [
          [ 'pane.split', { direction: 'right' }],
          [ 'pane.split', { direction: 'down' }],
        ]
      : [],
  );
  expect(herdr.wrote).toEqual([]);
});
