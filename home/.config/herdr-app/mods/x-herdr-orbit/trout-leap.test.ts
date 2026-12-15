import { expect, test } from 'vitest';

import { LEAP, isFirstAsk, leapStepAt } from './trout-leap.js';

test.each([
    [0, 1, true],
    [0, 3, true],
    [null, 2, false],
    [1, 2, false],
    [0, 0, false],
])('asks %s → %s leaps: %s', (before, now, leaps) => {
    expect(isFirstAsk(before, now)).toBe(leaps);
});

test('a moment between two steps shows the earlier one, and the leap ends after its last', () => {
    expect(leapStepAt(30)?.[0]).toBe(20);
    expect(leapStepAt(LEAP.at(-1)?.[0] ?? 0)).toBe(LEAP.at(-1));
    expect(leapStepAt((LEAP.at(-1)?.[0] ?? 0) + 1)).toBe(null);
});
