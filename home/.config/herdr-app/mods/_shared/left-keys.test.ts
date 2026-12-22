import { expect, test } from 'vitest';

import { leftKeys } from './left-keys.js';

const HOUR = 60 * 60 * 1000;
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

/** a read an hour, `hours` of them */
const readsFor = (
    store: ReturnType<typeof storeOf>,
    hours: number,
    from: number,
    rows: ReturnType<typeof row>[] = [],
) => {
    let left: string[] = [];
    for (let i = 0; i < hours; i++)
        left = leftKeys(store, rows, from + i * HOUR, ['gone:o3']);
    return left;
};

test('a thread no read finds for a week lets his words go', () => {
    const store = storeOf({ 'steer:gone:o1': 'x' });
    expect(readsFor(store, 168, 0)).toEqual([]);
    expect(readsFor(store, 1, 168 * HOUR)).toEqual(['gone:o1', 'gone:o3']);
});

test.each([
    ['the mac slept eight days', 8 * 24 * HOUR],
    ['the clock was set back', -HOUR],
])('%s: one read clears nothing', (_what, later) => {
    const store = storeOf({ 'steer:gone:o1': 'x' });
    readsFor(store, 1, 0);
    expect(readsFor(store, 1, later)).toEqual([]);
});

test('a thread that came back starts its week again', () => {
    const store = storeOf({ 'steer:gone:o1': 'x' });
    readsFor(store, 160, 0);
    readsFor(store, 1, 160 * HOUR, [row('gone', ['o1', 'o3'])]);
    expect(readsFor(store, 160, 161 * HOUR)).toEqual([]);
});

test('a record that does not parse starts anew', () => {
    const store = storeOf({ away: '{"at":', 'steer:a:o1': 'x' });
    expect(leftKeys(store, [], 9 * HOUR)).toEqual([]);
});
