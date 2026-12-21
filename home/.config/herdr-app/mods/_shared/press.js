// an ask's press, one record per ask, moved only by named events (FRM-648, x:guide-code § state): his press is local
// until its write lands, written until a read of the shelf shows it, then read; a turn that takes it catches it, a write
// that fails is failed with its reason until his next press, and a press the session never answers is given up. the
// board draws from the record alone

import { PITCH } from './pitcher.js';

/** @typedef {'tick' | 'replay' | 'untick'} Verdict */
/** @typedef {'local' | 'written' | 'read' | 'catch' | 'failed' | 'given-up'} PressPhase */
/** @typedef {{ verdict: Verdict | null, phase: PressPhase, at: number, shelf: Verdict | null, isPush?: boolean, sentAt?: number, wasMidturn?: boolean, reason?: string, tried?: { verdict: Verdict, isPush: boolean } }} PressRecord
 *   `isPush` it goes to wake its thread, `sentAt` when its line reached the prompt, `wasMidturn` its thread was in a turn then, `reason` why it did not reach it, `tried` the press «try again» makes */
/**
 * @typedef {{ type: 'pressed', verdict: Verdict, at: number, isPush?: boolean }
 *   | { type: 'writeOk', at: number }
 *   | { type: 'timedOut', at: number }
 *   | { type: 'writeFailed', at: number, reason: string }
 *   | { type: 'pushSent', at: number, sentAt: number, wasMidturn: boolean }
 *   | { type: 'pushFailed', at: number, reason: string }
 *   | { type: 'shelfRead', pending: Verdict | null | undefined, mark: string | null | undefined, isLocked: boolean, isGone: boolean }} PressEvent
 */

/** a press the session never took is given up after this long; the timer belongs to `local` and `written` */
export const SENT_MS = 2 * 60 * 1000;

/** what a drawing or a key reads of a record @typedef {Pick<PressRecord, 'isPush' | 'phase' | 'verdict'> | null | undefined} Pressed */

/** where his press stands in the pitcher's words; which button he pressed is its verdict @param {Pressed} press @returns {'ready' | 'pitch' | 'push' | 'catch'} */
export function pressState(press) {
    if (press?.phase === 'catch') return 'catch';
    if (!answerOf(press?.verdict)) return 'ready';
    return press?.isPush ? 'push' : 'pitch';
}

/** a press that answers its ask, null for none and a take-back @param {Verdict | null | undefined} verdict */
const answerOf = (verdict) =>
    verdict === 'tick' || verdict === 'replay' ? verdict : null;

/**
 * what a card says of a push from the moment it reached its thread until a turn takes it, null at any other time: a
 * push still on its way claims nothing (FRM-758:W27)
 * @param {PressRecord | null | undefined} record
 */
export function pushedWords(record) {
    if (!record || pressState(record) !== 'push' || record.sentAt === undefined)
        return null;
    const said = record.verdict === 'replay' ? 'replay' : 'tick';
    return record.wasMidturn
        ? `pushed: it reads your ${said} at its next step`
        : `pushed: its turn starts with your ${said}`;
}

/** that button's press waits for a turn @param {Pressed} press @param {'tick' | 'replay'} verdict */
export const isPitched = (press, verdict) =>
    pressState(press) === 'pitch' && press?.verdict === verdict;

/**
 * what a key or a button does to its ask: a pitch on its own pitch takes it back, a push on it pushes it, a push is
 * not taken back, the other verdict replaces either, and a caught ask takes nothing (FRM-757:W5, W6, W9)
 * @param {Pressed} press @param {{ verdict: 'tick' | 'replay', isPush: boolean }} want
 * @returns {{ verdict: Verdict, isPush: boolean } | null}
 */
export function pressAct(press, { isPush, verdict }) {
    const state = pressState(press);
    if (state === 'catch') return null;
    if (press?.verdict !== verdict) return { isPush, verdict };
    if (state === 'push') return null;
    return isPush ? { isPush, verdict } : { isPush: false, verdict: 'untick' };
}

/**
 * his press as the shelf shows it: a line in the ticks file the stash has not taken, else the stash's mark
 * @param {Verdict | null | undefined} pending @param {string | null | undefined} mark @returns {Verdict | null}
 */
const shelfVerdict = (pending, mark) =>
    pending ?? (mark === 'accepted' ? 'tick' : mark ? 'replay' : null);

/** @param {PressRecord} record */
const isInFlight = (record) =>
    record.phase === 'local' || record.phase === 'written';

/**
 * @param {PressRecord | null} record
 * @param {PressEvent} event
 * @returns {PressRecord | null} null: the ask left
 */
