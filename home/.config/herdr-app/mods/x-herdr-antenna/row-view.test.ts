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
vi.mock('gpui-kit', () => ({ div: element }));
vi.mock('herdr', () => ({
    settings: () => ({}),
    shared: () => null,
}));

const { rowBody } = await import('./row-view.js');

// dima, 10 Dec 09:42: a dragged row showed «this view could not be re-rendered»
test.each([true, false])(
    'a row draws itself, then its ghost at each step of a drag (wait line: %s)',
    (hasWaitLine) => {
        const body = rowBody({
            effort: 'medium',
            hasWaitLine,
            hot: element as never,
            isQuiet: false,
            look: 'signage',
            mark: element as never,
            model: 'opus 5.5',
            more: { idle: 'idle 25m', model: ['opus 5.5'], wait: 'dima' },
            name: 'crow',
            state: 'idle',
            t: {},
            tail: (line) => line.child(element() as never),
        });
        expect(() => {
            for (let i = 0; i < 3; i++) body(element() as never);
        }).not.toThrow();
    },
);
