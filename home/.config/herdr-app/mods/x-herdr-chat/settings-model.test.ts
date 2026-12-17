import { describe, expect, test } from 'vitest';

import { AFK_ENDS, needsAfkTypedPress } from './afk-typed.js';
import { orbitNoteDefaults, pages, rowWords } from './settings-model.js';
import { settingsText } from './settings-store.js';

const rowOf = (key: string) => {
    const row = pages
        .flatMap((page) => page.groups.flatMap((group) => group.rows))
        .find((candidate) => candidate.key === key);
    if (!row) throw new Error(`no row ${key}`);
    return row;
};

describe('a second wind note is titled by when its thread reads it', () => {
    test('with nothing stored the titles carry the default lines', () => {
        expect(rowWords(rowOf('stash.wind.text.notice'), {}).title).toBe(
            'at 55 % context: the heads-up',
        );
        expect(rowWords(rowOf('stash.wind.text.at'), {}).title).toBe(
            'at 65 % context: the must',
        );
    });

    test("a moved line moves the title of its note, and the line named in the other note's why", () => {
        const values = { 'stash.wind.must': 70, 'stash.wind.notice': 45 };
        expect(rowWords(rowOf('stash.wind.text.notice'), values)).toEqual({
            title: 'at 45 % context: the heads-up',
            why: '{fill} = context now, {wind} = the 70 % line',
        });
    });

    test('a row with no number in its words reads as written', () => {
        expect(rowWords(rowOf('stash.wind.text.press'), {}).title).toBe(
            'when you press 🐦‍🔥',
        );
    });
});

describe('the three orbit notes', () => {
    const keys = [
        'stash.orbit.text.tick',
        'stash.orbit.text.plan-stale',
        'stash.orbit.text.lane-stale',
    ];

    test('each is a text row on the Claude Code mods page, empty by default, with a built-in line to show', () => {
        const cc = pages.find((page) => page.id === 'cc');
        const rows = cc?.groups.flatMap((group) => group.rows) ?? [];
        expect(
            keys.map((key) => {
                const row = rows.find((candidate) => candidate.key === key);
                return [
                    row?.control.kind,
                    row?.default,
                    !!orbitNoteDefaults[key],
                ];
            }),
        ).toEqual(keys.map(() => ['text', '', true]));
    });

    test('a placeholder in a why reads as written, never as a row value', () => {
        expect(rowWords(rowOf('stash.orbit.text.tick'), {}).why).toContain(
            '{n} = how many asks',
        );
    });
});

// x-mod-stash's second-wind store holds five notes (`WIND_ROWS` in its wind-store.ts): each has its box here
test('every second wind note the stash keeps has its row on the Claude Code mods page', () => {
    const cc = pages.find((page) => page.id === 'cc');
    const keys = (cc?.groups.flatMap((group) => group.rows) ?? [])
        .filter((row) => row.key.startsWith('stash.wind.text.'))
        .map((row) => row.key);
    expect(keys).toEqual([
        'stash.wind.text.notice',
        'stash.wind.text.at',
        'stash.wind.text.at.coordinator',
        'stash.wind.text.propose',
        'stash.wind.text.press',
    ]);
});

// FRM-729 slice H: the default keep-hot cool-off is a cc mods row x-mod-stash reads from the shelf file
test('the 🔥 keep hot default lands in the shelf file x-mod-stash reads', () => {
    const row = rowOf('stash.hot.hours');
    const text = settingsText([row], null, { 'stash.hot.hours': 8 });
    expect([row.default, JSON.parse(text).rows['stash.hot.hours']]).toEqual([
        5, 8,
    ]);
});

test('«AFK ends» sits under «AFK grace», on send by default; only its first-letter option writes a press (FRM-755)', () => {
    const rows = pages.flatMap((p) => p.groups.flatMap((g) => g.rows));
    const at = rows.findIndex((r) => r.key === AFK_ENDS);
    const row = rows[at];
    const afk = { at: 1, on: true };
    const control = row.control as { options: { value: string }[] };
    expect([
        rows[at - 1].key,
        needsAfkTypedPress(row.default, afk, null),
        control.options.map((o) => needsAfkTypedPress(o.value, afk, null)),
    ]).toEqual(['stash.afk.grace', false, [false, true]]);
});

// FRM-654 B: a look card and a test card, each its emoji, its colour and how a thread writes one
describe('the orbit cards group', () => {
    const group = pages
        .find((page) => page.id === 'cc')
        ?.groups.find((g) => g.heading === '🪐 orbit cards');

    test('holds emoji, colour and instructions for look then test, each at today’s value', () => {
        expect(
            group?.rows.map((r) => [r.key, r.control.kind, r.default]),
        ).toEqual([
            ['stash.orbit.look.emoji', 'emoji', '👀'],
            ['orbit.look.color', 'choice', 'ansi5'],
            ['stash.orbit.look.how', 'text', ''],
            ['stash.orbit.test.emoji', 'emoji', '🧪'],
            ['orbit.test.color', 'choice', 'ansi6'],
            ['stash.orbit.test.how', 'text', ''],
        ]);
    });

    test('an instructions box shows the stash’s own line while its row is empty', () => {
        expect(orbitNoteDefaults['stash.orbit.look.how']).toBe(
            'say where he looks and the one thing to judge',
        );
        expect(orbitNoteDefaults['stash.orbit.test.how']).toMatch(
            /^say what he presses/,
        );
    });

    test('a colour or instructions title leads with the emoji he set', () => {
        const values = { 'stash.orbit.look.emoji': '🔍' };
        expect(rowWords(rowOf('orbit.look.color'), values).title).toBe(
            '🔍 look card colour',
        );
        expect(rowWords(rowOf('stash.orbit.test.how'), {}).title).toBe(
            '🧪 how a test ask is written',
        );
    });
});

// dima, 10 Dec 10:37: «ideally a setting description is not longer than one line»; 80 characters fit beside a control
test('every description fits one line', () => {
    const long = pages
        .flatMap((page) => page.groups.flatMap((group) => group.rows))
        .filter((row) => (rowWords(row, {}).why ?? '').length > 80);
    expect(long.map((row) => row.key)).toEqual([]);
});

// FRM-762: a restyle of the window moves no row: its pages, groups and rows stay as they were
test('the settings pages list their groups and rows as before the restyle', () => {
    expect(
        pages.map((p) => [
            p.id,
            p.groups.map((g) => [g.heading, g.rows.map((r) => r.key)]),
        ]),
    ).toMatchSnapshot();
});
