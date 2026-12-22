import { expect, test } from 'vitest';

import { createPlanPresses } from './plan-press.js';

test('two quick presses are written in his order, though the first waits longer for its folder', async () => {
    let file: string | null = null;
    const waits = [20, 0];
    const presses = createPlanPresses({
        boxOf: () => undefined,
        dir: '/ticks',
        io: {
            read: async () => file,
            write: async (_path, text) => {
                file = text;
            },
        },
        makeDir: () =>
            new Promise((done) => setTimeout(done, waits.shift() ?? 0)),
        setError: () => {},
        setSteer: () => {},
        store: { getItem: () => null, removeItem: () => {}, setItem: () => {} },
    });
    const row = { phases: ['step one'], sid: 'a', taken: 0 } as never;
    const cx = { notify: () => {} };
    await Promise.all([presses.press(cx, row), presses.press(cx, row)]);
    expect(
        String(file)
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line).verdict),
    ).toEqual(['tick', 'untick']);
});
