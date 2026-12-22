import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({ exec: vi.fn(), hc: vi.fn() }));

import { fixture } from '../_shared/emoji-fixture.ts';
import { holdEmoji } from '../_shared/emoji-names.js';
import { addressOf } from '../_shared/orbit-order.js';
import {
    SENT_MS,
    pressAct,
    pressState,
    pushedWords,
} from '../_shared/press.js';
import { isMidturn, stateOf } from '../_shared/thread-facts.js';
import { createTypingInto, typerOf } from '../_shared/typing-into.js';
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
        isTypingShown: false,
        isWanted: () => true,
        /** the panel's store */
        kept: new Map<string, string>(),
        /** what happened, in order */
        log: [] as string[],
        /** what else happens while the ticks folder is made */
        makingDir: async () => {},
        needingEmoji: async () => {},
        pids: { t7: 7 } as Record<string, number>,
        refusal: null as string | null,
        /** its thread's activity */
        state: 'idle',
        steer: 'mind the tests' as string | undefined,
        throws: null as Error | null,
        /** what the deck was told of its ask, in order */
        told: [] as string[],
        writeError: null as Error | null,
    };
    const store = new Map<string, unknown>();
    const typer = (who: 'chat' | 'chatSends' | 'orbit') =>
        createTypingInto(who, (key, value) => store.set(key, value));
    const typingInto = typer('chat');
    const sendingInto = typer('chatSends');
    const presses = createPresses({
        addressOf: (s) => addressOf(at.pids, s.pid),
        deliver: async (address, message, _s, { isWanted = () => true }) => {
            at.log.push(`send ${address} ${message}`);
            at.isWanted = isWanted;
            at.isTypingShown =
                typerOf((k) => store.get(k), address) === 'orbit';
            if (at.throws) throw at.throws;
            return at.answer ?? at.refusal;
        },
        dir: '/ticks',
        givenUp: (key) => at.told.push(`given up ${key}`),
        io: {
            read: async () => at.file,
            write: async (path, text) => {
                if (at.writeError) throw at.writeError;
                at.file = text;
                at.log.push(`write ${path}`);
            },
        },
        // herdr alone tells a blocked one
        isMidturn: (s) => isMidturn(stateOf(s.activity, s.activity?.state)),
        makeDir: () => at.makingDir(),
        needEmoji: () => at.needingEmoji(),
        pressed: (key) => at.told.push(`pressed ${key}`),
        steerSent: () => at.steer,
        store: {
            getItem: (k) => at.kept.get(k) ?? null,
            removeItem: (k) => at.kept.delete(k),
            setItem: (k, v) => at.kept.set(k, v),
        },
        takenBack: (key) => at.told.push(`taken back ${key}`),
        typerOf: (address) => typerOf((k) => store.get(k), address),
        typingInto: typer('orbit'),
    });
    const timers = new Set<{ ms: number; run: () => void }>();
    const cx = {
        notify: () => {},
        sleep: () => new Promise((done) => setTimeout(done, 1)),
        spawn: (run: (c: unknown) => unknown) => run(cx),
        timer: {
            after: (ms: number, run: (c: unknown) => void) => {
                const timer = { ms, run: () => run(cx) };
                timers.add(timer);
                return { cancel: () => timers.delete(timer) };
            },
        },
    };
    const row = {
        get activity() {
            return { state: at.state };
        },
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
        isPushedInto: () => typerOf((k) => store.get(k), 't7') === 'orbit',
        /** a read of the shelf with the ask gone from its thread */
        left: () =>
            presses.shelfRead([
                { ...row, asks: [], hiddenAsks: [], isKnown: true },
            ] as never),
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
        pressAll: () => presses.pressAll(cx as never, row as never),
        presses,
        /** a read of the shelf, the press as the file or the stash has it */
        read(
            over: { isLocked?: boolean; mark?: string; pending?: string },
            state = 'working',
        ) {
            presses.shelfRead([
                {
                    ...row,
                    activity: { state },
                    asks: [{ ...ask, ...over }],
                    pending: new Map(
                        over.pending ? [['o3', over.pending]] : [],
                    ),
                },
            ] as never);
        },
        record,
        sendingInto,
        state: () => pressState(record()),
        /** the waits that stand, run to their end; how long each was */
        timersEnd: () =>
            [...timers].map((timer) => {
                timers.delete(timer);
                timer.run();
                return timer.ms;
            }),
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

    test('waits for the emoji store before its line is built', async () => {
        w.at.needingEmoji = async () =>
            holdEmoji({ ...fixture, 'pitcher-push': '🍇' });
        await w.press(PUSH);
        holdEmoji(fixture);
        expect(w.at.log).toContain('send t7 🍇 o3 ticked');
    });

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

    test.each([
        ['idle', 'pushed: its turn starts with your tick'],
        ['working', 'pushed: it reads your tick at its next step'],
    ])(
        'to a thread %s says so once its line went, until a turn took it',
        async (state, said) => {
            w.at.state = state;
            let sent = (_why: null) => {};
            w.at.answer = new Promise((done) => {
                sent = done;
            });
            await w.press(PUSH);
            const words = [pushedWords(w.record())];
            sent(null);
            await vi.waitFor(() => expect(w.record()?.sentAt).toBeDefined());
            words.push(pushedWords(w.record()));
            for (const read of [
                { pending: 'tick' },
                { mark: 'accepted' },
                { isLocked: true, mark: 'accepted' },
            ]) {
                w.read(read);
                words.push(pushedWords(w.record()));
            }
            expect(words).toEqual([null, said, said, said, null]);
        },
    );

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

describe('a press no turn answered in two minutes', () => {
    test('is given up: its ask open again, its box told', async () => {
        await w.press(TICK);
        expect(w.timersEnd()).toEqual([SENT_MS]);
        expect([w.record()?.phase, w.state()]).toEqual(['given-up', 'ready']);
        expect(w.at.told).toEqual(['pressed s1:o3', 'given up s1:o3']);
    });

    test.each([
        ['its thread showed it', () => w.read({ mark: 'accepted' })],
        ['a turn took it', () => w.read({ isLocked: true, mark: 'accepted' })],
        ['its ask left', () => w.left()],
    ])('but not once %s: its wait ends there', async (_what, answered) => {
        await w.press(TICK);
        await new Promise((done) => setTimeout(done, 2));
        answered();
        expect(w.timersEnd()).toEqual([]);
        expect(w.at.told).toEqual(['pressed s1:o3']);
    });

    test('a newer press has a wait of its own, the first one’s gone', async () => {
        await w.press(TICK);
        await w.press({ isPush: false, verdict: 'replay' });
        expect(w.timersEnd()).toEqual([SENT_MS]);
    });
});

describe('a tick taken back', () => {
    test('once the thread’s board shows it, writes an untick and tells the box', async () => {
        await w.press(TICK);
        w.read({ mark: 'accepted' });
        await w.press(pressAct(w.record(), TICK));
        expect(w.lines().at(-1)).toMatchObject({ id: 'o3', verdict: 'untick' });
        expect(w.at.told.at(-1)).toBe('taken back s1:o3');
        expect(w.state()).toBe('ready');
    });

    test('that could not be written stands as the thread has it, and says so', async () => {
        await w.press(TICK);
        w.read({ mark: 'accepted' });
        w.at.writeError = new Error('permission denied');
        await w.press(pressAct(w.record(), TICK));
        expect([w.state(), w.record()?.reason]).toEqual([
            'pitch',
            'not unticked: permission denied',
        ]);
    });
});

test('a «tick all» that could not be written opens its asks again, each with why', async () => {
    w.at.writeError = new Error('No space left on device');
    await w.pressAll();
    expect([w.state(), w.record()?.reason]).toEqual([
        'ready',
        'could not reach 🔧 codie: the disk is full',
    ]);
    expect(w.timersEnd()).toEqual([]);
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

    test('a pick that opens while the line is written: written, not sent, and «try again» pushes', async () => {
        w.at.makingDir = async () => w.typingInto.add('t7');
        await w.press(PUSH);
        expect(w.at.log).toEqual(['write /ticks/s1.jsonl']);
        expect(w.record()?.reason).toContain('a switch is typing into it');
        expect(w.record()?.tried).toEqual(PUSH);
    });

    test('a send that throws is tried once, its reason on the card', async () => {
        w.at.throws = new Error('hc is gone');
        await w.press(PUSH);
        expect(w.at.log.filter((l) => l.startsWith('send'))).toHaveLength(1);
        expect(w.record()?.reason).toContain('hc is gone');
    });

    test('tells the chat it types into the terminal, only while it does', async () => {
        await w.press(PUSH);
        expect([w.at.isTypingShown, w.isPushedInto()]).toEqual([true, false]);
    });

    test.each([
        ['his next press replaced it', () => w.press(PUSH_REPLAY)],
        ['a turn took it', async () => w.read({ isLocked: true })],
        ['its ask left', async () => w.left()],
    ])('goes no second time once %s', async (_what, meanwhile) => {
        await w.press(PUSH);
        const { isWanted } = w.at;
        expect(isWanted()).toBe(true);
        await new Promise((done) => setTimeout(done, 2));
        await meanwhile();
        expect(isWanted()).toBe(false);
    });

    test('a steer he cleared since his pitch goes empty, one he never typed not at all', async () => {
        await w.press(TICK);
        w.at.steer = undefined;
        await w.press(PUSH);
        expect(w.lines().at(-1)).toMatchObject({ steer: '' });
        w = world();
        w.at.steer = undefined;
        await w.press(PUSH);
        expect(w.lines().at(-1)).not.toHaveProperty('steer');
    });

    // his steer typed on the cc board stands under a press from an empty box here (sixth sense round 1)
    test('an empty box says nothing of a steer, by a press or by «tick all»', async () => {
        w.at.steer = '';
        await w.press(TICK);
        expect(w.lines().at(-1)).not.toHaveProperty('steer');
        w = world();
        w.at.steer = '';
        await w.pressAll();
        expect(w.lines().at(-1)).not.toHaveProperty('steer');
    });

    test('clears his last steer once: a clear the thread read goes in no press after it', async () => {
        await w.press(TICK);
        w.at.steer = '';
        await w.press(PUSH_REPLAY);
        expect(w.lines().at(-1)).toMatchObject({ steer: '' });
        w.read({ mark: 'rejected' });
        await w.press(TICK);
        expect(w.lines().at(-1)).not.toHaveProperty('steer');
    });

    test('a steer a turn took is not cleared by the next round’s press', async () => {
        await w.press(TICK);
        w.read({ isLocked: true, mark: 'accepted' });
        w.read({});
        w.at.steer = '';
        await w.press(TICK);
        expect(w.lines().at(-1)).not.toHaveProperty('steer');
    });

    test('a steer a stopped turn gave back is cleared by an emptied box, after a reload too', async () => {
        await w.press(TICK);
        w.read({ isLocked: true, mark: 'accepted' });
        w.read({ mark: 'accepted' });
        const { kept } = w.at;
        w = world();
        w.at.kept = kept;
        w.at.steer = '';
        await w.press(PUSH_REPLAY);
        expect(w.lines().at(-1)).toMatchObject({ steer: '' });
    });

    test('a turn that took the press while it waited leaves nothing to send', async () => {
        w.sendingInto.add('t7');
        await w.press(PUSH);
        w.read({ isLocked: true, mark: 'accepted' });
        w.sendingInto.delete('t7');
        await new Promise((done) => setTimeout(done, 20));
        expect(w.at.log).toEqual(['write /ticks/s1.jsonl']);
        expect(w.isPushedInto()).toBe(false);
    });

    test('waits for his words from the quill on their way into the same terminal', async () => {
        w.sendingInto.add('t7');
        await w.press(PUSH);
        const sends = () => w.at.log.filter((l) => l.startsWith('send'));
        expect(sends()).toEqual([]);
        expect(w.isPushedInto()).toBe(false);
        w.sendingInto.delete('t7');
        await vi.waitFor(() => expect(sends()).toHaveLength(1));
    });

    test('his words still on their way past the wait: written, not sent, its reason on the card, and «try again» pushes', async () => {
        w.sendingInto.add('t7');
        vi.useFakeTimers();
        try {
            const pressed = w.press(PUSH);
            await vi.advanceTimersByTimeAsync(5_000);
            await pressed;
        } finally {
            vi.useRealTimers();
        }
        expect(w.at.log).toEqual(['write /ticks/s1.jsonl']);
        expect(w.isPushedInto()).toBe(false);
        expect(w.record()?.reason).toBe(
            'could not reach 🔧 codie: your last message is still on its way to it',
        );
        w.sendingInto.delete('t7');
        await w.press(PUSH);
        expect(w.at.log.at(-1)).toBe('send t7 💥 o3 ticked');
    });

    describe('sent, and no turn took it', () => {
        const at = Date.now();
        const clock = vi.spyOn(Date, 'now');
        beforeEach(() => clock.mockReturnValue(at));
        afterAll(() => clock.mockRestore());
        test.each([
            ['an idle thread', 'idle', 21_000, 'pitch'],
            ['one that waits on others', 'waiting', 21_000, 'pitch'],
            ['an idle one a moment after the send', 'idle', 19_000, 'push'],
            ['a working one', 'working', 600_000, 'push'],
            ['a blocked one', 'blocked', 600_000, 'push'],
        ])('%s', async (_what, state, ms, shown) => {
            await w.press(PUSH);
            w.read({ mark: 'accepted' }, 'working');
            clock.mockReturnValue(at + ms);
            w.read({ mark: 'accepted' }, state);
            expect(w.state()).toBe(shown);
            const isLost = shown === 'pitch';
            expect(w.record()?.reason).toBe(
                isLost ? 'could not wake 🔧 codie: no turn took it' : undefined,
            );
            // every key answers again
            expect(pressAct(w.record(), PUSH as never)).toEqual(
                isLost ? PUSH : null,
            );
        });
    });

    test('waits for the send before it into the same terminal', async () => {
        let sent = (_why: null) => {};
        w.at.answer = new Promise((done) => {
            sent = done;
        });
        const sends = () => w.at.log.filter((l) => l.startsWith('send'));
        await w.press(PUSH);
        await new Promise((done) => setTimeout(done, 2));
        await w.press(PUSH_REPLAY);
        expect(sends()).toHaveLength(1);
        sent(null);
        await vi.waitFor(() => expect(sends()).toHaveLength(2));
    });

    test('a take-back right after a pitch is written after it', async () => {
        let made = () => {};
        w.at.makingDir = () =>
            new Promise((done) => {
                made = done;
            });
        const pitched = w.press(TICK);
        const back = w.press(pressAct(w.record(), TICK));
        await Promise.resolve();
        await Promise.resolve();
        made();
        await Promise.all([pitched, back]);
        // the untick stands: the stash may have read the tick before this deck saw it did
        expect(w.lines()).toMatchObject([
            { id: 'o3', verdict: 'tick' },
            { id: 'o3', verdict: 'untick' },
        ]);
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
