import { expect, test, vi } from 'vitest';

// herdr's elements are single-use: one added to a second parent throws, and the view keeps its last good draw
const { element } = await vi.hoisted(() => import('../_shared/herdr-fakes.ts'));
vi.mock('gpui-base', () => ({ h_flex: element, v_flex: element }));
vi.mock('gpui-kit', () => ({ PathBuilder: { fill: element }, div: element }));
// herdr's paint door is a global of its runtime
(globalThis as unknown as { window: unknown }).window = { paint_path: element };
vi.mock('herdr', () => ({
    settings: () => ({}),
    shared: () => null,
}));

const { isMiniRow, rowBody } = await import('./row-view.js');

// dima, 10 Dec 09:42: a dragged row showed «this view could not be re-rendered»
test.each([true, false])(
    'a row draws itself, then its ghost at each step of a drag (wait line: %s)',
    (hasWaitLine) => {
        const body = rowBody({
            effort: 'medium',
            hasWaitLine,
            hot: element as never,
            model: 'opus 5.5',
            more: { idle: 'idle 25m', wait: 'dima' },
            name: 'crow',
            state: 'blocked',
            t: {},
            tail: (line) => line.child(element() as never),
        });
        expect(() => {
            for (let i = 0; i < 3; i++) body(element() as never);
        }).not.toThrow();
    },
);

// FRM-591 C: «rows» folds a thread to one line; a thread that needs him stays whole
test.each([
    ['whole', 20, 'idle', false],
    ['mini', 1, 'idle', true],
    ['mini', 1, 'blocked', false],
    ['auto', 8, 'working', false],
    ['auto', 9, 'working', true],
    ['auto', 16, 'blocked', false],
    [undefined, 16, 'idle', false],
])(
    'rows %s with %i threads, a %s thread is mini: %s',
    (rows, count, dot, isMini) => {
        expect(isMiniRow(rows, count, dot)).toBe(isMini);
    },
);
