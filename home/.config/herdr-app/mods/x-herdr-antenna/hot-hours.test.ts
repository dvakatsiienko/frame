import { describe, expect, test, vi } from 'vitest';

import { hoursStep, hoursWord } from './hot-hours.js';

vi.mock('gpui-base', () => ({}));
vi.mock('gpui-kit', () => ({}));
vi.mock('herdr', () => ({}));

// FRM-729 slice H: a thread's own keep-hot cool-off, stepped from its row's menu
describe("the menu steps a thread's cool-off", () => {
    test("a press steps from the hours the thread counts now, a clio seat's 24 included", () => {
        expect([hoursStep(24, 1), hoursStep(24, -1)]).toEqual([48, 12]);
    });

    test('a thread whose stash has not said its hours steps from 5', () => {
        expect([hoursStep(null, 1), hoursStep(null, -1)]).toEqual([8, 3]);
    });

    test('the ends hold at 1 h and a week', () => {
        expect([hoursStep(1, -1), hoursStep(168, 1)]).toEqual([1, 168]);
    });

    test('a value off the steps moves to the next step', () => {
        expect([hoursStep(6, 1), hoursStep(6, -1)]).toEqual([8, 5]);
    });

    test('a seat default says so, an own value reads bare', () => {
        expect([
            hoursWord({ hours: 24, isOwn: false }),
            hoursWord({ hours: 48, isOwn: true }),
            hoursWord({ hours: null, isOwn: false }),
        ]).toEqual(['24 h default', '48 h', '…']);
    });
});
