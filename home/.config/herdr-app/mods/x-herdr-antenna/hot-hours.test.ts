import { describe, expect, test, vi } from 'vitest';

import { hoursStep, hoursWord } from './hot-hours.js';

vi.mock('gpui-base', () => ({}));
vi.mock('gpui-kit', () => ({}));
vi.mock('herdr', () => ({}));

// FRM-729 slice H: a thread's own keep-hot cool-off, stepped from its row's menu
describe("the menu steps a thread's cool-off", () => {
    test('a first press starts from the 5 h default', () => {
        expect([hoursStep(null, 1), hoursStep(null, -1)]).toEqual([8, 3]);
    });

    test('the ends hold at 1 h and a week', () => {
        expect([hoursStep(1, -1), hoursStep(168, 1)]).toEqual([1, 168]);
    });

    test('a value off the steps moves to the next step', () => {
        expect([hoursStep(6, 1), hoursStep(6, -1)]).toEqual([8, 5]);
    });

    test('no own value reads as the default', () => {
        expect([hoursWord(null), hoursWord(24)]).toEqual(['default', '24 h']);
    });
});
