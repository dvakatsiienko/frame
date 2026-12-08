import { describe, expect, test } from 'vitest';

import { paceOf } from '../../../../.claude/plugin-x/mods/x-mod-stash/hooks/pace.ts';
import * as band from './band.js';

const NOW = Date.UTC(2026, 11, 8, 12, 0);
const HOUR = 3600 * 1000;
const usage = (fiveHour: unknown) => ({
    rate_limits: {
        ...(fiveHour === undefined ? {} : { five_hour: fiveHour }),
        seven_day: { resets_at: (NOW + 99 * HOUR) / 1000, used_percentage: 3 },
    },
    written_at: NOW / 1000,
});
const METERS = { context: 40, isStale: false, wait: null, week: 3 };
// one hour of the window gone: x-mod-stash's pace is 20 %
const oneHourIn = (used: number) =>
    usage({ resets_at: (NOW + 4 * HOUR) / 1000, used_percentage: used });
const rowsOf = (file: unknown) =>
    band.meterRows(METERS, band.fiveHourOf(file, NOW));

describe('the 5h row on the chat band', () => {
    test('24 % an hour in is 4 over the pace: red «-4%»', () => {
        expect(rowsOf(oneHourIn(24))[0]).toMatchObject({
            isOver: true,
            name: '5h',
            pace: '🪫 -4%',
            pct: 24,
        });
    });

    test('16 % an hour in is 4 under the pace: green «+4%»', () => {
        expect(rowsOf(oneHourIn(16))[0]).toMatchObject({
            isOver: false,
            pace: '🔋 +4%',
        });
    });

    test.each([
        ['absent', undefined],
        ['null', null],
    ])('a 5-hour window %s draws no 5h row', (_, five) => {
        expect(rowsOf(usage(five)).map((r) => r.name)).toEqual(['ctx', 'week']);
    });

    test('the reading holds still within a minute, so the band draws no more than ⏳ moves', () => {
        const file = oneHourIn(24);
        expect(band.fiveHourOf(file, NOW + 1_000)).toEqual(
            band.fiveHourOf(file, NOW + 30_000),
        );
    });

    test('the pace is x-mod-stash’s on the same inputs', () => {
        for (const left of [0.5, 1.75, 3, 4.9]) {
            const resetsAt = NOW + left * HOUR;
            const read = band.fiveHourOf(
                usage({ resets_at: resetsAt / 1000, used_percentage: 50 }),
                NOW,
            );
            expect(read?.gap).toBe(Math.round(50 - paceOf(resetsAt, NOW)));
        }
    });

    test('the rows read 5h, context, weekly, the 5h with its time to reset', () => {
        const rows = rowsOf(oneHourIn(24));
        expect(rows.map((r) => r.name)).toEqual(['5h', 'ctx', 'week']);
        expect(rows[0]?.reset).toBe('⏳ 4h 0m');
    });
});
