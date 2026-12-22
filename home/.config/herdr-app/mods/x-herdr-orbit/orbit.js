// orbit on the deck, as pure steps: the cards' paint, the pin setting, the serial reads, ⌘⇧K's tick-all, the steer box's
// keys, 🔥 and the rounds kept; what a state file holds and the ticks file's lines are `_shared`'s (session-state.js,
// ticks-file.js)

import { PENDING_MS } from './band-press.js';
import { keep, kept } from './kept-store.js';
import { CARD_DEFAULTS } from './orbit-cards.js';
import { cardKind, isPinnedCard, wordsOf } from './orbit-order.js';
import { pressAct } from './press.js';
import { hasLeft } from './session-state.js';
import { pressOf, rewrite, withPress } from './ticks-file.js';

/** @typedef {import('./orbit-cards.js').CardLooks} CardLooks */

/** @typedef {import('./session-state.js').Ask} Ask */
/** @typedef {import('./kept-store.js').KeptStore} KeptStore */
/** @typedef {import('./orbit-order.js').OrbitPin} OrbitPin */
/** @typedef {import('./ticks-file.js').TicksIo} TicksIo */
/** @typedef {import('./press.js').Pressed} Pressed */
/** @typedef {import('./press.js').PressState} PressState */

/**
 * a card's paint as T8 and T11 draw it, by theme name: one job a colour (FRM-591 G). its ground and edge say what it
 * is: sky blue for an ask back for another round, whatever its kind; pink-purple a look, green a test, amber a hazard,
 * white glass the rest. its strip says where it stands: orange while it is his move, indigo while his press waits for a
 * turn, grey and the card faded once a turn took it; a look, a test or a round keeps its own strip until taken, a look or
 * test in his own colour once his settings row picks one
 * @param {{ kind: 'look' | 'test' | null, state: PressState, round: number | null, isHazard: boolean, picked?: string | null }} card
 * @returns {{ ground: string, edge: string, strip: string, isFaded: boolean }}
 */
export function cardPaint({ kind, state, round, isHazard, picked = null }) {
    const job = round ? 'round' : (kind ?? (isHazard ? 'hazard' : null));
    const isTaken = state === 'catch';
    const isWaiting = state === 'pitch' || state === 'push';
    const own = round ? 'working' : kind ? (picked ?? `ask_${kind}`) : null;
    return {
        edge: job ? `ask_${job}_edge` : 'panel_edge',
        ground: job ? `ask_${job}_ground` : 'ask_ground',
        isFaded: isTaken,
        strip: isTaken
            ? 'idle'
            : (own ?? (isWaiting ? 'note_waits' : 'blocked')),
    };
}

/** a card's text as drawn: a look card opens with its emoji, 👀 by default, a test card with 🧪, once (FRM-620:W25)
 * @param {string} text @param {CardLooks} [looks] */
export const cardText = (text, looks = CARD_DEFAULTS) => {
    const kind = cardKind(text);
    if (!kind) return text;
    return `${looks[kind].emoji} ${wordsOf(text)}`;
};

// his «orbit › pinned cards» row in x-herdr-settings (x-herdr-chat settings-model.js)
export const ORBIT_PIN_ROW = 'orbit.pin';

/** his settings rows from the settings file's text; null: none stored, or unreadable @param {string | null} text @returns {Record<string, unknown> | null} */
export function settingRowsIn(text) {
    try {
        return JSON.parse(text ?? '')?.rows ?? null;
    } catch {
        return null;
    }
}

/**
 * his pin setting from the settings file's text: anything but a stored «bottom» pins on top, as before the setting
 * @param {string | null} text @returns {OrbitPin}
 */
export const orbitPinIn = (text) =>
    settingRowsIn(text)?.[ORBIT_PIN_ROW] === 'bottom' ? 'bottom' : 'top';

