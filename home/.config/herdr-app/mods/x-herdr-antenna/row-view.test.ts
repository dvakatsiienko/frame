import { expect, test, vi } from 'vitest';

// herdr's elements are single-use: one added to a second parent throws, and the view keeps its last good draw
const { all, drawnOf, element } = await vi.hoisted(
  () => import('../_shared/herdr-fakes.ts'),
);
vi.mock('gpui-base', () => ({ h_flex: element, v_flex: element }));
vi.mock('gpui-kit', () => ({
  PathBuilder: { fill: element },
  div:         element,
  image:       element,
}));
// herdr's paint door is a global of its runtime
(globalThis as unknown as { window: unknown }).window = { paint_path: element };
vi.mock('herdr', () => ({
  settings: () => ({}),
  shared:   () => null,
}));

const { isMiniRow, miniBody, rowBody } = await import('./row-view.js');
const { holdEmoji } = await import('../_shared/emoji-names.js');
holdEmoji({ 'cold-cache': '❄️' });

/** the words an element draws, in order */
const wordsIn = (el: unknown): string =>
  (drawnOf(el)?.kids ?? [])
    .map((kid) => (drawnOf(kid) ? wordsIn(kid) : String(kid)))
    .join(' ');

// dima, 10 Dec 09:42: a dragged row showed «this view could not be re-rendered»
test.each([ true, false ])(
  'a row draws itself, then its ghost at each step of a drag (wait line: %s)',
  (hasWaitLine) => {
    const body = rowBody({
      effort: 'medium',
      hasWaitLine,
      hot:    element as never,
      model:  'opus 5.5',
      more:   { idle: 'idle 25m', wait: 'dima' },
      name:   'crow',
      state:  'blocked',
      t:      {},
      tail:   (line) => line.child(element() as never),
    });
    expect(() => {
      for (let i = 0; i < 3; i++) body(element() as never);
    }).not.toThrow();
  },
);

// FRM-784:W6
test.each([
  [ 'whole', rowBody ],
  [ 'mini', miniBody ],
])('a %s row wears ❄️ by its name, a cold thread alone', (_what, body) => {
  const drawn = (isCold: boolean) => {
    const el = element();
    body({
      context: null,
      hot:     null,
      idle:    null,
      isCold,
      more:    { idle: null, wait: null },
      name:    'crow',
      state:   'idle',
      t:       {},
      tail:    (line: unknown) => line,
    } as never)(el as never);

    return wordsIn(el);
  };
  expect(drawn(true)).toContain('crow ❄️');
  expect(drawn(false)).not.toContain('❄️');
});

// FRM-806: a mini row has no room for it
test.each([
  [ 'whole', true, true, rowBody ],
  [ 'whole', false, false, rowBody ],
  [ 'mini', true, false, miniBody ],
])(
  'a %s row, cold: %s, wears snow under its words: %s',
  (_what, isCold, isSnowy, body) => {
    const el = element();
    body({
      context:     null,
      hasWaitLine: true,
      hot:         null,
      idle:        null,
      isCold,
      more:        { idle: null, wait: null },
      name:        'crow',
      state:       'idle',
      t:           {},
      tail:        (line: unknown) => line,
    } as never)(el as never);
    const isSnow = (drawn: unknown) =>
      all(drawn).some(
        ({ made }) => made[ 0 ] === 'mods/x-herdr-antenna/snow-tile-day.png',
      );
    expect(drawnOf(el)?.children.map(isSnow).indexOf(true)).toBe(
      isSnowy ? 0 : -1,
    );
  },
);

// FRM-784:W8: with the time off too, a cold thread that left none says so
test.each([
  [ 'idle 2h', true, 'no handoff 2h' ],
  [ null, true, 'no handoff' ],
  [ 'idle 2h', false, '2h' ],
])(
  'a row at %s, its handoff missing %s, ends in «%s»',
  (idle, isHandoffMissing, end) => {
    const el = element();
    rowBody({
      hasWaitLine: true,
      hot:         null,
      isHandoffMissing,
      more:        { idle, wait: null },
      name:        'crow',
      state:       'idle',
      t:           {},
      tail:        (line: unknown) => line,
    } as never)(el as never);
    expect(wordsIn(el).replace(/ +/g, ' ').trim()).toMatch(
      new RegExp(`🌘 idle ${ end }$`),
    );
  },
);

// FRM-591 C: «rows» folds a thread to one line; a thread that needs him stays whole
test.each([
  [ 'whole', 20, 'idle', false ],
  [ 'mini', 1, 'idle', true ],
  [ 'mini', 1, 'blocked', false ],
  [ 'auto', 8, 'working', false ],
  [ 'auto', 9, 'working', true ],
  [ 'auto', 16, 'blocked', false ],
  [ undefined, 16, 'idle', false ],
])(
  'rows %s with %i threads, a %s thread is mini: %s',
  (rows, count, dot, isMini) => {
    expect(isMiniRow(rows, count, dot)).toBe(isMini);
  },
);
