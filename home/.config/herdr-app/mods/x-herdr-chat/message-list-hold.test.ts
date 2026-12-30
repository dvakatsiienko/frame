import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

type Handler = (...args: never[]) => unknown;

const { gpui } = await vi.hoisted(() => import('./message-list-fakes.ts'));

vi.mock('herdr', () => ({
  exec:     gpui.exec,
  home:     () => '/Users/me',
  settings: () => ({ zoom: gpui.seen.zoom }),
}));
vi.mock('gpui-kit', () => ({ View: class {}, div: gpui.make }));
vi.mock('gpui-base', () => ({
  Scrollbar:               { vertical: gpui.bar },
  VirtualListScrollHandle: { new: gpui.handle },
  h_flex:                  gpui.make,
  v_flex:                  gpui.make,
  v_virtual_list:          (
    _id: string,
    _n: number,
    sizes: number[],
    _key: Handler,
    draw: (range: { end: number; start: number }) => unknown,
  ) => {
    const el = gpui.make();
    gpui.seen.list = { draw, el, sizes };

    return el;
  },
}));
const { createWindow, kept } = await import('./message-list-world.ts');

beforeEach(() => {
  kept.clear();
  vi.useFakeTimers({ toFake: [ 'Date' ] });
  vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());

/** a working thread he follows at its newest: `grow()` lengthens its last reply and says whether the view went with it */
function following() {
  const real = Array(10).fill(300);
  const w = createWindow(real, (px) => px);
  w.run(1_000);
  let words = 0;

  return {
    ...w,
    grow() {
      const before = w.above(8);
      real[ 9 ] += 200;
      words += 1;
      w.version('r9', `x${ words }`);
      w.run(50);

      return w.above(8) !== before;
    },
    select: (id: string) =>
      (w.bodies.reports.get(id) as Handler)(
        { text: 'two words' } as never,
        w.cx as never,
      ),
    unselect: (id: string) =>
      (w.bodies.reports.get(id) as Handler)(null as never, w.cx as never),
  };
}

// FRM-723 run C: a growing thread moved the words between a double click's presses
test('a thread he follows keeps up with its newest', () => {
  expect(following().grow()).toBe(true);
});

test('a press stops the following', () => {
  const w = following();
  w.leftDown(600, 200);
  expect(w.grow()).toBe(false);
});

test('fresh words stop the following', () => {
  const w = following();
  w.select('r8');
  expect(w.grow()).toBe(false);
});

test('an empty press lets go 600 ms after its release', () => {
  const w = following();
  w.leftDown(600, 200);
  w.leftUp();
  w.run(400);
  expect(w.grow()).toBe(false);
  w.run(400);
  expect(w.grow()).toBe(true);
});

test('a sideways swipe during a hold leaves its letting go on', () => {
  const w = following();
  w.leftDown(600, 200);
  w.scroll(0);
  w.leftUp();
  w.run(800);
  expect(w.grow()).toBe(true);
});

test('a press never let go holds 5 s', () => {
  const w = following();
  w.leftDown(600, 200);
  w.run(4_500);
  expect(w.grow()).toBe(false);
  w.run(800);
  expect(w.grow()).toBe(true);
});

// dima, 30 Nov 14:44: the hold stays as long as words are selected
test('words selected hold for as long as they stand', () => {
  const w = following();
  w.select('r8');
  w.run(30_000);
  expect(w.grow()).toBe(false);
});

test('his words gone let it go', () => {
  const w = following();
  w.select('r8');
  w.run(1_000);
  w.unselect('r8');
  w.run(300);
  expect(w.grow()).toBe(true);
});

test('an empty press over his words lets it go', () => {
  const w = following();
  w.select('r8');
  w.run(1_000);
  w.leftDown(600, 200);
  w.unselect('r8');
  w.leftUp();
  w.run(400);
  expect(w.grow()).toBe(false);
  w.run(400);
  expect(w.grow()).toBe(true);
});

test('his steps down to the end follow again', () => {
  const w = following();
  w.select('r8');
  w.grow();
  w.scroll(200);
  w.run(1_000);
  expect(w.grow()).toBe(true);
});

test('his send follows the newest again', () => {
  const w = following();
  w.leftDown(600, 200);
  w.resumeFollow();
  expect(w.grow()).toBe(true);
});

test('a thread read anew follows its newest', () => {
  const w = following();
  w.leftDown(600, 200);
  w.reset();
  w.run(500);
  expect(w.grow()).toBe(true);
});

// FRM-723: the list cuts the row under his reading place in two as a tall reply grows, and the words he had just marked
// went with the row's old key: F6 opened nothing
describe.each([
  [
    'a triple click',
    (w: ReturnType<typeof createWindow>) => w.triple('r4'),
    'the written source',
  ],
  [
    'a drag',
    (w: ReturnType<typeof createWindow>) =>
      (w.bodies.reports.get('r4') as Handler)({ text: 'two words' } as never),
    'two words',
  ],
] as const)('words marked by %s in a tall reply', (_how, mark, words) => {
  /** he reads its last lines, or 600 px above them */
  const reading = (isScrolledUp: boolean) => {
    const w = createWindow([ 300, 300, 300, 28, 3000 ], (px) => px);
    w.run(1_000);
    w.version('r4', 'the written source');
    w.run(100);
    if (isScrolledUp) w.scroll(-600);
    w.run(1_500);

    return w;
  };
  const marked = (w: ReturnType<typeof createWindow>) =>
    w.selectedAt(Date.now())?.passage.parts[ 0 ]?.words;

  test('outlive its first growth since he scrolled up, their text under its old id', () => {
    const w = reading(true);
    mark(w);
    const before = w.bodies.pres.get('r4');
    w.grow(4, 3040);
    w.run(300);
    expect([ marked(w), w.bodies.pres.get('r4') ]).toEqual([ words, before ]);
  });

  test('outlive a growth right after the click, at the newest', () => {
    const w = reading(false);
    w.leftDown(653, 400, 3);
    mark(w);
    w.leftUp();
    w.run(100);
    w.grow(4, 3040);
    w.run(700);
    expect(marked(w)).toBe(words);
  });

  test('outlive his small step once it has grown', () => {
    const w = reading(true);
    w.grow(4, 3040);
    w.run(300);
    mark(w);
    w.scroll(-20);
    w.run(300);
    expect(marked(w)).toBe(words);
  });
});

// each lays every text anew, which puts the marking out with no word from herdr
test.each([
  [
    'a narrower window',
    (w: ReturnType<typeof createWindow>) => w.told(600, 700),
  ],
  [ 'another text size', (w: ReturnType<typeof createWindow>) => w.textSize(17) ],
])('words marked before %s are let go', (_how, change) => {
  const w = createWindow([ 300, 300 ], (px) => px);
  w.run(1_000);
  w.version('r1', 'the written source');
  w.run(100);
  (w.bodies.reports.get('r1') as Handler)({ text: 'two words' } as never);
  expect(w.selectedAt(Date.now())).not.toBeNull();
  change(w);
  w.run(300);
  expect(w.selectedAt(Date.now())).toBeNull();
});

test('F6 still says why a block takes no note once its reply grew', () => {
  const w = createWindow([ 300, 300, 300, 28, 3000 ], (px) => px);
  w.bodies.source = '```\ncode\n```';
  w.run(1_000);
  w.version('r4', w.bodies.source);
  w.scroll(-600);
  w.run(1_500);
  w.triple('r4');
  w.grow(4, 3040);
  w.run(300);
  expect(w.tripleRefusal()).toBe('a code block takes no note');
});

/** he reads 600 px above the end of a tall reply that has grown since: it is cut in two at his place */
const cutReply = () => {
  const w = createWindow([ 300, 300, 300, 28, 3000 ], (px) => px);
  w.run(1_000);
  w.version('r4', 'the written source');
  w.scroll(-600);
  w.run(1_500);
  w.grow(4, 3040);
  w.run(300);

  return w;
};

test('the half on screen stands in its box as a whole row does, only moved up', () => {
  const w = cutReply();
  const top = -w.above(4);
  w.glide(-50);
  expect(w.halves()).toEqual([
    { isWrapped: false, top: undefined },
    { isWrapped: false, top },
  ]);
});

test('words marked in the half he dragged the scrollbar to are gone once the reply is whole: no old ones in the menu', () => {
  const w = cutReply();
  w.glide(-400);
  (w.bodies.reports.get('r4#spare') as Handler)({
    text: 'two words',
  } as never);
  expect(w.menu('r4#spare', 3).items).toHaveLength(2);
  w.scroll(-20);
  w.run(300);
  expect(w.menu('r4').items).toEqual([ 'copy message' ]);
});