/** a read still running after this long has stalled: the chain lets it go and the next read starts */
export const READ_STALL_MS = 30 * 1000;

/**
 * @typedef {{ phase: 'idle', settledAt: number | null }
 *   | { phase: 'running', id: number, startedAt: number, settledAt: number | null }
 *   | { phase: 'stalled', settledAt: number | null }} ChainState
 * @typedef {{ type: 'started', id: number, at: number }
 *   | { type: 'settled' | 'failed' | 'stallTimedOut', id: number, at: number }} ChainEvent
 */

/**
 * the reload chain's one state: a run's answer or its stall timer moves it only while that run is the running one, so
 * a run let go as stalled changes nothing when it answers late
 * @param {ChainState} chain @param {ChainEvent} event @returns {ChainState}
 */
export function nextChain(chain, event) {
    if (event.type === 'started')
        return {
            id: event.id,
            phase: 'running',
            settledAt: chain.settledAt,
            startedAt: event.at,
        };
    if (chain.phase !== 'running' || chain.id !== event.id) return chain;
    if (event.type === 'settled') return { phase: 'idle', settledAt: event.at };
    if (event.type === 'failed')
        return { phase: 'idle', settledAt: chain.settledAt };
    return { phase: 'stalled', settledAt: chain.settledAt };
}

/**
 * one run at a time: a run asked for while one goes waits for it, and of those waiting only the newest runs, so two
 * reloads never overlap and the newest read always lands last (FRM-628: a slow `ps` let an older read put a gone ask back).
 * a run that never settles stalls the chain (FRM-648 step 113b, dima's empty deck at 14:41): past READ_STALL_MS it is
 * let go, its late answer told it is no longer current, and the deck says «no read since» its last settled read. a
 * mod restart may leave its stall timer dead (dima's empty orbit, 15:26), so the next run asked for past the stall lets
 * it go by the clock too
 * @param {() => number} now
 */
export function createSerial(now) {
    let tail = Promise.resolve();
    let newest = 0;
    /** @type {ChainState} */
    let chain = { phase: 'idle', settledAt: null };
    /** lets the running run go as stalled */
    let letGo = () => {};
    /**
     * @param {(isCurrent: () => boolean) => Promise<void>} run
     * @param {(ms: number, fire: () => void) => { cancel: () => unknown }} after the run's own timer, `cx.timer.after`
     */
    const serial = (run, after) => {
        const id = ++newest;
        if (
            chain.phase === 'running' &&
            now() - chain.startedAt >= READ_STALL_MS
        )
            letGo();
        const next = tail.then(() => {
            if (id !== newest) return;
            chain = nextChain(chain, { at: now(), id, type: 'started' });
            return new Promise((resolve, reject) => {
                // this run's own stall: its timer, firing after a later run started, never stalls that one
                const stall = () => {
                    chain = nextChain(chain, {
                        at: now(),
                        id,
                        type: 'stallTimedOut',
                    });
                    resolve(undefined);
                };
                letGo = stall;
                const timer = after(READ_STALL_MS, stall);
                run(() => chain.phase === 'running' && chain.id === id).then(
                    () => {
                        timer.cancel();
                        chain = nextChain(chain, {
                            at: now(),
                            id,
                            type: 'settled',
                        });
                        resolve(undefined);
                    },
                    (err) => {
                        timer.cancel();
                        chain = nextChain(chain, {
                            at: now(),
                            id,
                            type: 'failed',
                        });
                        reject(err);
                    },
                );
            });
        });
        tail = next.catch(() => {});
        return next;
    };
    return Object.assign(serial, { state: () => chain });
}

/**
 * the asks «tick all» takes (FRM-589): open and pressable; never a look or 🧪 card, drawn apart in the pinned group
 * @param {Ask[]} asks
 * @param {(id: string) => PressState} stateOf
 */
export const tickAllTakes = (asks, stateOf) =>
    asks.filter(
        (a) =>
            a.id !== null && !isPinnedCard(a.text) && stateOf(a.id) === 'ready',
    );

