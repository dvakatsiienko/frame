import { beforeEach, describe, expect, test, vi } from 'vitest';

import { addressOf } from '../_shared/orbit-order.js';
import { pressAct, pressState } from '../_shared/press.js';
import { createTypingInto, isTypedInto } from '../_shared/typing-into.js';
import { type Act, createPresses, hasPushLanded } from './presses.js';

// FRM-757: a push writes the tick a pitch writes, then sends the one line that starts its asker's turn
const TICK: Act = { isPush: false, verdict: 'tick' };
const PUSH: Act = { isPush: true, verdict: 'tick' };
const PUSH_REPLAY: Act = { isPush: true, verdict: 'replay' };
const ask = {
    id: 'o3',
    isLocked: false,
    mark: null as string | null,
    pick: 'yes',
    text: 'ship it?',
};

function world() {
    const at = {
        /** herdr's answer to a send, when it takes its time */
        answer: null as Promise<string | null> | null,
        file: null as string | null,
        /** what happened, in order */
        log: [] as string[],
        pids: { t7: 7 } as Record<string, number>,
        refusal: null as string | null,
        steer: 'mind the tests' as string | undefined,
        writeError: null as Error | null,
    };
    const store = new Map<string, unknown>();
    const typingInto = createTypingInto((key, value) => store.set(key, value));
    const presses = createPresses({
        addressOf: (s) => addressOf(at.pids, s.pid),
        deliver: async (address, message) => {
            at.log.push(`send ${address} ${message}`);
            return at.answer ?? at.refusal;
        },
        dir: '/ticks',
        givenUp: () => {},
        io: {
            read: async () => at.file,
            write: async (path, text) => {
                if (at.writeError) throw at.writeError;
                at.file = text;
                at.log.push(`write ${path}`);
            },
        },
        isTypedInto: (address) => isTypedInto((k) => store.get(k), address),
        makeDir: async () => {},
        pressed: () => {},
        steerSent: () => at.steer,
        takenBack: () => {},
    });
    const cx = {
        notify: () => {},
        spawn: (run: (c: unknown) => unknown) => run(cx),
        timer: { after: () => ({ cancel: () => {} }) },
    };
    const row = {
        asks: [ask],
        cwd: '/repo',
        name: '🔧 codie',
        pending: new Map(),
        pid: 7,
        sid: 's1',
        taken: 0,
    };
    const record = () => presses.recordOf(row as never, 'o3');
    return {
        at,
        lines: () =>
            (at.file ?? '')
                .split('\n')
                .filter(Boolean)
                .map((l) => JSON.parse(l)),
        async press(act: Act | null) {
            presses.act(cx as never, row as never, ask as never, act);
            await vi.waitFor(() => expect(record()?.phase).not.toBe('local'));
            // the send runs past the write
            for (let i = 0; i < 20; i++) await Promise.resolve();
        },
        presses,
        /** a read of the shelf, the press as the file or the stash has it */
        read(over: { isLocked?: boolean; mark?: string; pending?: string }) {
            presses.shelfRead(
                [
                    {
                        ...row,
                        asks: [{ ...ask, ...over }],
                        pending: new Map(
                            over.pending ? [['o3', over.pending]] : [],
                        ),
                    },
                ] as never,
                () => false,
            );
        },
        record,
        state: () => pressState(record()),
        typingInto,
    };
}
let w: ReturnType<typeof world>;
beforeEach(() => {
    w = world();
});

describe('a push', () => {
    test.each([
        ['tick', PUSH, 't7 💥 o3 ticked'],
        ['replay', PUSH_REPLAY, 't7 💥 o3 replay'],
    ])(
        'of a %s writes its line, then sends one that names the ask and no steer',
        async (verdict, act, line) => {
            await w.press(act);
            expect(w.at.log).toEqual(['write /ticks/s1.jsonl', `send ${line}`]);
            expect(w.lines()).toMatchObject([
                { id: 'o3', steer: 'mind the tests', verdict },
            ]);
        },
    );

    test('shows 💥 from the press through every read until a turn took it', async () => {
        await w.press(PUSH);
        const states = [w.state()];
        for (const read of [
            {},
            { pending: 'tick' },
            { mark: 'accepted' },
            { isLocked: true, mark: 'accepted' },
        ]) {
            w.read(read);
            states.push(w.state());
        }
        expect(states).toEqual(['push', 'push', 'push', 'push', 'catch']);
    });

    // a ⌘Enter held past its first repeat reads as a second press (keypress.js)
    test('held on its key sends once', async () => {
        for (let i = 0; i < 3; i++)
            await w.press(
                pressAct(w.record(), { isPush: true, verdict: 'tick' }),
            );
        expect(w.at.log).toEqual([
            'write /ticks/s1.jsonl',
            'send t7 💥 o3 ticked',
        ]);
    });

    test('a pitch sends nothing', async () => {
        await w.press(TICK);
        expect(w.at.log).toEqual(['write /ticks/s1.jsonl']);
        expect(w.state()).toBe('pitch');
    });

    test('over a pitch leaves one answer for the thread to read: the last', async () => {
        await w.press(TICK);
        w.read({ pending: 'tick' });
        await w.press(PUSH);
        expect(w.lines().at(-1)).toMatchObject({ id: 'o3', verdict: 'tick' });
        expect(w.at.log.filter((l) => l.startsWith('send'))).toHaveLength(1);
    });
});

