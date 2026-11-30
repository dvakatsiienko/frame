import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Handler = (...args: never[]) => unknown;

const { gpui } = await vi.hoisted(() => import('./message-list-fakes.ts'));

vi.mock('herdr', () => ({
    exec: gpui.exec,
    home: () => '/Users/me',
    settings: () => ({ zoom: gpui.seen.zoom }),
}));
vi.mock('gpui-kit', () => ({ View: class {}, div: gpui.make }));
vi.mock('gpui-base', () => ({
    VirtualListScrollHandle: {
        new: () => ({
            scroll_to_bottom: () => gpui.seen.asks.push('bottom'),
            scroll_to_item: (item: number) => {
                gpui.seen.asks.push('item');
                gpui.seen.seekAt = item;
            },
        }),
    },
    h_flex: gpui.make,
    v_flex: gpui.make,
    v_virtual_list: (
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
    vi.useFakeTimers({ toFake: ['Date'] });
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
            real[9] += 200;
            words += 1;
            w.version('r9', `x${words}`);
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

// his look of 30 Nov 16:00: herdr tells a click-made selection only at the next paint, and a still thread paints none
test.each([
    [1, 0],
    [2, 1],
    [3, 1],
])(
    'a still thread redraws %i-click press’s release %i time(s), so herdr tells its words',
    (clicks, redraws) => {
        const w = createWindow(Array(10).fill(300), (px) => px);
        w.run(1_000);
        const before = w.run(16).drawn;
        w.leftDown(600, 200, clicks);
        w.leftUp();
        expect(w.isDirty()).toBe(false);
        expect(w.run(300).drawn - before).toBe(redraws);
    },
);

test('a release outside the list after a double click asks no redraw', () => {
    const w = createWindow(Array(10).fill(300), (px) => px);
    w.run(1_000);
    w.leftDown(600, 200, 2);
    w.leftUp();
    w.run(300);
    const before = w.run(16).drawn;
    w.leftUp();
    expect(w.run(300).drawn - before).toBe(0);
});

test('a triple click’s third press cancels the redraw its second release asked', () => {
    const w = createWindow(Array(10).fill(300), (px) => px);
    w.run(1_000);
    const before = w.run(16).drawn;
    w.leftDown(600, 200, 2);
    w.leftUp();
    w.leftDown(600, 200, 3);
    expect(w.run(300).drawn - before).toBe(0);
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
