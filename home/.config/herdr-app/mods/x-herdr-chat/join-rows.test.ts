import { beforeEach, expect, test } from 'vitest';

import { createJoinRows, createKeyedTurns } from './join-rows.js';

// the one row both the quill's mark and a note are: magic.test.ts and notes.test.ts hold what each makes of an answer
const FILE = '/j/s1.jsonl';
function world() {
    const at = {
        /** the join file, by its lines */
        file: '',
        isLocked: false,
        joins: {} as { joined?: string[]; taken?: string[] },
        /** run as a write is made, before it lands */
        onWrite: () => {},
        writes: 0,
    };
    let now = 0;
    const rows = createJoinRows({
        dir: '/j',
        io: {
            breakLock: async () => false,
            lock: async () => !at.isLocked,
            lockAge: async () => 0,
            now: () => now,
            read: async (path) => (path === FILE ? at.file : null),
            sleep: async (ms) => {
                now += ms;
            },
            unlock: async () => {},
            write: async (_path, text) => {
                at.onWrite();
                at.writes += 1;
                at.file = text;
            },
        },
    });
    return {
        at,
        rows,
        takeBack: (id = 'a') => rows.takeBack('s1', id, () => at.joins),
        texts: () =>
            at.file
                .split('\n')
                .filter(Boolean)
                .map((l) => JSON.parse(l).text),
    };
}
let w: ReturnType<typeof world>;
beforeEach(() => {
    w = world();
});

test('a row added, reworded and taken back in one breath: each after the one before', async () => {
    const answers = await Promise.all([
        w.rows.add('s1', 'a', 'one'),
        w.rows.reword('s1', 'a', () => ({ text: 'one, two' })),
        w.takeBack(),
    ]);
    expect(answers).toEqual([true, true, 'out']);
    expect([w.at.writes, w.texts()]).toEqual([3, []]);
});

test('an edit waiting behind another writes what stands when its turn comes', async () => {
    await w.rows.add('s1', 'a', 'one');
    let words = 'one, two';
    const edits = [
        w.rows.reword('s1', 'a', () => ({ text: words })),
        w.rows.reword('s1', 'a', () => ({ text: words })),
    ];
    words = 'one, two, three';
    await Promise.all(edits);
    expect(w.texts()).toEqual(['one, two, three']);
});

test.each([
    ['taking it now', { taken: ['a'] }],
    ['done with it', { joined: ['a'] }],
])('a turn %s keeps the row, the file untouched', async (_what, joins) => {
    await w.rows.add('s1', 'a', 'one');
    w.at.joins = joins;
    expect(await w.takeBack()).toBe('taken');
    expect(w.texts()).toEqual(['one']);
});

test('a turn that takes it as the file is written has it', async () => {
    await w.rows.add('s1', 'a', 'one');
    w.at.onWrite = () => {
        w.at.joins = { taken: ['a'] };
    };
    expect(await w.takeBack()).toBe('taken');
});

test('a row another writer took out is a turn’s, a file kept by one is held', async () => {
    expect(await w.takeBack()).toBe('taken');
    await w.rows.add('s1', 'a', 'one');
    w.at.isLocked = true;
    expect(await w.takeBack()).toBe('held');
    w.at.isLocked = false;
    expect(await w.takeBack()).toBe('out');
});

test('a row whose write never landed is out, asked once', async () => {
    w.at.isLocked = true;
    expect(
        await Promise.all([w.rows.add('s1', 'a', 'one'), w.takeBack()]),
    ).toEqual([false, 'out']);
    expect(await w.takeBack()).toBe('held');
});

test('keyed work starts in the same step, and a throw stops nothing behind it', async () => {
    const turns = createKeyedTurns();
    const log: string[] = [];
    const first = turns.run('k', async () => {
        log.push('first');
        throw new Error('no');
    });
    turns.run('other', async () => log.push('other'));
    const second = turns.run('k', async () => log.push('second'));
    expect([log, turns.has('k')]).toEqual([['first', 'other'], true]);
    await expect(first).rejects.toThrow('no');
    await second;
    await Promise.resolve();
    expect([log.at(-1), turns.has('k')]).toEqual(['second', false]);
});
