import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { bandParts, durationText, skipWords, statsOf } from './fleet-stats.js';

// FRM-705 exits 1 and 4: the band reads stats.json's rows off a real `x fleet stats --json` answer (3 Dec 14:20, its
// fleet fields kept, byDima and byMod filled so the two winds differ)
const list = JSON.parse(
    readFileSync(join(import.meta.dirname, 'stats.json'), 'utf8'),
);
const answer = {
    data: {
        fleet: {
            emptyWakes: 33,
            parkedNowS: 127,
            parkedS: 116_618,
            pushed: 57,
            slipstreams: 123,
            winds: {
                askedAt65: 0,
                byDima: [61, 58],
                byMod: [66, 65, 65],
                bySelf: [55, 45, 55],
            },
        },
        hours: 24,
    },
    ok: true,
};

describe('the band', () => {
    test('draws the answer’s values, pushed and slipstreamed as one pair, the winds apart', () => {
        expect(bandParts(list, answer.data).map((p) => p.text)).toEqual([
            '⏳ 2 m parked now',
            '🅿️ 32 h 23 m parked',
            '🫥 33 empty wakes',
            '💨 57 pushed / 123 slipstreamed',
            '🐦‍🔥 2 by you · 3 by the mod',
        ]);
    });

    test('a row added to the list draws beside its group, one with no group alone', () => {
        const more = {
            ...list,
            rows: [
                ...list.rows,
                {
                    field: 'fleet.winds.bySelf',
                    group: 'winds',
                    label: 'by itself',
                    unit: 'length',
                },
                { field: 'hours', label: 'hours read', unit: 'count' },
            ],
        };
        const texts = bandParts(more, answer.data).map((p) => p.text);
        expect(texts).toContain('🐦‍🔥 2 by you · 3 by the mod · 3 by itself');
        expect(texts.at(-1)).toBe('24 hours read');
    });

    test('a field the answer lacks draws nothing, never a hole', () => {
        const fleet = { ...answer.data.fleet, emptyWakes: undefined };
        const texts = bandParts(list, { fleet }).map((p) => p.text);
        expect(texts.some((t) => t.includes('empty wakes'))).toBe(false);
        expect(texts).toHaveLength(4);
    });
});

test.each([
    [0, '<1 m'],
    [59, '<1 m'],
    [60, '1 m'],
    [3599, '59 m'],
    [3600, '1 h 0 m'],
    [116_618, '32 h 23 m'],
])('%i s reads «%s»', (s, text) => {
    expect(durationText(s)).toBe(text);
});

describe('his «leave out of parked» row', () => {
    const file = (value: unknown) =>
        JSON.stringify({ rows: { 'fleetStats.skip': value }, v: 1 });
    test.each([
        ['his words, trimmed', file(' crow , wing 2 ,'), ['crow', 'wing 2']],
        ['an empty row is crow', file(''), ['crow']],
        ['no row is crow', JSON.stringify({ rows: {}, v: 1 }), ['crow']],
        ['no file is crow', null, ['crow']],
        ['a file that does not parse is crow', '{', ['crow']],
        ['a value of another kind is crow', file(3), ['crow']],
    ])('%s', (_what, text, words) => {
        expect(skipWords(text)).toEqual(words);
    });
});

describe('a run of x, read', () => {
    test('its data when it answered', () => {
        expect(statsOf({ code: 0, stdout: JSON.stringify(answer) })).toEqual({
            data: answer.data,
            ok: true,
        });
    });

    test.each([
        ['x did not run', null],
        ['x exited 1', { code: 1, stdout: '' }],
        ['x answered no json', { code: 0, stdout: 'zsh: x not found' }],
        ['x answered with no fleet', { code: 0, stdout: '{"ok":false}' }],
    ])('«%s» when it failed', (reason, result) => {
        expect(statsOf(result)).toEqual({ ok: false, reason });
    });
});
