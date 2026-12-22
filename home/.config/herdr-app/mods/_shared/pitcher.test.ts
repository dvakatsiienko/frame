import { beforeEach, describe, expect, test, vi } from 'vitest';

import { createKeyPress } from './keypress.js';
import {
    DISC_SEEN_FILL,
    HOLD_DELAY_MS,
    HOLD_PUSH_MS,
    PITCH,
    createHold,
    enterHoldStep,
    holdSend,
    pitchOf,
} from './pitcher.js';
import './emoji-fixture.ts';

test('a message has five states, each its emoji and its word (FRM-758:W18, W22)', () => {
    expect(
        Object.fromEntries(
            Object.entries(PITCH).map(([k, v]) => [k, [v.emoji, v.word]]),
        ),
    ).toEqual({
        catch: ['😋', 'catch'],
        midturn: ['💨', 'midturn'],
        pitch: ['🍕', 'pitch'],
        push: ['💥', 'push'],
        ready: ['🛎️', 'ready'],
    });
});

// one table for the quill's mark, a note and a press: their own rows prove only that they ask it
test.each([
    ['nothing written', undefined, 'ready', 'midturn'],
    ['a press none stands on', 'ready', 'ready', 'midturn'],
    ['a note left as a draft', 'draft', 'ready', 'midturn'],
    ['the quill’s words marked', 'pending', 'pitch', 'pitch'],
    ['a note waiting', 'waiting', 'pitch', 'pitch'],
    ['a press waiting', 'pitch', 'pitch', 'pitch'],
    ['a note going at once', 'sending', 'push', 'push'],
    ['a press going at once', 'push', 'push', 'push'],
    ['a note a turn took', 'taken', 'catch', 'catch'],
    ['words or a note that joined', 'joined', 'catch', 'catch'],
    ['a note sent', 'sent', 'catch', 'catch'],
    ['a press taken', 'catch', 'catch', 'catch'],
])('%s: the same answer for each caller', (_what, state, idle, midturn) => {
    expect([
        pitchOf(state),
        pitchOf(state, { isMidturn: true }),
        pitchOf(state, { isMidturn: true, isSending: true }),
    ]).toEqual([idle, midturn, 'push']);
});

describe('one hold run to its end, the pointer’s and Enter’s alike', () => {
    const END = HOLD_DELAY_MS + HOLD_PUSH_MS;
    let isActive = true;
    beforeEach(() => {
        isActive = true;
        vi.useFakeTimers({ now: 0 });
        vi.stubGlobal('window', { is_window_active: () => isActive });
        return () => {
            vi.useRealTimers();
            vi.unstubAllGlobals();
        };
    });
    function held(by: 'pointer' | 'enter') {
        const acts: string[] = [];
        const cx = {
            notify: () => {},
            timer: {
                every: (ms: number, run: (cx: unknown) => void) => {
                    const id = setInterval(() => run(cx), ms);
                    return { cancel: () => clearInterval(id) };
                },
            },
        } as never;
        const hold = createHold();
        const press = (name = '') =>
            hold.press(
                {
                    join: () => acts.push(`join${name}`),
                    push: () => acts.push(`push${name}`),
                },
                cx,
                by,
            );
        return { acts, cx, hold, press };
    }

    describe.each(['pointer', 'enter'] as const)('by %s', (by) => {
        test('a tap pitches once, its timer gone', () => {
            const { acts, cx, hold, press } = held(by);
            press();
            vi.advanceTimersByTime(40);
            hold.step('release', cx);
            hold.step('release', cx);
            expect([acts, hold.hold(), vi.getTimerCount()]).toEqual([
                ['join'],
                null,
                0,
            ]);
        });
        test('the fill grows, then one push, and the release after it does nothing', () => {
            const { acts, cx, hold, press } = held(by);
            press();
            vi.advanceTimersByTime(HOLD_DELAY_MS + HOLD_PUSH_MS / 2);
            expect(hold.fill()).toBeCloseTo(0.5, 1);
            vi.advanceTimersByTime(END);
            hold.step('release', cx);
            expect([acts, hold.fill(), vi.getTimerCount()]).toEqual([
                ['push'],
                0,
                0,
            ]);
        });
        test('let go once its fill showed, or cut, it does nothing', () => {
            const { acts, cx, hold, press } = held(by);
            for (const end of ['release', 'cancel'] as const) {
                press();
                vi.advanceTimersByTime(600);
                hold.step(end, cx);
            }
            expect([acts, hold.fill(), vi.getTimerCount()]).toEqual([[], 0, 0]);
        });
        test('a window that loses focus cuts it', () => {
            const { acts, hold, press } = held(by);
            press();
            isActive = false;
            vi.advanceTimersByTime(END * 2);
            expect([acts, hold.hold()]).toEqual([[], null]);
        });
        test('a second press takes over the first, whose act never runs', () => {
            const { acts, press } = held(by);
            press(' one');
            vi.advanceTimersByTime(600);
            press(' two');
            vi.advanceTimersByTime(END * 2);
            expect(acts).toEqual(['push two']);
        });
    });

    test('his settings set how long it takes', () => {
        const { acts, hold, press } = held('pointer');
        hold.applySettings({
            'chatter.send.holdDelay': 100,
            'chatter.send.holdPush': 300,
        });
        press();
        vi.advanceTimersByTime(450);
        expect(acts).toEqual(['push']);
    });
});