describe('a push that cannot reach its thread', () => {
    test('with no terminal: nothing written, the card names it, «try again» pushes', async () => {
        w.at.pids = {};
        await w.press(PUSH);
        expect(w.at.log).toEqual([]);
        expect(w.record()).toMatchObject({
            reason: 'could not reach 🔧 codie: it runs in no herdr terminal',
            tried: PUSH,
        });
        expect(w.state()).toBe('ready');
        w.at.pids = { t7: 7 };
        await w.press(w.record()?.tried ?? null);
        expect(w.at.log.at(-1)).toBe('send t7 💥 o3 ticked');
        expect(w.record()?.reason).toBeUndefined();
    });

    test('while the chat types a pick into it: nothing sent, until the pick is done', async () => {
        w.typingInto.add('t7');
        await w.press(PUSH);
        expect(w.at.log).toEqual([]);
        expect(w.record()?.reason).toContain('a switch is typing into it');
        w.typingInto.delete('t7');
        await w.press(PUSH);
        expect(w.at.log).toHaveLength(2);
    });

    test('refused by herdr after the write: 🍕 with the reason, through the reads after, until a turn takes it', async () => {
        w.at.refusal = 'Not sent: it waits on a permission';
        await w.press(PUSH_REPLAY);
        const seen = [];
        for (const read of [{}, { pending: 'replay' }, { mark: 'rejected' }]) {
            w.read(read);
            seen.push([w.state(), w.record()?.reason, w.record()?.tried]);
        }
        const why = 'could not reach 🔧 codie: it waits on a permission';
        expect(seen).toEqual(Array(3).fill(['pitch', why, PUSH_REPLAY]));
        w.read({ isLocked: true, mark: 'rejected' });
        expect([w.state(), w.record()?.reason]).toEqual(['catch', undefined]);
    });

    test('a write that failed sends nothing and tries the same press again', async () => {
        w.at.writeError = new Error('No space left on device');
        await w.press(PUSH_REPLAY);
        expect(w.at.log).toEqual([]);
        expect(w.record()).toMatchObject({
            reason: 'could not reach 🔧 codie: the disk is full',
            tried: PUSH_REPLAY,
        });
    });

    test('a refusal that comes after his next press changes nothing', async () => {
        let refuse = (_why: string) => {};
        w.at.answer = new Promise((done) => {
            refuse = done;
        });
        await w.press(PUSH);
        await new Promise((done) => setTimeout(done, 2));
        w.at.answer = null;
        await w.press(PUSH_REPLAY);
        refuse('Not sent: gone');
        for (let i = 0; i < 20; i++) await Promise.resolve();
        expect([w.state(), w.record()?.verdict, w.record()?.reason]).toEqual([
            'push',
            'replay',
            undefined,
        ]);
    });
});

describe('a stopped push is found in the thread’s transcript', () => {
    const LINE = '💥 o3 ticked';
    test.each([
        ['as his prompt', { message: { content: LINE }, type: 'user' }, true],
        [
            'as a prompt in blocks',
            {
                message: { content: [{ text: LINE, type: 'text' }] },
                type: 'user',
            },
            true,
        ],
        [
            'as Claude Code’s queue took it',
            { content: LINE, operation: 'enqueue', type: 'queue-operation' },
            true,
        ],
        [
            'another ask’s push',
            { message: { content: '💥 o31 ticked' }, type: 'user' },
            false,
        ],
        [
            'a reply that quotes it',
            { message: { content: LINE }, type: 'assistant' },
            false,
        ],
    ])('%s', (_what, row, isLanded) => {
        expect(hasPushLanded(['half a li', JSON.stringify(row)], LINE)).toBe(
            isLanded,
        );
    });
});
