import { describe, expect, test } from 'vitest';

import { phasesShown } from './phases-shown.js';

// FRM-618 slice B exits 1 and 2, slice C exit 1: no sessions section, orbit first, every thread's phases in one block pinned at the
// deck's bottom, a group per thread in antenna's order
const rows = [
    { name: 'crow', phases: [], pid: 3, sid: 's3' },
    {
        name: '🦉 clio',
        phases: ['read the inbox', 'siesta'],
        pid: 1,
        sid: 's1',
    },
    { name: 'codie', phases: ['probe'], pid: 2, sid: 's2' },
];

describe('the deck parts', () => {
    test('phases sit in the pinned block, a group per thread in his order, a thread with none left out', () => {
        const parts = phasesShown(rows, { order: [2, 1, 3] });
        expect(parts).toEqual([
            { name: 'codie', phases: ['probe'], sid: 's2' },
            {
                name: '🦉 clio',
                phases: ['read the inbox', 'siesta'],
                sid: 's1',
            },
        ]);
    });

    test('with no asks the phases still pinned', () => {
        const parts = phasesShown(rows, { order: [] });
        expect(parts.map((g) => g.sid)).toEqual(['s1', 's2']);
    });
});

// FRM-618 slice D exit 4b (his o10, 17:30): the phases are the plan of the thread focused in antenna
describe("the pinned phases follow antenna's focus", () => {
    test('a focused thread shows its own plan alone', () => {
        const parts = phasesShown(rows, { focusedPid: 2, order: [] });
        expect(parts.map((g) => g.sid)).toEqual(['s2']);
    });

    test('a focus change swaps the plan', () => {
        const parts = phasesShown(rows, { focusedPid: 1, order: [] });
        expect(parts.map((g) => g.sid)).toEqual(['s1']);
    });

    test('a focused thread with no phases pins nothing', () => {
        const parts = phasesShown(rows, { focusedPid: 3, order: [] });
        expect(parts).toEqual([]);
    });

    test('a focus on no known thread (a plain terminal) pins every plan', () => {
        const parts = phasesShown(rows, { focusedPid: null, order: [] });
        expect(parts.map((g) => g.sid)).toEqual(['s1', 's2']);
    });
});
