// the blocked panel's state: the ask last read off the thread's screen, and the one answer he pressed. an answer goes only to
// the ask he read: the screen is read again before the key, and one press is taken per ask

import { isSameAsk, readAsk, screenTail } from './blocked.js';
import { clockOf } from './relay.js';

/** @typedef {import('./blocked.js').Ask} Ask */
/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {{ ask: Ask, text: string, clock: string }} Answered the ask, his answer's words, when it went */
/**
 * @typedef {{ kind: 'reading' } | { kind: 'failed' } | { kind: 'text', text: string } | { kind: 'ask', ask: Ask }} Shown
 *   `text`: an ask whose answers can't be read for sure
 */

// the key went and the same ask still stands this long after: claude code lost it, or asks the very same again
const PRESS_MS = 15_000;
const NOTE_MS = 6000;

/**
 * @param {{ address: () => string | null, isBlocked: () => boolean, now?: () => number,
 *   hc: (args: string[]) => Promise<{ code: number, stdout: string }> }} deps the shown thread, whether it waits on a permission
 */
export function createBlockedState({ address, hc, isBlocked, now = Date.now }) {
    /** @type {Shown} */
    let shown = { kind: 'reading' };
    /** `sentAt` null: its key is still on its way @type {{ key: string, sentAt: number | null } | null} */
    let pressed = null;
    /** each read's number, and the last one drawn: a slow read never brings an older ask back */
    let reads = 0;
    let drawn = 0;
    /** @type {{ text: string, at: number } | null} */
    let note = null;
    /** the last ask his answer went to, which the card folds to until another ask or thread @type {Answered | null} */
    let answered = null;

    /** the ask is gone: the card has nothing to show or press */
    const reset = () => {
        shown = { kind: 'reading' };
        pressed = null;
        note = null;
    };
    const clear = () => {
        reset();
        answered = null;
    };

    /** @param {string} from @returns {Promise<Shown>} */
    async function screen(from) {
        const out = await hc(['read', from]).catch(() => null);
        if (out?.code !== 0) return { kind: 'failed' };
        const ask = readAsk(out.stdout);
        return ask
            ? { ask, kind: 'ask' }
            : { kind: 'text', text: screenTail(out.stdout) };
    }

    /** @param {Shown} next whether anything drawn changed */
    function show(next) {
        const was = JSON.stringify([shown, pressed, note]);
        // another ask, or none: his press is answered
        if (JSON.stringify(next) !== JSON.stringify(shown)) pressed = null;
        // anything on the screen but the ask he answered is a new question: the fold of the old one goes
        if (
            answered &&
            !pressed &&
            !(next.kind === 'ask' && isSameAsk(next.ask, answered.ask))
        )
            answered = null;
        if (pressed?.sentAt && now() - pressed.sentAt > PRESS_MS)
            pressed = null;
        if (note && now() - note.at > NOTE_MS) note = null;
        shown = next;
        return was !== JSON.stringify([shown, pressed, note]);
    }

    return {
        answered: () => answered,
        /** a new thread is shown: nothing of the old one's ask may act on it */
        clear,
        note: () => note?.text ?? null,
        /** @param {string} key the answer's number @param {Context} cx */
        press(key, cx) {
            const to = address();
            if (pressed || !to || shown.kind !== 'ask') return;
            const read = shown.ask;
            /** @type {{ key: string, sentAt: number | null }} */
            const mine = { key, sentAt: null };
            pressed = mine;
            note = null;
            cx.notify();
            return cx.spawn(async (cx) => {
                const turn = ++reads;
                const next = await screen(to);
                // another thread is shown, or the ask he read is gone
                if (address() !== to || pressed !== mine) return;
                drawn = turn;
                if (next.kind === 'failed') {
                    pressed = null;
                    note = {
                        at: now(),
                        text: 'the screen could not be read, so nothing was sent',
                    };
                    return cx.notify();
                }
                if (next.kind !== 'ask' || !isSameAsk(next.ask, read)) {
                    show(next);
                    pressed = null;
                    note = {
                        at: now(),
                        text: 'the ask changed, so nothing was sent',
                    };
                    return cx.notify();
                }
                const sent = await hc(['keys', to, key]).catch(() => null);
                if (sent?.code === 0) {
                    mine.sentAt = now();
                    answered = {
                        ask: read,
                        clock: clockOf(new Date(now()).toISOString()),
                        text:
                            read.answers.find((a) => a.key === key)?.text ??
                            key,
                    };
                }
                if (sent?.code === 0 || pressed !== mine) return;
                pressed = null;
                note = {
                    at: now(),
                    text: 'the answer did not go, press again',
                };
                cx.notify();
            });
        },
        pressed: () => pressed?.key ?? null,
        /** read again each second while it waits @param {Context} cx */
        read(cx) {
            const from = address();
            if (!from || !isBlocked()) {
                if (shown.kind !== 'reading' || pressed || note) {
                    reset();
                    cx.notify();
                }
                return;
            }
            return cx.spawn(async (cx) => {
                const turn = ++reads;
                const next = await screen(from);
                if (address() !== from || !isBlocked() || turn < drawn) return;
                drawn = turn;
                // one read that failed takes no ask away: a press reads again anyway
                if (next.kind === 'failed' && shown.kind !== 'reading') return;
                // answered, and herdr still says blocked: what is on the screen now is no ask
                if (next.kind === 'text' && pressed) return;
                if (show(next)) cx.notify();
            });
        },
        shown: () => shown,
    };
}
