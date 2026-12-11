import { expect, test, vi } from 'vitest';

// herdr's elements are single-use: one added to a second parent throws, and the view keeps its last good draw
const { element } = vi.hoisted(() => ({
    element: () => {
        const it = { isUsed: false };
        const self: unknown = new Proxy(it, {
            get: (_t, name) => {
                if (name === 'isUsed') return it.isUsed;
                const add = (child: { isUsed?: boolean }) => {
                    if (child === null || typeof child !== 'object') return;
                    if (child.isUsed)
                        throw new Error(
                            'element was already added to a parent',
                        );
                    child.isUsed = true;
                };
                return (...args: never[]) => {
                    if (name === 'child') add(args[0] as never);
                    if (name === 'children')
                        for (const child of args[0] as never[]) add(child);
                    if (name === 'when' && args[0])
                        (args[1] as (el: unknown) => unknown)(self);
                    return self;
                };
            },
            set: (_t, _name, value) => {
                it.isUsed = value;
                return true;
            },
        });
        return self;
    },
}));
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
            isQuiet: false,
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
