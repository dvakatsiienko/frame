// his presses on the asks: one record per ask by `sid:id` (press.js), its line in the thread's ticks file, and a push's
// send that wakes the thread which asked (FRM-757). a push writes the same line a pitch writes, then sends one short line
// that starts the turn: the turn reads the tick and its steer from the file, so nothing is read twice

import { emoji } from './emoji-names.js';
import { tickAll, tickAllTakes } from './orbit.js';
import { SENT_MS, next, pressState, untickDoor } from './press.js';
import { createTurns, dropPress, pressOf, savePress } from './ticks-file.js';
import { takeTurn } from './typing-into.js';

/** @typedef {import('./deck-types.js').AsyncContext} AsyncContext */
/** @typedef {import('./deck-types.js').Context} Context */
/** @typedef {import('./press.js').PressEvent} PressEvent */
/** @typedef {import('./press.js').PressRecord} PressRecord */
/** @typedef {import('./press.js').Verdict} Verdict */
/** @typedef {import('./session-state.js').Ask} Ask */
/** @typedef {import('./shelf.js').Row} Row */
/** @typedef {{ verdict: Verdict, isPush: boolean }} Act */

/** @param {unknown} err */
const said = (err) => (err instanceof Error ? err.message : String(err));

/**
 * why a press did not reach its thread, as he reads it (T11: «could not reach codie: its tick file is locked»), never
 * the raw error
 * @param {string} name @param {unknown} err
 */
export function notSent(name, err) {
    const why = /permission denied|read-only/i.test(said(err))
        ? 'its tick file is locked'
        : /no space/i.test(said(err))
          ? 'the disk is full'
          : 'its tick file could not be written';
    return `could not reach ${name}: ${why}`;
}

/** a thread pushed this long ago and still idle took no turn: the queue lost the line to an Esc or a ✕ */
const PUSH_WAIT_MS = 20_000;

/** the line a push sends: which ask and what he pressed, never his steer, which the tick carries @param {string} id @param {Verdict} verdict */
export const pushLine = (id, verdict) =>
    `${emoji('pitcher-push')} ${id} ${verdict === 'tick' ? 'ticked' : 'replay'}`;

/**
 * a stopped push reached the thread after all: a line of its transcript since the send is that prompt, or Claude Code's
 * queue taking it
 * @param {readonly string[]} lines @param {string} message
 */
export const hasPushLanded = (lines, message) =>
    lines.some((line) => {
        try {
            const row = JSON.parse(line);
            const content =
                row.type === 'user'
                    ? row.message?.content
                    : row.type === 'queue-operation' &&
                        row.operation === 'enqueue'
                      ? row.content
                      : null;
            const words = Array.isArray(content)
                ? content.map((b) => b?.text ?? '').join('')
                : content;
            return typeof words === 'string' && words.trim() === message;
        } catch {
            return false;
        }
    });

/**
 * @param {object} deps
 * @param {string} deps.dir the ticks folder
 * @param {import('./ticks-file.js').TicksIo} deps.io
 * @param {() => Promise<unknown>} deps.makeDir throws when the folder could not be made
 * @param {() => Promise<void>} deps.needEmoji the emoji store read, before a push's line is built
 * @param {(key: string) => string | undefined} deps.steerSent the steer in an ask's box, its files with it, '' for an empty box
 * @param {(key: string) => void} deps.pressed an ask was answered: its 🆕 goes
 * @param {(key: string) => void} deps.takenBack an ask is open again: its box stands
 * @param {(key: string, cx: Context) => void} deps.givenUp no turn answered a press in SENT_MS
 * @param {{ getItem: (key: string) => string | null, setItem: (key: string, text: string) => void, removeItem: (key: string) => void }} deps.store the panel's own, kept over a reload
 * @param {(s: Row) => string | null} deps.addressOf the terminal its thread runs in
 * @param {(address: string) => boolean} deps.isTypedInto the chat types a pick into it now
 * @param {(address: string) => boolean} deps.isSentInto his words from the quill are on their way into it
 * @param {(address: string, message: string, s: Row, isWanted: () => boolean) => Promise<string | null>} deps.deliver why it did not go
 * @param {import('./typing-into.js').TypingInto} deps.typingInto the terminals a push types into, for the chat's picks
 */