export function next(record, event) {
    if (event.type === 'shelfRead') {
        if (event.isGone) return null;
        const shelf = shelfVerdict(event.pending, event.mark);
        if (event.isLocked)
            return {
                at: record?.at ?? 0,
                phase: 'catch',
                shelf,
                verdict: shelf,
            };
        if (!record) return { at: 0, phase: 'read', shelf, verdict: shelf };
        if (record.phase === 'local') return { ...record, shelf };
        // a failure stays drawn until his next press, its press drawn as the shelf has it
        if (record.phase === 'failed')
            return { ...record, shelf, verdict: shelf };
        // the verdict, not the state: a replay over a tick is a pitch over a pitch (FRM-628)
        const isShown = answerOf(record.verdict) === answerOf(shelf);
        if (record.phase === 'written' && !isShown) return { ...record, shelf };
        // a push and the reason it did not go live with the press they are of
        return isShown
            ? { ...record, phase: 'read', shelf, verdict: shelf }
            : { at: record.at, phase: 'read', shelf, verdict: shelf };
    }
    if (event.type === 'pressed') {
        if (record?.phase === 'catch') return record;
        return {
            at: event.at,
            phase: 'local',
            shelf: record?.shelf ?? null,
            verdict: event.verdict,
            ...(event.isPush ? { isPush: true } : {}),
        };
    }
    if (event.type === 'pushSent')
        return record?.isPush && record.at === event.at
            ? {
                  ...record,
                  sentAt: event.sentAt,
                  wasMidturn: event.wasMidturn,
              }
            : record;
    // the press is written and waits as a pitch does: only the wake did not come, its send refused or lost
    if (event.type === 'pushFailed') {
        if (!record?.verdict || !record.isPush || record.at !== event.at)
            return record;
        return {
            ...record,
            isPush: false,
            reason: event.reason,
            tried: { isPush: true, verdict: record.verdict },
        };
    }
    // a write's answer or a timer moves only the press made at its `at`, never a newer one
    if (!record || !isInFlight(record) || record.at !== event.at) return record;
    if (event.type === 'writeOk')
        return record.phase === 'local'
            ? { ...record, phase: 'written' }
            : record;
    if (event.type === 'timedOut')
        return { ...record, phase: 'given-up', verdict: record.shelf };
    return {
        ...record,
        phase: 'failed',
        reason: event.reason,
        ...(record.verdict
            ? {
                  tried: {
                      isPush: Boolean(record.isPush),
                      verdict: record.verdict,
                  },
              }
            : {}),
        isPush: false,
        verdict: record.shelf,
    };
}

/**
 * how his second press takes a tick back: one the stash has not read leaves the ticks file, so neither the stash nor
 * the guard ever sees it; one it has read gets an untick line, which the stash answers by dropping the mark
 * @param {PressRecord | null | undefined} record @param {string | null | undefined} mark the stash's mark
 * @returns {'drop' | 'untick'}
 */
export const untickDoor = (record, mark) =>
    (record?.verdict === 'tick' || record?.verdict === 'replay') && !mark
        ? 'drop'
        : 'untick';

/** @typedef {ReturnType<typeof pressState>} PressState */

/**
 * his second click takes a tick or a replay back until a turn takes it (PK-386: a replay locked at once)
 * @param {PressState} state
 */
export const canTakeBack = (state) => state === 'pitch';

/**
 * the two buttons' emojis (dima's W63–W67, 21:03): both stay, the pressed one reading 🍕 while it waits or 💥 while it wakes its
 * thread, then 😋 once a turn
 * took it, by the stash's mark of what was taken; an unpressed tick says whether its thread is in a turn (FRM-758:W20)
 * @param {Pressed} press @param {{ mark?: string | null, isMidturn?: boolean }} [at]
 */
export function pressLabel(press, { isMidturn = false, mark = null } = {}) {
    const state = pressState(press);
    const isCaught = state === 'catch';
    const caught = mark === 'accepted' ? 'tick' : 'replay';
    /** @param {'tick' | 'replay'} verdict @param {string} rest */
    const label = (verdict, rest) =>
        isCaught
            ? caught === verdict
                ? PITCH.catch.emoji
                : rest
            : state !== 'ready' && press?.verdict === verdict
              ? PITCH[state].emoji
              : rest;
    return {
        replay: label('replay', '🔁'),
        tick: label(
            'tick',
            (isMidturn && state === 'ready' ? PITCH.midturn : PITCH.ready)
                .emoji,
        ),
    };
}
