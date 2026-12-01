import { describe, expect, test } from 'vitest';

import {
    createTurns,
    pendingPresses,
    planPress,
    savePress,
    withPress,
    withoutPress,
} from './ticks-file.js';

describe('a press lands as one line of the ticks file', () => {
    test('a steer with quotes and a newline stays one valid line', () => {
        const text = withPress(
            null,
            { at: 1, id: 'o1', steer: 'say "hi"\nthen go', verdict: 'replay' },
            0,
        );
        expect(
            text
                .trimEnd()
                .split('\n')
                .map((l) => JSON.parse(l)),
        ).toEqual([
            { at: 1, id: 'o1', steer: 'say "hi"\nthen go', verdict: 'replay' },
        ]);
    });

    test('a line the stash already took is pruned, an untaken one kept', () => {
        const both =
            '{"at":1,"id":"o1","verdict":"tick"}\n{"at":2,"id":"o2","verdict":"tick"}\n';
        expect(withPress(both, { at: 3, id: 'o3', verdict: 'tick' }, 1)).toBe(
            '{"at":2,"id":"o2","verdict":"tick"}\n{"at":3,"id":"o3","verdict":"tick"}\n',
        );
    });

    test("a press stamped at or below the file's newest line lands above it, so the stash still reads it", () => {
        const before = '{"at":160,"id":"o2","verdict":"tick"}\n';
        const text = withPress(
            before,
            { at: 150, id: 'o1', verdict: 'tick' },
            0,
        );
        expect(JSON.parse(text.trimEnd().split('\n')[1] ?? '').at).toBe(161);
    });

    // herdr's writeTextFile refuses a write whose expected text is stale; this io holds that rule
    function staleIo(file: { text: string | null }, peerWrites: string[]) {
        return {
            read: async (): Promise<string | null> => file.text,
            write: async (
                _path: string,
                text: string,
                expected: string | null,
            ): Promise<null> => {
                const peer = peerWrites.shift();
                if (peer !== undefined) file.text = peer;
                if (expected !== file.text) throw new Error('stale snapshot');
                file.text = text;
                return null;
            },
        };
    }

    test('a stale write is refused, then written over the fresh text, never merged over it', async () => {
        const fresh = '{"at":5,"id":"o2","verdict":"tick"}\n';
        const file: { text: string | null } = { text: null };
        await savePress(
            staleIo(file, [fresh]),
            'f',
            { at: 6, id: 'o1', verdict: 'tick' },
            0,
        );
        expect(file.text).toBe(`${fresh}{"at":6,"id":"o1","verdict":"tick"}\n`);
    });

    // FRM-709 slice C's probe: orbit and phases become two mods, each writing presses into one ticks file at once
    test('two mods pressing at once both land: the loser reads again and writes over the winner', async () => {
        const file: { text: string | null } = { text: null };
        const tick = () => new Promise((done) => setTimeout(done, 0));
        // herdr's compare-and-swap write: refused when the file changed since the writer's read
        const io = {
            read: async () => {
                await tick();
                return file.text;
            },
            write: async (
                _p: string,
                text: string,
                expected: string | null,
            ) => {
                await tick();
                if (file.text !== expected) throw new Error('stale snapshot');
                file.text = text;
            },
        };
        await Promise.all([
            savePress(io, 'f', { at: 6, id: 'o1', verdict: 'tick' }, 0),
            savePress(io, 'f', { at: 7, id: 'plan', verdict: 'tick' }, 0),
        ]);
        expect(file.text?.trimEnd().split('\n').sort()).toEqual([
            '{"at":6,"id":"o1","verdict":"tick"}',
            '{"at":7,"id":"plan","verdict":"tick"}',
        ]);
    });

    test('a second stale write is thrown, the file left as the peer wrote it', async () => {
        const file: { text: string | null } = { text: null };
        const press = savePress(
            staleIo(file, ['a\n', 'b\n']),
            'f',
            { at: 6, id: 'o1', verdict: 'tick' },
            0,
        );
        await expect(press).rejects.toThrow('stale snapshot');
        expect(file.text).toBe('b\n');
    });
});

describe('a second click unticks a plain ask the session has not taken', () => {
    test('a press the stash has not taken reads as pressed, a taken one does not', () => {
        const text =
            '{"at":5,"id":"o2","verdict":"tick"}\n{"at":9,"id":"o1","verdict":"replay"}\nnot json\n';
        expect([...pendingPresses(text, 5)]).toEqual([['o1', 'replay']]);
    });

    test("the ask's untaken press leaves, another ask's stays", () => {
        const text =
            '{"at":5,"id":"o1","verdict":"tick"}\n{"at":6,"id":"o2","verdict":"tick"}\n';
        expect(withoutPress(text, 'o1', 0)).toBe(
            '{"at":6,"id":"o2","verdict":"tick"}\n',
        );
    });

    test('lines the stash already took are pruned with it', () => {
        const text =
            '{"at":5,"id":"o2","verdict":"tick"}\n{"at":9,"id":"o1","verdict":"tick"}\n';
        expect(withoutPress(text, 'o1', 5)).toBe('');
    });

    test('no file yet is an empty file', () => {
        expect(withoutPress(null, 'o1', 0)).toBe('');
    });
});

describe('a tick after an untick (dima, 14:51: «the very next tick lands»)', () => {
    test('a tick pressed after an untick is a new press line, never a drop of the old ones', () => {
        const text = [
            JSON.stringify({ at: 2, id: 'o5', verdict: 'tick' }),
            JSON.stringify({ at: 3, id: 'o5', verdict: 'untick' }),
        ].join('\n');
        const next = withPress(
            text,
            { at: 4, id: 'o5', text: 'x', verdict: 'tick' },
            1,
        );
        expect(pendingPresses(next, 1).get('o5')).toBe('tick');
    });
});

// rider 4d (his 18:11): the phases header ticks the whole plan as orbit ticks an ask, into the same ticks file; the
// stash reads `id: 'plan'` once the mods lane frees it (slice E)
describe("the phases' tick", () => {
    test('writes one press naming the plan, its lines as its text', () => {
        expect(planPress(['now: a', 'next: b'], 'tick', 7, 'go on')).toEqual({
            at: 7,
            id: 'plan',
            steer: 'go on',
            text: 'now: a\nnext: b',
            verdict: 'tick',
        });
    });

    test('an untick carries no steer', () => {
        expect(planPress(['now: a'], 'untick', 8)).toEqual({
            at: 8,
            id: 'plan',
            text: 'now: a',
            verdict: 'untick',
        });
    });
});

describe('the ticks files are written one at a time (FRM-628)', () => {
    test('a write waits for the one before it', async () => {
        const turns = createTurns();
        const log: string[] = [];
        let release = () => {};
        const first = turns(
            () =>
                new Promise<void>((resolve) => {
                    release = () => {
                        log.push('first');
                        resolve();
                    };
                }),
        );
        const second = turns(async () => {
            log.push('second');
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        release();
        await Promise.all([first, second]);
        expect(log).toEqual(['first', 'second']);
    });

    test('a write the stash slipped in front of is tried once more', async () => {
        const turns = createTurns();
        let tries = 0;
        await turns(async () => {
            tries += 1;
            if (tries === 1) throw new Error('text changed since read');
        });
        expect(tries).toBe(2);
    });

    test('a write that fails twice says so, and the next still runs', async () => {
        const turns = createTurns();
        const failed = turns(async () => {
            throw new Error('refused');
        });
        await expect(failed).rejects.toThrow('refused');
        let isRun = false;
        await turns(async () => {
            isRun = true;
        });
        expect(isRun).toBe(true);
    });
});
