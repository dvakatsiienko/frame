import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { bandParts, durationText, skipWords, statsOf } from './fleet-stats.js';

// FRM-705 exits 1 and 4: the band reads stats.json's rows off a real `x fleet stats --json` answer (3 Dec 14:20, its
// fleet fields kept, byDima and byMod filled so the two winds differ; asksOpened and reactions added for FRM-735)
const list = JSON.parse(
    readFileSync(join(import.meta.dirname, 'stats.json'), 'utf8'),
);
const answer = {
    data: {
        fleet: {
            asksOpened: 19,
            emptyWakes: 33,
            parkedNowS: 127,
            parkedS: 116_618,
            pushed: 57,
            reactions: 4,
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

// the line as it read before FRM-735, for the width row
const oldList = {
    groups: [
        { id: 'winds', join: ' · ', lead: '🐦‍🔥' },
        { id: 'sends', join: ' / ', lead: '💨' },
        { id: 'parked', join: ' ', lead: '🅿️' },
        { id: 'wakes', join: ' ', lead: '🫥' },
        { id: 'parked-now', join: ' ', lead: '⏳' },
    ],
    hours: 24,
    rows: [
        {
            field: 'fleet.parkedNowS',
            group: 'parked-now',
            label: 'parked now',
            unit: 'duration',
        },
        {
            field: 'fleet.parkedS',
            group: 'parked',
            label: 'parked',
            unit: 'duration',
        },
        {
            field: 'fleet.emptyWakes',
            group: 'wakes',
            label: 'empty wakes',
            unit: 'count',
        },
        {
            field: 'fleet.pushed',
            group: 'sends',
            label: 'pushed',
            unit: 'count',
        },
        {
            field: 'fleet.slipstreams',
            group: 'sends',
            label: 'slipstreamed',
            unit: 'count',
        },
        {
            field: 'fleet.winds.byDima',
            group: 'winds',
            label: 'by you',
            unit: 'length',
        },
        {
            field: 'fleet.winds.byMod',
            group: 'winds',
            label: 'by the mod',
            unit: 'length',
        },
    ],
};
// what the eye takes: an emoji is two cells, a joiner or variation selector none
const cells = (text: string) =>
    [...new Intl.Segmenter().segment(text)].reduce(
        (n, { segment }) =>
            n +
            (/\p{Extended_Pictographic}/u.test(segment) ? 2 : segment.length),
        0,
    );
const lineOf = (l: unknown) =>
    bandParts(l as never, answer.data)
        .map((p) => p.text)
        .join(' ');

describe('the band (FRM-735)', () => {
    test('one part per group, second winds, messages, parked, empty wakes', () => {
        expect(bandParts(list, answer.data).map((p) => p.text)).toEqual([
            '🐦‍🔥3 • 5',
            '🍕123 📣57 🪐19 🫟4',
            '🅿️32 h 23 m • 2 m',
            '🫥33',
        ]);
    });

    // dima, 8 Dec 16:53 and 16:55: the bar holds emoji and numbers, the hover names the area, then each number's words, lowercase
    test('the hover of each pill names its area, then one line a number', () => {
        expect(bandParts(list, answer.data).map((p) => p.tip)).toEqual([
            "second winds\n🐦‍🔥 3 auto second winds\n🐦‍🔥 5 by hand (yours or the thread's own)",
            'messages\n🍕 123 slipstreamed\n📣 57 pushed\n🪐 19 orbit asks\n🫟 4 reactions',
            'parked\n🅿️ total: 32 h 23 m\n🅿️ now: 2 m',
            'empty wakes\n🫥 33 turns a member, task or the mod started for nothing',
        ]);
    });

    test('no word appears twice on the line', () => {
        const words = lineOf(list)
            .split(/\s+/)
            .filter((w) => /^\p{L}+$/u.test(w) && w !== 'h' && w !== 'm');
        expect(words).toEqual([...new Set(words)]);
    });

    test('a summed piece missing one of its fields is left out, never a part sum', () => {
        const winds = { ...answer.data.fleet.winds, bySelf: undefined };
        const fleet = { ...answer.data.fleet, winds };
        expect(bandParts(list, { fleet }).map((p) => p.text)[0]).toBe('🐦‍🔥3');
    });

    test('a field the answer lacks leaves its piece out, never a 0', () => {
        const fleet = {
            ...answer.data.fleet,
            asksOpened: undefined,
            reactions: undefined,
        };
        expect(bandParts(list, { fleet }).map((p) => p.text)[1]).toBe(
            '🍕123 📣57',
        );
    });

    test('a row added to the list draws in its group, one with no group alone after them', () => {
        const more = {
            ...list,
            rows: [
                { field: 'hours', label: 'hours read', unit: 'count' },
                ...list.rows,
                {
                    field: 'fleet.keepHot',
                    group: 'winds',
                    label: 'kept hot',
                    unit: 'count',
                },
            ],
        };
        const texts = bandParts(more, {
            ...answer.data,
            fleet: { ...answer.data.fleet, keepHot: 2 },
        }).map((p) => p.text);
        expect(texts[0]).toBe('🐦‍🔥3 • 5 • 2 kept hot');
        expect(texts.at(-1)).toBe('24 hours read');
    });

    // in px at the band's 11.8 px text (a cell about 7 px): the old parts sat 16 px apart, each new pill adds 9 px a side
    // and sits 8 px from the next (main.js)
    test('the line reads shorter than the one before it, pill edges counted', () => {
        const width = (l: unknown, edge: number, gap: number) => {
            const n = bandParts(l as never, answer.data).length;
            return cells(lineOf(l)) * 7 + n * edge + (n - 1) * gap;
        };
        expect(width(list, 18, 8)).toBeLessThan(width(oldList, 0, 16));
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
