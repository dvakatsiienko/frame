import { expect, test } from 'vitest';

import { reactionJoinRow as golden } from '../../../../.claude/plugin-x/mods/x-mod-stash/tests/fixtures/reaction-join-row.ts';
import {
    REACT_SEVEN,
    frequentOf,
    hisOn,
    ownReactionsOf,
    pickOp,
    reactionRow,
    reactionRowsOf,
    toggleOwn,
} from './his-reactions.js';
import { takenIds } from './joins.js';

const row = (op: 'add' | 'remove', emoji: string, id: string) =>
    reactionRow({ at: 1, emoji, firstWords: 'words', messageId: 'm1', op }, id);
const text = (...rows: object[]) =>
    rows.map((r) => `${JSON.stringify(r)}\n`).join('');

test('a reaction row is the stash’s golden row, key for key and kind for kind', () => {
    const { id, ...it } = golden;
    expect(JSON.stringify(reactionRow(it, id))).toBe(JSON.stringify(golden));
});

test('a join file’s reaction rows read back, his typed rows and a broken line left out', () => {
    const file = `${text({ id: 'j1', text: 'his words' }, golden)}{\n`;
    expect(reactionRowsOf(file).map((r) => r.id)).toEqual([golden.id]);
});

test.each([
    ['nothing yet: an add', [], [], 'add'],
    ['his add no turn took: a remove', [row('add', '👍', 'r1')], [], 'remove'],
    [
        'his add a turn joined: nothing, it stays',
        [row('add', '👍', 'r1')],
        ['r1'],
        null,
    ],
    [
        'an add then its remove: an add again',
        [row('add', '👍', 'r1'), row('remove', '👍', 'r2')],
        [],
        'add',
    ],
])('%s', (_case, rows, joined, op) => {
    expect(pickOp(reactionRowsOf(text(...rows)), joined, 'm1', '👍')).toBe(op);
});

test('his emojis on a message: the last row of each decides', () => {
    const rows = reactionRowsOf(
        text(
            row('add', '👍', 'r1'),
            row('add', '🎉', 'r2'),
            row('remove', '👍', 'r3'),
        ),
    );
    expect(hisOn(rows, 'm1')).toEqual(['🎉']);
    expect(hisOn(rows, 'other')).toEqual([]);
});

test('his own bubble’s reaction toggles and reads back from its file', () => {
    const on = toggleOwn([], 'm9', '🎉');
    expect(ownReactionsOf(JSON.stringify(on))).toEqual([
        { emoji: '🎉', messageId: 'm9' },
    ]);
    expect(toggleOwn(on, 'm9', '🎉')).toEqual([]);
    expect(ownReactionsOf('{')).toEqual([]);
});

test('the picker opens on his seven, then what he picks most', () => {
    expect(frequentOf({ '👍': 9, '🔥': 2, '🙏': 5 })).toEqual([
        ...REACT_SEVEN,
        '🙏',
        '🔥',
    ]);
});

test('his add a running turn is taking stays: a second pick writes nothing', () => {
    const rows = reactionRowsOf(text(row('add', '👍', 'r1')));
    expect(pickOp(rows, takenIds({ taken: ['r1'] }), 'm1', '👍')).toBe(null);
});

test('a toned 👍 is the same reaction as a plain one, as the stash keys it', () => {
    const rows = reactionRowsOf(text(row('add', '👍', 'r1')));
    expect(pickOp(rows, [], 'm1', '👍🏽')).toBe('remove');
    const off = reactionRowsOf(
        text(row('add', '👍', 'r1'), row('remove', '👍🏽', 'r2')),
    );
    expect(hisOn(off, 'm1')).toEqual([]);
});
