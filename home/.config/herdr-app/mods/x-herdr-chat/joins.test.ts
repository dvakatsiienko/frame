import { describe, expect, test } from 'vitest';

import {
    JOIN_LOCK_STALE_MS,
    JOIN_TAKE_MS,
    appendJoin,
    backTexts,
    dropJoin,
    joinStatus,
    joinedTexts,
    pushReason,
    retextJoin,
    takeOutJoin,
} from './joins.js';

const LOCK = '/j/s1.jsonl.lock';
// a join file and its lock dir in memory, on a fake clock
function fakeIo({
    isLockHeld = false,
    isWriteRefused = false,
    lockAgeMs = 0,
} = {}) {
    const files = new Map<string, string>();
    const locks = new Set<string>(isLockHeld ? [LOCK] : []);
    // a lock standing at the start is as old as the test says, one taken since is fresh
    const fresh = new Set<string>();
    let clock = 0;
    return {
        files,
        io: {
            lock: async (path: string) => {
                if (locks.has(path)) return false;
                locks.add(path);
                fresh.add(path);
                return true;
            },
            lockAge: async (path: string) =>
                locks.has(path) ? (fresh.has(path) ? 0 : lockAgeMs) : null,
            move: async (from: string, to: string) => {
                if (!locks.delete(from)) return false;
                locks.add(to);
                return true;
            },
            now: () => clock,
            read: async (path: string) => files.get(path) ?? null,
            sleep: async (ms: number) => {
                clock += ms;
            },
            unlock: async (path: string) => {
                locks.delete(path);
            },
            // herdr's writeTextFile: written only over the text it was read as, null for a new file
            write: async (
                path: string,
                text: string,
                expected: string | null,
            ) => {
                if (isWriteRefused) throw new Error('refused');
                if ((files.get(path) ?? null) !== expected)
                    throw new Error('stale');
                files.set(path, text);
            },
        },
        locks,
    };
}

describe('a click joins: one row in the thread’s join file, under its lock (FRM-564)', () => {
    test('writes one row with its id and text', async () => {
        const { files, io, locks } = fakeIo();
        expect(await appendJoin(io, '/j/s1.jsonl', 'a1', 'ship it')).toBe(true);
        expect(files.get('/j/s1.jsonl')).toBe('{"id":"a1","text":"ship it"}\n');
        expect(locks.size).toBe(0);
    });
    test('two clicks before one turn: both rows, in order', async () => {
        const { files, io } = fakeIo();
        await appendJoin(io, '/j/s1.jsonl', 'a1', 'one');
        await appendJoin(io, '/j/s1.jsonl', 'a2', 'two');
        expect(files.get('/j/s1.jsonl')).toBe(
            '{"id":"a1","text":"one"}\n{"id":"a2","text":"two"}\n',
        );
    });
    test('the lock held elsewhere: retried about 2 s, then refused, nothing written', async () => {
        const { files, io } = fakeIo({ isLockHeld: true });
        expect(await appendJoin(io, '/j/s1.jsonl', 'a1', 'x')).toBe(false);
        expect(io.now()).toBeGreaterThanOrEqual(2000);
        expect(io.now()).toBeLessThan(2500);
        expect(files.size).toBe(0);
    });
    test('a lock a crash left, older than the age both sides agree on, is broken and the row written', async () => {
        const { files, io, locks } = fakeIo({
            isLockHeld: true,
            lockAgeMs: JOIN_LOCK_STALE_MS,
        });
        expect(await appendJoin(io, '/j/s1.jsonl', 'a1', 'x')).toBe(true);
        expect(files.get('/j/s1.jsonl')).toBe('{"id":"a1","text":"x"}\n');
        expect(locks.size).toBe(0);
    });
    // x-mod-stash's own row (FRM-555 step 130), on this side of the lock
    test('a stale lock the stash breaks first is never broken twice: its fresh lock stands', async () => {
        const { files, io, locks } = fakeIo({
            isLockHeld: true,
            lockAgeMs: JOIN_LOCK_STALE_MS,
        });
        let reads = 0;
        const raced = {
            ...io,
            // the age is read stale, then the stash breaks the lock and takes it before this side's next step
            lockAge: async (path: string) => {
                const age = await io.lockAge(path);
                if (path === LOCK && ++reads === 1) {
                    await io.unlock(LOCK);
                    await io.lock(LOCK);
                }
                return age;
            },
        };
        expect(await appendJoin(raced, '/j/s1.jsonl', 'a1', 'x')).toBe(false);
        expect([...locks]).toEqual([LOCK]);
        expect(files.size).toBe(0);
    });
    test('a breaker a crash left is cleared, then the stale lock is broken', async () => {
        const { io, locks } = fakeIo({
            isLockHeld: true,
            lockAgeMs: JOIN_LOCK_STALE_MS,
        });
        locks.add(`${LOCK}.break`);
        expect(await appendJoin(io, '/j/s1.jsonl', 'a1', 'x')).toBe(true);
        expect(locks.size).toBe(0);
    });
    test('a lock younger than that age is waited on, never broken', async () => {
        const { files, io } = fakeIo({
            isLockHeld: true,
            lockAgeMs: JOIN_LOCK_STALE_MS - 1,
        });
        expect(await appendJoin(io, '/j/s1.jsonl', 'a1', 'x')).toBe(false);
        expect(files.size).toBe(0);
    });
    test('a refused write answers false and lets the lock go', async () => {
        const { io, locks } = fakeIo({ isWriteRefused: true });
        expect(await appendJoin(io, '/j/s1.jsonl', 'a1', 'x')).toBe(false);
        expect(locks.size).toBe(0);
    });
});

