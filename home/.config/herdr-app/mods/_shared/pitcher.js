// the pitcher: what the quill's send and orbit's ticks share (FRM-758) — a message's five states, and the press that tells
// a tap from a hold. it keeps no message and sends nothing: each mod owns its store, pitcher-send.js sends

import { emoji } from './emoji-names.js';

/** @typedef {import('gpui-kit').Context} Context */
/** @typedef {'ready' | 'pitch' | 'push' | 'catch' | 'midturn'} PitchState */

/** each state's emoji, read from the store at each draw, and the word for it (FRM-758:W18, W22) @type {Record<PitchState, { emoji: string, word: string }>} */
export const PITCH = {
    /** a turn took it */
    catch: {
        get emoji() {
            return emoji('pitcher-catch');
        },
        word: 'catch',
    },
    /** nothing pitched, its thread in a turn */
    midturn: {
        get emoji() {
            return emoji('pitcher-midturn');
        },
        word: 'midturn',
    },
    /** it waits for a turn, waking nobody */
    pitch: {
        get emoji() {
            return emoji('pitcher-pitch');
        },
        word: 'pitch',
    },
    /** it wakes the thread now */
    push: {
        get emoji() {
            return emoji('pitcher-push');
        },
        word: 'push',
    },
    /** nothing pitched, nothing pushed */
    ready: {
        get emoji() {
            return emoji('pitcher-ready');
        },
        word: 'ready',
    },
};

/**
 * what each of the four callers calls a message's state, in the pitcher's words: the quill's mark, a note, a press
 * @type {Record<string, PitchState>}
 */
const PITCH_OF = {
    catch: 'catch',
    draft: 'ready',
    joined: 'catch',
    pending: 'pitch',
    pitch: 'pitch',
    push: 'push',
    ready: 'ready',
    sending: 'push',
    sent: 'catch',
    taken: 'catch',
    waiting: 'pitch',
};

/**
 * where a message stands, the one answer behind every send button and note card (FRM-768:W7): on its way whatever its own
 * state still says, and one nobody sent says whether its thread is in a turn
 * @param {string | null | undefined} state the caller's own word, none for nothing written yet
 * @param {{ isMidturn?: boolean, isSending?: boolean }} [at] @returns {PitchState}
 */
export function pitchOf(state, { isMidturn = false, isSending = false } = {}) {
    if (isSending) return 'push';
    const pitch = PITCH_OF[state ?? 'ready'] ?? 'ready';
    return pitch === 'ready' && isMidturn ? 'midturn' : pitch;
}

// a hold on send, Enter or cmd-enter this long pushes instead of joining, its disc filling after a short delay so a
// tap never flashes it (dima, 20:03; 100 ms at 20:14); both are settings rows, these their defaults
export const HOLD_DELAY_MS = 100;
export const HOLD_PUSH_MS = 1000;
// a disc filled this far is one he has seen: let go before it, a press is still a tap (FRM-628: a 110–250 ms press did
// nothing while the disc had filled a sliver he could not see); a share of the fill, so a faster disc in his settings
// counts as seen sooner
export const DISC_SEEN_FILL = 0.15;
// a tap shorter than this always joins: a 0 delay would start the disc at the press and leave no tap at all
export const HOLD_DELAY_MIN_MS = 50;

/** a press on send under way, and what started it @typedef {{ at: number, by: 'pointer' | 'enter' }} Hold */

/**
 * Enter's key-up releases a hold and the quill's blur cancels it, only a hold Enter started (FRM-628 W12), so a hold on
 * the send button stays the pointer's; Enter's first action presses, its repeats keep the one hold
 * @param {Hold | null} hold @param {'keyUp' | 'blur'} input @returns {'release' | 'cancel' | null}
 */
export function enterHoldStep(hold, input) {
    if (hold?.by !== 'enter') return null;
    return input === 'keyUp' ? 'release' : 'cancel';
}

