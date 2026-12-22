import { expect, test } from 'vitest';

import { leftKeys } from './left-keys.js';

const DAY = 24 * 60 * 60 * 1000;
const storeOf = (kept: Record<string, string>) => ({
    getItem: (key: string) => kept[key] ?? null,
    key: (i: number) => Object.keys(kept)[i] ?? null,
    get length() {
        return Object.keys(kept).length;
    },
    removeItem: (key: string) => {
        delete kept[key];
    },
    setItem: (key: string, value: string) => {
        kept[key] = value;
    },
});
const row = (sid: string, ids: string[]) => ({
    asks: ids.map((id) => ({ id })),
    hiddenAsks: [],
    isKnown: true,
    phases: [],
    sid,
});

test.each([
    [
        'words of an ask that left, with no box drawn',
        { 'steer:a:o1': 'x' },
        ['a:o1'],
    ],
    ['words of an ask still open', { 'steer:a:o2': 'x' }, []],
    ['o1 beside o12', { 'steer:a:o1': 'x', 'steer:a:o2': 'x' }, ['a:o1']],
    ['only its files are left', { 'steer-files:a:o1': '["/p"]' }, ['a:o1']],
    ['a tick on a plan that left', { 'plan-sent:a': '{}' }, ['a:plan']],
    ['another key of the store', { seen: '{}' }, []],
])('a thread in the read: %s', (_what, kept, left) => {
    expect(leftKeys(storeOf(kept), [row('a', ['o2', 'o12'])], 0)).toEqual(left);
});

test('a thread no read finds keeps his words a week, then lets them go', () => {
    const store = storeOf({ 'steer:gone:o1': 'x' });
    const at = (now: number) => leftKeys(store, [], now, ['gone:o3']);
    expect([at(DAY), at(7 * DAY), at(8 * DAY)]).toEqual([
        [],
        [],
        ['gone:o1', 'gone:o3'],
    ]);
});

test('a thread that came back starts its week again', () => {
    const store = storeOf({ 'steer:a:o1': 'x' });
    leftKeys(store, [], DAY);
    leftKeys(store, [row('a', ['o1'])], 5 * DAY);
    expect([
        leftKeys(store, [], 6 * DAY),
        leftKeys(store, [], 9 * DAY),
    ]).toEqual([[], []]);
});

test('stamps that do not parse start anew', () => {
    const store = storeOf({ away: '{"a":', 'steer:a:o1': 'x' });
    expect(leftKeys(store, [], 9 * DAY)).toEqual([]);
});