describe('a hold on send: a bar fills over 1 s and pushes; a release before joins; a cut hold does nothing', () => {
    const pressed = holdSend(null, 'press', 1000);
    test('held to 1 s, it pushes once, the bar full', () => {
        const half = holdSend(
            pressed.hold,
            'tick',
            1000 + HOLD_DELAY_MS + HOLD_PUSH_MS / 2,
        );
        expect(half).toEqual({ act: null, fill: 0.5, hold: pressed.hold });
        const full = holdSend(
            half.hold,
            'tick',
            1000 + HOLD_DELAY_MS + HOLD_PUSH_MS,
        );
        expect(full.act).toBe('push');
        expect(full.hold).toBeNull();
        expect(
            holdSend(
                full.hold,
                'release',
                1000 + HOLD_DELAY_MS + HOLD_PUSH_MS + 50,
            ).act,
        ).toBeNull();
    });
    test('a tap shows no fill: the disc waits out a short delay first', () => {
        expect(holdSend(pressed.hold, 'tick', 1000 + HOLD_DELAY_MS).fill).toBe(
            0,
        );
    });
    test('a tap, let go before the disc starts, joins', () => {
        expect(
            holdSend(pressed.hold, 'release', 1000 + HOLD_DELAY_MS - 1),
        ).toEqual({ act: 'join', fill: 0, hold: null });
    });
    // the review's probe: a 110–250 ms press did nothing, and a typed press is often 100–150 ms (FRM-628)
    test('a slow tap (~150 ms) joins: the disc had not shown yet', () => {
        expect(holdSend(pressed.hold, 'release', 1000 + 150).act).toBe('join');
    });
    test('with a faster disc, a press let go once it shows is a changed mind', () => {
        const fast = { delay: HOLD_DELAY_MS, push: 500 };
        const held = holdSend(null, 'press', 1000, fast).hold;
        expect(holdSend(held, 'release', 1000 + 250, fast).act).toBeNull();
    });
    test('a press let go as its disc first shows still joins', () => {
        expect(
            holdSend(
                pressed.hold,
                'release',
                1000 + HOLD_DELAY_MS + DISC_SEEN_FILL * HOLD_PUSH_MS,
            ).act,
        ).toBe('join');
    });
    test('let go once he saw the disc filling, before it is full: nothing is sent, nothing marked', () => {
        expect(
            holdSend(
                pressed.hold,
                'release',
                1000 + HOLD_DELAY_MS + DISC_SEEN_FILL * HOLD_PUSH_MS + 1,
            ),
        ).toEqual({ act: null, fill: 0, hold: null });
    });
    test('cut by focus loss, a blur or a cancelled press: nothing written, the bar resets', () => {
        expect(
            holdSend(pressed.hold, 'cancel', 1000 + HOLD_PUSH_MS - 1),
        ).toEqual({
            act: null,
            fill: 0,
            hold: null,
        });
    });
});

describe('a hold let go after its disc filled', () => {
    test('pushes, though no tick saw it full yet', () => {
        const pressed = holdSend(null, 'press', 0);
        const ticked = holdSend(
            pressed.hold,
            'tick',
            HOLD_DELAY_MS + HOLD_PUSH_MS - 11,
        );
        expect(
            holdSend(ticked.hold, 'release', HOLD_DELAY_MS + HOLD_PUSH_MS + 1)
                .act,
        ).toBe('push');
    });
});