/**
 * «tick all» on the one thread `sid` names: a tick line per ask it takes, the single tick's shape, in that thread's
 * ticks file alone, one write
 * @param {TicksIo} io
 * @param {string} dir the ticks folder
 * @param {{ sid: string, asks: Ask[], taken: number }[]} rows every thread on the deck
 * @param {string} sid
 * @param {(id: string) => PressState} stateOf
 * @param {(id: string) => string | undefined} steerOf a steer typed in an ask's box rides its tick, as with one tick
 * @param {number} at
 * @returns {Promise<Ask[]>} the asks it ticked
 */
export async function tickAll(io, dir, rows, sid, stateOf, steerOf, at) {
    const row = rows.find((r) => r.sid === sid);
    const takes = row ? tickAllTakes(row.asks, stateOf) : [];
    if (!row || takes.length === 0) return [];
    await rewrite(io, `${dir}/${sid}.jsonl`, (text) =>
        takes.reduce((was, a) => {
            const id = /** @type {string} */ (a.id);
            const press = pressOf(
                { ...a, id },
                'tick',
                at,
                steerOf(id)?.trim(),
            );
            return withPress(was, press, row.taken);
        }, text ?? ''),
    );
    return takes;
}

/**
 * the asks updated under their id since the last read (FRM-620 W1, W2, W13): a new text or pick on an id seen before.
 * herdr's state file carries no «changed» flag, so the deck tells by what it saw; an ask that left is forgotten
 * @param {Record<string, string>} seen `sid:id` → the text and pick it last had
 * @param {{ sid: string, asks: { id: string | null, text: string, pick?: string | null }[] }[]} rows
 * @returns {{ seen: Record<string, string>, updated: string[] }}
 */
export function askRounds(seen, rows) {
    /** @type {Record<string, string>} */
    const next = {};
    const updated = [];
    for (const s of rows)
        for (const ask of s.asks) {
            if (!ask.id) continue;
            const key = `${s.sid}:${ask.id}`;
            next[key] = `${ask.text}\n${ask.pick ?? ''}`;
            if (key in seen && seen[key] !== next[key]) updated.push(key);
        }
    return { seen: next, updated };
}

/**
 * what a key in a steer box does to its ask, read against his press as the one record has it: no shelf read between
 * two keys, so Enter then ⌥Enter takes the replay over the tick at once (FRM-628:W1)
 * @template {{ sid: string, asks: Ask[] }} R
 * @param {R[]} rows @param {string} key the box's `sid:id` @param {{ isPush: boolean, verdict: 'tick' | 'replay' }} chord
 * @param {(s: R, id: string | null) => Pressed} pressOf
 * @returns {{ s: R, ask: Ask, act: ReturnType<typeof pressAct> } | null} null: its ask left
 */
export function steerKeyAct(rows, key, chord, pressOf) {
    for (const s of rows)
        for (const ask of s.asks) {
            if (`${s.sid}:${ask.id}` !== key) continue;
            return { act: pressAct(pressOf(s, ask.id), chord), ask, s };
        }
    return null;
}

/** @param {number} ms */
const clock = (ms) => new Date(ms).toTimeString().slice(0, 5);

/**
 * a row's 🔥: on from its state file; a press the stash has not answered yet shows the state it asked for, for at most
 * PENDING_MS; the tooltip is its name, with the time it went on (dima, 23:08)
 * @param {{ since: number } | null | undefined} hot
 * @param {{ at: number, on: boolean } | null | undefined} pressed
 * @param {number} now
 */
export function hotOf(hot, pressed, now) {
    const isRead = Boolean(hot);
    const isPending =
        pressed != null &&
        pressed.on !== isRead &&
        now - pressed.at < PENDING_MS;
    return {
        isOn: isPending && pressed ? pressed.on : isRead,
        isPending,
        tip:
            hot && typeof hot.since === 'number'
                ? `keep hot: on since ${clock(hot.since)}`
                : 'keep hot',
    };
}