export function createPresses(deps) {
    /** @type {Map<string, PressRecord>} */
    const records = new Map();
    /** an in-flight press owns the timer that gives it up @type {Map<string, { cancel: () => void }>} */
    const timers = new Map();
    // the ticks files, one write at a time
    const turns = createTurns();
    /** each terminal's sends, one at a time: two asks pushed together would type into one prompt @type {Map<string, ReturnType<typeof createTurns>>} */
    const sends = new Map();
    const typing = 'a switch is typing into it, push again in a moment';
    // the asks whose steer the thread may hold from an earlier press, so the next one can clear it: `cleared` once an
    // empty one went. in the store, since a reload keeps the thread's steer too
    const steered = {
        /** @param {string} key */
        drop: (key) => {
            if (steered.get(key)) deps.store.removeItem(`steered:${key}`);
        },
        /** @param {string} key */
        get: (key) => deps.store.getItem(`steered:${key}`),
        /** @param {string} key @param {'sent' | 'cleared'} what */
        set: (key, what) => deps.store.setItem(`steered:${key}`, what),
    };

    /**
     * the steer a press carries: his words, '' to clear the ones his last press brought, none when his box was empty all
     * along, since a steer he typed on another board stands
     * @param {string} key
     */
    function steerFor(key) {
        const typed = deps.steerSent(key);
        if (typed?.trim()) {
            steered.set(key, 'sent');
            return typed;
        }
        if (!steered.get(key)) return undefined;
        steered.set(key, 'cleared');
        return '';
    }

    /** @param {AsyncContext} cx @param {string} address @param {string} message @param {Row} s @param {() => boolean} isWanted @returns {Promise<string | null>} */
    function send(cx, address, message, s, isWanted) {
        const inTurn = sends.get(address) ?? createTurns();
        sends.set(address, inTurn);
        // asked again: a pick may have opened while the line was written. a refusal is caught here, since a turn runs a
        // throw a second time
        return inTurn(async () => {
            if (!isWanted()) return null;
            if (deps.isTypedInto(address)) return typing;
            const isTaken = await takeTurn({
                isBusy: () =>
                    deps.isSentInto(address) || deps.isTypedInto(address),
                sleep: (ms) => cx.sleep(ms),
                take: () => deps.typingInto.add(address),
            });
            if (!isTaken) return 'your last message is still on its way to it';
            try {
                // the wait may outlive the press: a turn his own words started took it
                if (!isWanted()) return null;
                return await deps.deliver(address, message, s, isWanted);
            } catch (err) {
                return said(err);
            } finally {
                deps.typingInto.delete(address);
            }
        });
    }

    /** one event on an ask's press record; a press that left `local` and `written` takes its timer with it @param {string} key @param {PressEvent} event */
    function step(key, event) {
        const record = next(records.get(key) ?? null, event);
        if (record) records.set(key, record);
        else records.delete(key);
        if (record?.phase !== 'local' && record?.phase !== 'written') {
            timers.get(key)?.cancel();
            timers.delete(key);
        }
        return record;
    }

    /**
     * his press, drawn at once; one the session never answers in SENT_MS is given up and says so under its box
     * @param {Context | AsyncContext} cx @param {string} key @param {Act} act @param {number} at
     */
    function made(cx, key, { isPush, verdict }, at) {
        const record = step(key, { at, isPush, type: 'pressed', verdict });
        if (record?.phase !== 'local') return;
        timers.get(key)?.cancel();
        timers.set(
            key,
            cx.timer.after(SENT_MS, (later) => {
                timers.delete(key);
                if (step(key, { at, type: 'timedOut' })?.phase === 'given-up')
                    deps.givenUp(key, later);
                later.notify();
            }),
        );
    }

    /** @param {Row} s @param {string | null} id */
    const recordOf = (s, id) => records.get(`${s.sid}:${id}`);
    /** what an ask's press shows, from its one record @param {Row} s @param {string | null} id */
    const stateOf = (s, id) => pressState(recordOf(s, id));

    // a click's own cx is the only one valid past an await (herdr's AGENTS.md: never keep a cx), so a press runs as
    // its own task; every failure, a refused mkdir included, lands on the card, never silently
    /** @param {AsyncContext} cx @param {Row} s @param {Ask} ask @param {'tick' | 'replay'} verdict @param {boolean} isPush */
    async function press(cx, s, ask, verdict, isPush) {
        const { id } = ask;
        // an ask with no id has no line in the ticks file to name it
        if (!id) return;
        const key = `${s.sid}:${id}`;
        const steer = steerFor(key);
        const at = Date.now();
        deps.pressed(key);
        made(cx, key, { isPush, verdict }, at);
        const address = isPush ? deps.addressOf(s) : null;
        const why = !isPush
            ? null
            : address === null
              ? 'it runs in no herdr terminal'
              : deps.isTypedInto(address)
                ? typing
                : null;
        if (why) {
            // nothing is written: a tick it could not wake would wait unseen
            step(key, {
                at,
                reason: `could not reach ${s.name}: ${why}`,
                type: 'writeFailed',
            });
            return cx.notify();
        }
        cx.notify();
        try {
            await turns(async () => {
                await deps.makeDir();
                await savePress(
                    deps.io,
                    `${deps.dir}/${s.sid}.jsonl`,
                    pressOf({ ...ask, id }, verdict, at, steer),
                    s.taken,
                );
            });
            step(key, { at, type: 'writeOk' });
        } catch (err) {
            step(key, {
                at,
                reason: notSent(s.name, err),
                type: 'writeFailed',
            });
            return cx.notify();
        }
        cx.notify();
        if (address === null) return;
        // his next press, a turn that took it or an ask that left makes this send say what no longer stands
        const isWanted = () => {
            const now = records.get(key);
            return now?.at === at && now.phase !== 'catch';
        };
        await deps.needEmoji();
        const refused = await send(
            cx,
            address,
            pushLine(id, verdict),
            s,
            isWanted,
        );
        if (!refused) {
            step(key, {
                at,
                sentAt: Date.now(),
                type: 'pushSent',
                wasMidturn: s.activity?.state === 'working',
            });
            return cx.notify();
        }
        step(key, {
            at,
            reason: `could not reach ${s.name}: ${refused.replace(/^Not sent: /, '')}`,
            type: 'pushFailed',
        });
        cx.notify();
    }

    // his second click on a pitched ask takes it back until a turn took it: a press the stash has not read leaves the
    // ticks file, one it has read gets an untick line (untickDoor), which the stash answers by dropping the mark
    // (x-mod-stash hooks/orbit.ts herdrTicks)
    /** @param {AsyncContext} cx @param {Row} s @param {Ask} ask */
    async function takeBack(cx, s, ask) {
        const { id } = ask;
        if (!id) return;
        const key = `${s.sid}:${id}`;
        // the steer box comes back with the tick button, at once, never at the next poll
        deps.takenBack(key);
        steered.drop(key);
        const path = `${deps.dir}/${s.sid}.jsonl`;
        // drawn open at once, before the write: the ticks file's last read may still hold the press
        const at = Date.now();
        const isDrop = untickDoor(records.get(key), ask.mark) === 'drop';
        made(cx, key, { isPush: false, verdict: 'untick' }, at);
        cx.notify();
        try {
            await turns(() =>
                isDrop
                    ? dropPress(deps.io, path, id, s.taken)
                    : savePress(
                          deps.io,
                          path,
                          pressOf({ ...ask, id }, 'untick', at),
                          s.taken,
                      ),
            );
            step(key, { at, type: 'writeOk' });
        } catch (err) {
            step(key, {
                at,
                reason: `not unticked: ${said(err)}`,
                type: 'writeFailed',
            });
        }
        cx.notify();
    }

    return {
        /** a button's or a key's act on its ask (press.js `pressAct`), none for null @param {Context} cx @param {Row} s @param {Ask} ask @param {Act | null} act */
        act(cx, s, ask, act) {
            const verdict = act?.verdict;
            if (!act || !verdict) return;
            cx.spawn((cx) =>
                verdict === 'untick'
                    ? takeBack(cx, s, ask)
                    : press(cx, s, ask, verdict, act.isPush),
            );
        },
        // «tick all» (FRM-589): every open ask of one thread in one write; the asks draw ticked at once, and a
        // failure takes them back and lands on their cards
        /** @param {AsyncContext} cx @param {Row} s */
        async pressAll(cx, s) {
            const at = Date.now();
            // read before the asks draw ticked below, or the write would find nothing left to take
            const was = new Map(s.asks.map((a) => [a.id, stateOf(s, a.id)]));
            const wasOf = (/** @type {string} */ id) => was.get(id) ?? 'ready';
            const takes = tickAllTakes(s.asks, wasOf);
            for (const a of takes) {
                const key = `${s.sid}:${a.id}`;
                made(cx, key, { isPush: false, verdict: 'tick' }, at);
            }
            cx.notify();
            try {
                await deps.makeDir();
                await turns(() =>
                    tickAll(
                        deps.io,
                        deps.dir,
                        [s],
                        s.sid,
                        wasOf,
                        (id) => steerFor(`${s.sid}:${id}`),
                        at,
                    ),
                );
                for (const a of takes)
                    step(`${s.sid}:${a.id}`, { at, type: 'writeOk' });
            } catch (err) {
                for (const a of takes)
                    step(`${s.sid}:${a.id}`, {
                        at,
                        reason: notSent(s.name, err),
                        type: 'writeFailed',
                    });
            }
            cx.notify();
        },
        recordOf,
        records: () => records,
        /** every ask's record hears a read of the shelf; one whose ask left goes, unless its thread was not read @param {Row[]} rows @param {(key: string) => boolean} isUnread */
        shelfRead(rows, isUnread) {
            const seen = new Set();
            for (const s of rows)
                for (const ask of s.asks) {
                    const key = `${s.sid}:${ask.id}`;
                    seen.add(key);
                    const record = step(key, {
                        isGone: false,
                        isLocked: ask.isLocked,
                        mark: ask.mark,
                        pending: s.pending.get(ask.id ?? ''),
                        type: 'shelfRead',
                    });
                    // a turn that ended well spent the steer with the mark; one he stopped gave both back
                    if (
                        steered.get(key) &&
                        record?.phase === 'read' &&
                        !s.pending.has(ask.id ?? '') &&
                        (!ask.mark || steered.get(key) === 'cleared')
                    )
                        steered.drop(key);
                    if (
                        record?.isPush &&
                        record.sentAt !== undefined &&
                        Date.now() - record.sentAt > PUSH_WAIT_MS &&
                        (s.activity?.state === 'idle' ||
                            s.activity?.state === 'waiting')
                    )
                        step(key, {
                            at: record.at,
                            reason: `could not wake ${s.name}: no turn took it`,
                            type: 'pushFailed',
                        });
                }
            for (const key of [...records.keys()])
                if (!seen.has(key) && !isUnread(key)) {
                    steered.drop(key);
                    step(key, {
                        isGone: true,
                        isLocked: false,
                        mark: null,
                        pending: null,
                        type: 'shelfRead',
                    });
                }
        },
        stateOf,
    };
}