/**
 * a press on send, step by step: a release before the disc shows (HOLD_DELAY_MS, then DISC_SEEN_FILL of its fill) joins, one
 * after it does nothing, a hold that reaches it pushes once, and a hold
 * cut short (focus loss, a blur, the pointer gone) does nothing; `fill` is the bar, 0 to 1
 * @param {Hold | null} hold @param {'press' | 'tick' | 'release' | 'cancel'} event @param {number} now
 * @param {{ delay: number, push: number }} [timing] his settings, the defaults above when unset
 * @param {Hold['by']} [by] what started a press: the send button's pointer, or Enter in the quill
 * @returns {{ hold: Hold | null, act: 'join' | 'push' | null, fill: number }}
 */
export function holdSend(
    hold,
    event,
    now,
    { delay, push } = { delay: HOLD_DELAY_MS, push: HOLD_PUSH_MS },
    by = 'pointer',
) {
    // a setting at 0 or not a number never kills a tap or pushes on the first tick
    const timing = {
        delay: Math.max(
            HOLD_DELAY_MIN_MS,
            Number.isFinite(delay) ? delay : HOLD_DELAY_MS,
        ),
        push: Math.max(1, Number.isFinite(push) ? push : HOLD_PUSH_MS),
    };
    if (event === 'press') return { act: null, fill: 0, hold: { at: now, by } };
    if (!hold || event === 'cancel') return { act: null, fill: 0, hold: null };
    // a tap joins; a hold he lets go once he saw its disc is changed mind, nothing sent or marked (dima's o127, 21:23);
    // one let go after the disc filled pushes, though no tick saw it full yet
    if (event === 'release') {
        const held = now - hold.at;
        const act =
            held >= timing.delay + timing.push
                ? 'push'
                : (held - timing.delay) / timing.push > DISC_SEEN_FILL
                  ? null
                  : 'join';
        return { act, fill: 0, hold: null };
    }
    const fill = Math.min(
        1,
        Math.max(0, now - hold.at - timing.delay) / timing.push,
    );
    return fill < 1
        ? { act: null, fill, hold }
        : { act: 'push', fill: 1, hold: null };
}

// how often a hold under way moves its fill
const HOLD_TICK_MS = 33;

/** herdr's window answers only inside a call it made; a timer tick may get a throw, read as «still active» */
function isWindowActive() {
    try {
        return window.is_window_active() !== false;
    } catch {
        return true;
    }
}

/**
 * one press at a time, run to its end: its timer, its fill, and what a tap or a full hold does
 * @typedef {{ join: (cx: Context) => void, push: (cx: Context) => void }} HoldActs
 */
export function createHold() {
    /** @type {Hold | null} */
    let hold = null;
    let fill = 0;
    /** @type {{ cancel: () => void } | null} */
    let task = null;
    /** @type {HoldActs | null} */
    let acts = null;
    /** how long a hold takes to push: his two settings rows */
    let timing = { delay: HOLD_DELAY_MS, push: HOLD_PUSH_MS };

    function cancel() {
        task?.cancel();
        task = null;
        hold = null;
        acts = null;
        fill = 0;
    }

    /** @param {'tick' | 'release' | 'cancel'} event @param {Context} cx */
    function step(event, cx) {
        if (!hold) return;
        const on = acts;
        // a window that lost focus cuts the hold, as a pointer that left the button does
        const next = holdSend(
            hold,
            event === 'tick' && !isWindowActive() ? 'cancel' : event,
            Date.now(),
            timing,
        );
        hold = next.hold;
        fill = next.hold ? next.fill : 0;
        if (!next.hold) cancel();
        if (next.act) on?.[next.act](cx);
        cx.notify();
    }

    return {
        /** his settings' two hold rows: one hold everywhere @param {Record<string, unknown>} values */
        applySettings(values) {
            timing = {
                delay: Number(values['chatter.send.holdDelay']),
                push: Number(values['chatter.send.holdPush']),
            };
        },
        cancel,
        fill: () => fill,
        hold: () => hold,
        /** a release before its delay is a tap, a hold to its end pushes @param {HoldActs} on @param {Context} cx @param {Hold['by']} [by] */
        press(on, cx, by = 'pointer') {
            cancel();
            acts = on;
            hold = holdSend(null, 'press', Date.now(), timing, by).hold;
            task = cx.timer.every(HOLD_TICK_MS, (later) => step('tick', later));
        },
        step,
    };
}