describe('where a join stands, read off the thread’s herdr state', () => {
    const joins = { joined: ['a1'], push: [] as string[], waiting: ['a2'] };
    test('joined once the turn that took it completed', () => {
        expect(joinStatus(joins, 'a1', 0, 1000)).toBe('joined');
    });
    test('still waiting while the thread lists it', () => {
        expect(joinStatus(joins, 'a2', 0, JOIN_TAKE_MS + 1)).toBe('waiting');
    });
    test('pending until the state lists it', () => {
        expect(joinStatus(joins, 'a3', 0, 1000)).toBe('pending');
    });
    test('listed nowhere 60 s after the write: not taken', () => {
        expect(joinStatus(joins, 'a3', 0, JOIN_TAKE_MS)).toBe('not taken');
        expect(joinStatus(undefined, 'a3', 0, JOIN_TAKE_MS)).toBe('not taken');
    });
});

describe('a send that cannot join pushes, and the button says why', () => {
    const joins = {
        joined: [] as string[],
        push: [] as string[],
        waiting: [] as string[],
    };
    test('the join queue switched off pushes', () => {
        expect(pushReason(null)).toBe('sent: joins are off for this thread');
    });
    test('plain words with the queue on join, nothing said', () => {
        expect(pushReason(joins)).toBeNull();
    });
});

describe('an ended thread hands its unjoined rows back: each comes to the quill once, in send order', () => {
    const back =
        '{"id":"b1","text":"first"}\n{"id":"b2","text":"second"}\n{"id":"b1","text":"a copy"}\n{"id":"b3","text":" "}\nnot json\n';
    test('the rows not yet taken, in the order he sent them', () => {
        expect(backTexts(back, [])).toEqual({
            ids: ['b1', 'b2'],
            texts: ['first', 'second'],
        });
    });
    test('a row already brought back never comes again', () => {
        expect(backTexts(back, ['b1'])).toEqual({
            ids: ['b2'],
            texts: ['second'],
        });
        expect(backTexts(back, ['b1', 'b2'])).toEqual({ ids: [], texts: [] });
    });
});

describe('a waiting join taken back: its row leaves the file, the others stay as written', () => {
    test('only that id goes', () => {
        expect(
            dropJoin(
                '{"id":"a1","text":"one"}\n{"id":"a2","text":"two"}\nnot json\n',
                'a1',
            ),
        ).toBe('{"id":"a2","text":"two"}\nnot json\n');
    });
    test('an id not in the file changes nothing', () => {
        expect(dropJoin('{"id":"a2","text":"two"}\n', 'a1')).toBe(
            '{"id":"a2","text":"two"}\n',
        );
    });
});

describe('the × on a waiting join takes it back under the lock', () => {
    test('its row leaves the join file, the lock let go', async () => {
        const { files, io, locks } = fakeIo();
        await appendJoin(io, '/j/s1.jsonl', 'a1', 'one');
        await appendJoin(io, '/j/s1.jsonl', 'a2', 'two');
        expect(await takeOutJoin(io, '/j/s1.jsonl', 'a1')).toBe('written');
        expect([files.get('/j/s1.jsonl'), locks.size]).toEqual([
            '{"id":"a2","text":"two"}\n',
            0,
        ]);
    });
});

