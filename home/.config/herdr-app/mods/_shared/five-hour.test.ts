import { describe, expect, test, vi } from 'vitest';

import { paceOf } from '../../../../.claude/plugin-x/mods/x-mod-stash/hooks/waker.ts';
import { meterRows } from '../x-herdr-chat/band.js';
import { fiveHourOf, fivePace, idleWords } from './five-hour.js';

vi.mock('herdr', () => ({ home: () => '/nowhere' }));

const NOW = Date.UTC(2026, 11, 8, 12, 0);
const HOUR = 3600 * 1000;
const usage = (fiveHour: unknown) => ({
    rate_limits: {
        ...(fiveHour === undefined ? {} : { five_hour: fiveHour }),
        seven_day: { resets_at: (NOW + 99 * HOUR) / 1000, used_percentage: 3 },
    },
    written_at: NOW / 1000,
});
// one hour of the window gone: x-mod-stash's pace is 20 %
const oneHourIn = (used: number) =>
    usage({ resets_at: (NOW + 4 * HOUR) / 1000, used_percentage: used });
const paceOfFile = (file: unknown) => fivePace(fiveHourOf(file, NOW));

describe('how long a pause brings the pace back (FRM-767)', () => {
    test.each([
        ['⌚ 30 min until on pace', 30],
        ['⌚ 34 min until on pace', 31.3],
        ['⌚ on pace', 20.3],
        ['⌚ 1h 30m until on pace', 50],
        ['⌚ 2h until on pace', 60],
        ['⌚ on pace', 20],
        ['⌚ on pace', 12],
    ])('%s at %d % an hour in', (words, used) => {
        expect(idleWords(fiveHourOf(oneHourIn(used), NOW))).toBe(words);
    });

    // 40 min in the pace is 13.33 %, shown as 13: 24.6 % used is 11.27 over, 33.8 min, where the shown 12 would say 36
    test('it counts the raw share, never the rounded one', () => {
        const resetsAt = (NOW + 260 * 60_000) / 1000;
        const five = fiveHourOf(
            usage({ resets_at: resetsAt, used_percentage: 24.6 }),
            NOW,
        );
        expect([five?.gap, idleWords(five)]).toEqual([
            12,
            '⌚ 34 min until on pace',
        ]);
    });

    // 61.2 min in, the pace is 20.4 % and shown as 20, so 20.5 % used is «1% over» and only 0.3 min of pause
    test('a gap shown over the pace never reads «on pace»', () => {
        const resetsAt = (NOW + 238.8 * 60_000) / 1000;
        const five = fiveHourOf(
            usage({ resets_at: resetsAt, used_percentage: 20.5 }),
            NOW,
        );
        expect([five?.gap, idleWords(five)]).toEqual([
            1,
            '⌚ 1 min until on pace',
        ]);
    });

    test('with no pace known it says nothing', () => {
        const past = usage({
            resets_at: (NOW - HOUR) / 1000,
            used_percentage: 9,
        });
        expect([
            idleWords(null),
            idleWords(fiveHourOf(usage({ used_percentage: 9 }), NOW)),
            idleWords(fiveHourOf(past, NOW)),
        ]).toEqual([null, null, null]);
    });
});

describe('the 5h pace beside the window', () => {
    test('24 % an hour in is 4 over the pace: red «-4%»', () => {
        expect(paceOfFile(oneHourIn(24))).toMatchObject({
            isOver: true,
            pace: '-4%',
        });
    });

    test('16 % an hour in is 4 under the pace: green «+4%»', () => {
        expect(paceOfFile(oneHourIn(16))).toMatchObject({
            isOver: false,
            pace: '+4%',
        });
    });

    test('a window whose reset passed reads 0, with no pace and no reset time', () => {
        const passed = usage({
            resets_at: (NOW - HOUR) / 1000,
            used_percentage: 64,
        });
        expect(fiveHourOf(passed, NOW)).toEqual({
            gap: null,
            idle: null,
            pace: null,
            pct: 0,
            resetsIn: null,
        });
    });

    test('right on the pace reads green «+0%», as the cc band does', () => {
        expect(paceOfFile(oneHourIn(20))).toMatchObject({
            isOver: false,
            pace: '+0%',
        });
    });

    test('the time to reset reads in hours and minutes', () => {
        expect(paceOfFile(oneHourIn(24)).reset).toBe('4h 0m');
    });

    test.each([
        ['absent', undefined],
        ['null', null],
    ])('a 5-hour window %s gives no pace and no reading', (_, five) => {
        expect(fiveHourOf(usage(five), NOW)).toBeNull();
        expect(paceOfFile(usage(five))).toEqual({
            isOver: false,
            pace: null,
            reset: null,
        });
    });

    test('the reading holds still within a minute, so a bar draws no more than ⏳ moves', () => {
        const file = oneHourIn(24);
        expect(fiveHourOf(file, NOW + 1_000)).toEqual(
            fiveHourOf(file, NOW + 30_000),
        );
    });

    test('the gap is x-mod-stash’s on the same inputs', () => {
        for (const left of [0.5, 1.75, 3, 4.9]) {
            const resetsAt = NOW + left * HOUR;
            const read = fiveHourOf(
                usage({ resets_at: resetsAt / 1000, used_percentage: 50 }),
                NOW,
            );
            expect(read?.gap).toBe(Math.round(50 - paceOf(resetsAt, NOW)));
        }
    });
});

describe('the chat band’s meters', () => {
    const meters = { context: 40, week: 3 };

    test('read 5h, context, weekly, the 5h red over the pace', () => {
        const rows = meterRows(meters, fiveHourOf(oneHourIn(24), NOW));
        expect(rows.map((r) => [r.name, r.pct, r.isOver])).toEqual([
            ['5h', 24, true],
            ['ctx', 40, undefined],
            ['week', 3, undefined],
        ]);
    });

    test('with no 5h window, only context and weekly', () => {
        expect(
            meterRows(meters, fiveHourOf(usage(undefined), NOW)).map(
                (r) => r.name,
            ),
        ).toEqual(['ctx', 'week']);
    });
});
