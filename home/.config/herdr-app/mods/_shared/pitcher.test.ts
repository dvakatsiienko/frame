import { beforeEach, describe, expect, test, vi } from 'vitest';

import {
    DISC_SEEN_FILL,
    HOLD_DELAY_MS,
    HOLD_PUSH_MS,
    createHold,
    holdSend,
    pitchOf,
} from './pitcher.js';
import './emoji-fixture.ts';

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

describe('one hold run to its end', () => {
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
    function held() {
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
            );
        return { acts, cx, hold, press };
    }

    test('a tap pitches once, its timer gone', () => {
        const { acts, cx, hold, press } = held();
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
        const { acts, cx, hold, press } = held();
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
        const { acts, cx, hold, press } = held();
        for (const end of ['release', 'cancel'] as const) {
            press();
            vi.advanceTimersByTime(600);
            hold.step(end, cx);
        }
        expect([acts, hold.fill(), vi.getTimerCount()]).toEqual([[], 0, 0]);
    });
    test('a window that loses focus cuts it', () => {
        const { acts, hold, press } = held();
        press();
        isActive = false;
        vi.advanceTimersByTime(END * 2);
        expect([acts, hold.hold()]).toEqual([[], null]);
    });
    test('a second press takes over the first, whose act never runs', () => {
        const { acts, press } = held();
        press(' one');
        vi.advanceTimersByTime(600);
        press(' two');
        vi.advanceTimersByTime(END * 2);
        expect(acts).toEqual(['push two']);
    });

    test('his settings set how long it takes', () => {
        const { acts, hold, press } = held();
        hold.applySettings({
            'chatter.send.holdDelay': 100,
            'chatter.send.holdPush': 300,
        });
        press();
        vi.advanceTimersByTime(450);
        expect(acts).toEqual(['push']);
    });
});

describe('the step behind it, at the edges a tap and a hold meet', () => {
    const pressed = holdSend(null, 'press', 1000);
    test('a tap shows no fill: the disc waits out a short delay first', () => {
        expect(holdSend(pressed.hold, 'tick', 1000 + HOLD_DELAY_MS).fill).toBe(
            0,
        );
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