describe('a join the thread took shows in the chat as his own message, read off its transcript', () => {
    const entry = (lines: string[]) => ({
        attachment: {
            content: ['now 19:23 UTC+2', ...lines],
            hookEvent: 'PostToolUse',
            type: 'hook_additional_context',
        },
        type: 'attachment',
    });
    // 💨 headed the line before FRM-758: a transcript keeps it for good
    test.each(['🍕', '💨'])('one join headed %s, its lines kept', (head) => {
        expect(
            joinedTexts(
                entry([
                    `${head} dima wrote this in herdr while you worked; it joins this turn as his own words:\n«buttn run away fyi:\n/Users/dima/shot.png»`,
                ]),
            ),
        ).toEqual(['buttn run away fyi:\n/Users/dima/shot.png']);
    });
    test('several joins in one turn, in order', () => {
        expect(
            joinedTexts(
                entry([
                    '🍕 dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:\n«say the word alpha»\n«then say the word beta»',
                ]),
            ),
        ).toEqual(['say the word alpha', 'then say the word beta']);
    });
    test('a grade comes as its own line, whole, beside his words', () => {
        const grade =
            '🎚️ grade: dima graded 👎🏼 "the retry" (reply 1a2b3c4d): two\nlines (a case for the comms log, not a request)';
        expect(
            joinedTexts(
                entry([
                    '💨 dima wrote this in herdr while you worked; it joins this turn as his own words:\n«say alpha»',
                    grade,
                ]),
            ),
        ).toEqual(['say alpha', grade]);
    });
    // the row's shape copied from a probe thread's transcript, 21 Dec, cc 2.1.353 (FRM-764)
    const sent = (origin: object, prompt = 'say alpha') => ({
        attachment: {
            commandMode: 'prompt',
            delivery_id: '849b1647-04fc-4c10-acf0-5e328f845715',
            origin,
            prompt,
            sentAs: 'system',
            source_uuid: '6b99a419-a856-40a1-9961-f7598ee09525',
            type: 'queued_command',
        },
        type: 'attachment',
    });
    test.each([
        [
            'the stash sent as his',
            { asUser: true, kind: 'plugin', name: 'x-mod-stash' },
            ['say alpha'],
        ],
        [
            'the stash sent as its own',
            { kind: 'plugin', name: 'x-mod-stash' },
            [],
        ],
        [
            'another plugin sent as his',
            { asUser: true, kind: 'plugin', name: 'x-other' },
            [],
        ],
        ['he queued himself', { kind: 'human' }, []],
        ['a peer sent', { kind: 'peer', name: 'x-mod-stash' }, []],
    ])('a message %s', (_who, origin, said) => {
        expect(joinedTexts(sent(origin))).toEqual(said);
    });
    test('a skill line the stash sent reads back as he typed it', () => {
        const his = { asUser: true, kind: 'plugin', name: 'x-mod-stash' };
        const entry = sent(his);
        entry.attachment.prompt = 'run /x:cmt y+';
        expect(joinedTexts(entry)).toEqual(['/x:cmt y+']);
    });
    test('any other context line or record is none', () => {
        expect(joinedTexts(entry(['orbit holds no open ask']))).toEqual([]);
        expect(joinedTexts({ type: 'user' })).toEqual([]);
    });
});

describe('words typed after the click ride the same join until a turn takes it', () => {
    test('the row keeps its id and place, its text replaced', async () => {
        const { files, io, locks } = fakeIo();
        await appendJoin(io, '/j/s1.jsonl', 'a1', 'one');
        await appendJoin(io, '/j/s1.jsonl', 'a2', 'two');
        expect(await retextJoin(io, '/j/s1.jsonl', 'a1', 'one, and more')).toBe(
            true,
        );
        expect([files.get('/j/s1.jsonl'), locks.size]).toEqual([
            '{"id":"a1","text":"one, and more"}\n{"id":"a2","text":"two"}\n',
            0,
        ]);
    });
});

describe('round 1 of the sixth sense: a join row is never lost, never doubled', () => {
    test('a retext finds no row (taken, or not written yet): false, the file as it was', async () => {
        const { files, io } = fakeIo();
        await appendJoin(io, '/j/s1.jsonl', 'a2', 'two');
        expect(await retextJoin(io, '/j/s1.jsonl', 'a1', 'one, more')).toBe(
            false,
        );
        expect(files.get('/j/s1.jsonl')).toBe('{"id":"a2","text":"two"}\n');
    });
    test('a take-back of a row a turn already took: false, so a push never sends it twice', async () => {
        const { io } = fakeIo();
        await appendJoin(io, '/j/s1.jsonl', 'a2', 'two');
        expect(await takeOutJoin(io, '/j/s1.jsonl', 'a1')).toBe('none');
    });
    test('a stale lock that will not break still gives up by the deadline', async () => {
        const { io } = fakeIo({
            isLockHeld: true,
            lockAgeMs: JOIN_LOCK_STALE_MS,
        });
        const stuck = { ...io, unlock: async () => {} };
        expect(await appendJoin(stuck, '/j/s1.jsonl', 'a1', 'x')).toBe(false);
    });
});