/**
 * each thread's newest hot press in the band file, from whichever band or row wrote it, so the row draws a press made
 * on the band above the chat too
 * @param {string | null} text
 * @returns {Map<string, { at: number, on: boolean }>}
 */
export function hotPresses(text) {
    /** @type {Map<string, { at: number, on: boolean }>} */
    const presses = new Map();
    for (const line of (text ?? '').split('\n')) {
        let p;
        try {
            p = JSON.parse(line);
        } catch {
            continue;
        }
        if (
            p?.button !== 'hot' ||
            typeof p.sid !== 'string' ||
            typeof p.at !== 'number'
        )
            continue;
        const was = presses.get(p.sid);
        if (!was || p.at > was.at)
            presses.set(p.sid, { at: p.at, on: p.on === true });
    }
    return presses;
}

/**
 * a key orbit kept in the deck's store: an ask's draft, its files and the files it sent, by `<sid>:<id>`, and the
 * rounds; a plan's (`<sid>:plan`) are x-herdr-phases' own
 * @param {string} key
 */
export function isOrbitKey(key) {
    if (key === 'seen' || key === 'updated') return true;
    const ask = /^steer(-files|-sent)?:(.+)$/.exec(key)?.[2];
    return !!ask && !ask.endsWith(':plan');
}

/**
 * askRounds against what the copy kept: the updated set carried and stored, the keys whose steer clears now (their
 * kept steer cleared here). null: the copy just started, so the stored set comes back
 * @param {KeptStore} store
 * @param {Set<string> | null} updated
 * @param {Parameters<typeof hasLeft>[0] & Parameters<typeof askRounds>[1]} rows
 */
export function roundsKept(store, updated, rows) {
    const was = updated ?? new Set(JSON.parse(kept(store, 'updated') ?? '[]'));
    const before = JSON.parse(kept(store, 'seen') ?? '{}');
    const { seen: drawn, updated: cleared } = askRounds(before, rows);
    // an ask not drawn and not gone keeps what was seen of it, so a round that changed it meanwhile still clears its
    // steer; one of a thread no read finds only while he left something on it, or the list would grow for good
    const hasHis = (/** @type {string} */ key) =>
        was.has(key) ||
        Boolean(
            kept(store, `steer:${key}`) || kept(store, `steer-files:${key}`),
        );
    const undrawn = Object.entries(before).filter(
        ([key]) =>
            !hasLeft(rows, key) &&
            (rows.some((r) => r.sid === key.split(':')[0]) || hasHis(key)),
    );
    const seen = { ...Object.fromEntries(undrawn), ...drawn };
    for (const key of cleared) keep(store, `steer:${key}`, '');
    const now = new Set([...was, ...cleared].filter((key) => key in seen));
    keep(store, 'seen', JSON.stringify(seen));
    keep(store, 'updated', JSON.stringify([...now]));
    return { cleared, updated: now };
}

/**
 * a keep-hot ask made after `seen`, or null: an ask from before the deck started never fires
 * @param {unknown} ask what `shared(HOT_ASK)` holds @param {number} seen
 * @returns {{ at: number, on: boolean, sid: string, hours?: number | null } | null}
 */
export function freshHotAsk(ask, seen) {
    const a =
        /** @type {{ at?: unknown, on?: unknown, sid?: unknown, hours?: unknown } | null} */ (
            ask
        );
    if (
        typeof a?.at !== 'number' ||
        a.at <= seen ||
        typeof a.on !== 'boolean' ||
        typeof a.sid !== 'string'
    )
        return null;
    const { at, on, sid } = a;
    return a.hours === null || typeof a.hours === 'number'
        ? { at, hours: a.hours, on, sid }
        : { at, on, sid };
}