describe('a held Enter or cmd-enter: key repeat after the push neither joins nor pushes again', () => {
    test('a tick or a release after the push does nothing', () => {
        const pressed = holdSend(null, 'press', 0);
        const pushed = holdSend(
            pressed.hold,
            'tick',
            HOLD_DELAY_MS + HOLD_PUSH_MS,
        );
        expect([
            pushed.act,
            holdSend(pushed.hold, 'tick', HOLD_DELAY_MS + HOLD_PUSH_MS + 15)
                .act,
            holdSend(pushed.hold, 'release', HOLD_DELAY_MS + HOLD_PUSH_MS + 90)
                .act,
        ]).toEqual(['push', null, null]);
    });
});

describe('his settings set the hold: its delay and its length', () => {
    test('a 300 ms delay and a 2 s hold push at 2.3 s, not before', () => {
        const timing = { delay: 300, push: 2000 };
        const pressed = holdSend(null, 'press', 0, timing);
        expect([
            holdSend(pressed.hold, 'tick', 2299, timing).act,
            holdSend(pressed.hold, 'tick', 2300, timing).act,
            holdSend(pressed.hold, 'release', 250, timing).act,
        ]).toEqual([null, 'push', 'join']);
    });
    test('a hold delay of 0 or a broken value still lets a tap join', () => {
        const pressed = holdSend(null, 'press', 0, { delay: 0, push: 1000 });
        expect(
            holdSend(pressed.hold, 'release', 10, { delay: 0, push: 1000 }).act,
        ).toBe('join');
        const odd = holdSend(null, 'press', 0, {
            delay: Number.NaN,
            push: Number.NaN,
        });
        expect(
            holdSend(odd.hold, 'tick', 33, {
                delay: Number.NaN,
                push: Number.NaN,
            }).act,
        ).toBeNull();
    });
});

// FRM-628 W12 (slice 07): Enter in the quill runs the send button's hold; its events, from the box's action, key-up and
// blur, each move only a hold Enter started
describe('a held Enter runs the hold, a tap joins', () => {
    type Input = { at: number; on: 'enter' | 'keyUp' | 'blur' | 'tick' };
    /** the quill's wiring on a fake clock: what each input sent, in order */
    function run(
        inputs: Input[],
        start: ReturnType<typeof holdSend>['hold'] = null,
    ) {
        const keys = createKeyPress();
        let hold = start;
        const acts: string[] = [];
        for (const { at, on } of inputs) {
            if (on === 'keyUp') keys.released();
            if (on === 'blur') keys.blurred();
            const event =
                on === 'enter'
                    ? keys.pressed() === 'act' && 'press'
                    : on === 'tick'
                      ? hold && 'tick'
                      : enterHoldStep(hold, on);
            if (!event) continue;
            const step = holdSend(hold, event, at, undefined, 'enter');
            hold = step.hold;
            if (step.act) acts.push(step.act);
        }
        return { acts, hold };
    }

    test('a tap joins on its key-up', () => {
        expect(
            run([
                { at: 0, on: 'enter' },
                { at: 40, on: 'keyUp' },
            ]).acts,
        ).toEqual(['join']);
    });

    test('a held Enter, its repeats one hold, pushes once the disc fills', () => {
        const end = HOLD_DELAY_MS + HOLD_PUSH_MS;
        const { acts } = run([
            { at: 0, on: 'enter' },
            { at: 150, on: 'enter' },
            { at: 165, on: 'enter' },
            { at: end, on: 'tick' },
            { at: end + 20, on: 'keyUp' },
        ]);
        expect(acts).toEqual(['push']);
    });

    test('let go once the disc showed, nothing is sent', () => {
        expect(
            run([
                { at: 0, on: 'enter' },
                { at: 600, on: 'keyUp' },
            ]).acts,
        ).toEqual([]);
    });

    test('a quill that loses focus cuts Enter’s hold', () => {
        const { acts, hold } = run([
            // before the disc shows, where a let-go would join
            { at: 0, on: 'enter' },
            { at: 40, on: 'blur' },
            { at: 60, on: 'keyUp' },
        ]);
        expect(acts).toEqual([]);
        expect(hold).toBeNull();
    });

    test('a hold on the send button never hears Enter’s key-up or the quill’s blur', () => {
        const pointer = holdSend(null, 'press', 0, undefined, 'pointer').hold;
        expect(
            run(
                [
                    { at: 300, on: 'blur' },
                    { at: 400, on: 'keyUp' },
                ],
                pointer,
            ).hold,
        ).toEqual(pointer);
    });
});
