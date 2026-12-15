import { describe, expect, test } from 'vitest';

import { WIND, meterLevel, windOf } from '../_shared/wind-lines.js';

// FRM-618 rider E1: the context meter turns amber where the second wind notices (55 %) and red where it must (65 %)
describe('the context meter', () => {
    test('calm under the notice, warm from it, hot from the must', () => {
        expect([0, 54, 55, 64, 65, 100].map((p) => meterLevel(p))).toEqual([
            'calm',
            'calm',
            'warm',
            'warm',
            'hot',
            'hot',
        ]);
    });

    test('his own second wind lines move the colours', () => {
        const wind = { must: 80, notice: 70 };
        expect([69, 70, 80].map((p) => meterLevel(p, wind))).toEqual([
            'calm',
            'warm',
            'hot',
        ]);
    });

    test('the lines are the pair the stash applies; a missing or unfit one is its default', () => {
        const store = (applied: object) => JSON.stringify({ applied, v: 1 });
        expect(windOf(store({ 'wind-at': 80, 'wind-notice': 70 }))).toEqual({
            must: 80,
            notice: 70,
        });
        expect(windOf(store({ 'wind-at': 'x' }))).toEqual(WIND);
        expect(windOf('{oops')).toEqual(WIND);
        expect(windOf(null)).toEqual(WIND);
    });
});
