import { describe, expect, test } from 'vitest';

import { createFileEdits } from './file-edits.js';

/** one file of `{key: value}` rows; `write` refuses a text that moved, as herdr's does */
function disk() {
    const at = { text: '{}' };
    const inFile = createFileEdits();
    const door = {
        read: async () => at.text,
        write: async (next: string, expected: string | null) => {
            if (at.text !== expected) throw new Error('changed');
            at.text = next;
        },
    };
    return {
        at,
        door,
        rows: () => JSON.parse(at.text),
        save: (rows: object, when = 0, over: object = {}) =>
            inFile(
                { ...door, ...over },
                (was) =>
                    JSON.stringify({ ...JSON.parse(was ?? '{}'), ...rows }),
                when,
            ),
    };
}
const never = () => new Promise<never>(() => {});
const settle = () => new Promise((done) => setTimeout(done, 0));

describe('an edit whose copy closed or reloaded before its answer', () => {
    test('cut off before its write: it goes with the next one of the same moment', async () => {
        const w = disk();
        void w.save({ a: 1 }, 0, { read: never });
        await w.save({ b: 1 }, 10_000);
        expect(w.rows()).toEqual({ a: 1, b: 1 });
    });

    test('cut off, the next one asked for later than that: it never goes', async () => {
        const w = disk();
        void w.save({ a: 1 }, 0, { read: never });
        await w.save({ b: 1 }, 10_001);
        await w.save({ c: 1 }, 1);
        expect(w.rows()).toEqual({ b: 1, c: 1 });
    });

    test('its write landed and the file was changed since: the newer value stays', async () => {
        const w = disk();
        void w.save({ a: 1 }, 0, {
            write: (next: string) => {
                w.at.text = next;
                return never();
            },
        });
        await settle();
        w.at.text = '{"a":2}';
        await w.save({ b: 1 }, 1);
        expect(w.rows()).toEqual({ a: 2, b: 1 });
    });

    test('its write never reached the file: it goes with the next one', async () => {
        const w = disk();
        void w.save({ a: 1 }, 0, { write: never });
        await settle();
        await w.save({ b: 1 }, 1);
        expect(w.rows()).toEqual({ a: 1, b: 1 });
    });
});

test('an edit a write beside it took along answers the text it is in', async () => {
    const w = disk();
    let answer = (_text: string) => {};
    const slow = w.save({ a: 1 }, 0, {
        read: () =>
            new Promise((done) => {
                answer = done;
            }),
    });
    await w.save({ b: 1 }, 1);
    answer('{}');
    expect([JSON.parse(await slow), w.rows()]).toEqual([
        { a: 1, b: 1 },
        { a: 1, b: 1 },
    ]);
});

test('an edit slower than that to be read still lands, and says so only then', async () => {
    const w = disk();
    let answer = (_text: string) => {};
    let isFirst = true;
    const slow = w.save({ a: 1 }, 0, {
        read: () => {
            if (!isFirst) return Promise.resolve(w.at.text);
            isFirst = false;
            return new Promise((done) => {
                answer = done;
            });
        },
    });
    await w.save({ b: 1 }, 10_001);
    answer('{}');
    await slow;
    expect(w.rows()).toEqual({ a: 1, b: 1 });
});

test('two values of one row, the first refused by a writer outside as the second is read: the last one stays', async () => {
    const w = disk();
    let refuse = () => {};
    let isFirst = true;
    const first = w.save({ k: 2 }, 0, {
        write: (next: string, expected: string | null) => {
            if (!isFirst) return w.door.write(next, expected);
            isFirst = false;
            w.at.text = '{"theirs":1}';
            return new Promise((_done, fail) => {
                refuse = () => fail(new Error('changed'));
            });
        },
    });
    await settle();
    const second = w.save({ k: 3 }, 1);
    refuse();
    await Promise.all([first, second]);
    expect(w.rows()).toEqual({ k: 3, theirs: 1 });
});

test('the first is refused only after the second landed: the last value stays', async () => {
    const w = disk();
    let refuse = () => {};
    let isFirst = true;
    const first = w.save({ k: 1 }, 0, {
        write: (next: string, expected: string | null) => {
            if (!isFirst) return w.door.write(next, expected);
            isFirst = false;
            w.at.text = '{"theirs":1}';
            return new Promise((_done, fail) => {
                refuse = () => fail(new Error('changed'));
            });
        },
    });
    await settle();
    await w.save({ k: 2 }, 1);
    refuse();
    await first;
    expect(w.rows()).toEqual({ k: 2, theirs: 1 });
});

test('a dropped copy’s write that landed with this one in it: it is not put there twice', async () => {
    let text = '';
    const inFile = createFileEdits();
    const line = (n: number) => (was: string | null) => `${was ?? ''}${n}\n`;
    let answer = (_text: string) => {};
    let isFirst = true;
    const live = inFile(
        {
            read: () => {
                if (!isFirst) return Promise.resolve(text);
                isFirst = false;
                return new Promise((done) => {
                    answer = done;
                });
            },
            write: async (next) => {
                text = next;
            },
        },
        line(1),
        0,
    );
    void inFile(
        {
            read: async () => text,
            write: (next) => {
                text = next;
                return never();
            },
        },
        line(2),
        1,
    );
    await settle();
    answer(text);
    expect([await live, text]).toEqual(['1\n2\n', '1\n2\n']);
});
