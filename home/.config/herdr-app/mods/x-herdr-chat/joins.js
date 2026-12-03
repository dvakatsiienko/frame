// the magic send (FRM-564): a click on send joins the thread's running turn instead of starting one. the chatter appends
// one `{id, text}` row to the thread's join file in the shelf, under the lock dir x-mod-stash takes too
// (`<sid>.jsonl.lock`, a mkdir); the stash hands the rows into the turn and lists each id in the thread's herdr state as
// `joins: {joined, waiting, push}`, `joined` only once the turn that took it completed (FRM-584's contract)

import { GRADE_LEAD } from './note-text.js';

export const JOINS_DIR = '.claude/shelf/herdr-joins';
// how long a click waits for a lock the stash holds before it gives the text back
const LOCK_WAIT_MS = 2000;
const LOCK_RETRY_MS = 100;
// a lock dir this old was left by a crash, never by a live writer (both hold it for well under a second): broken and
// taken. x-mod-stash's hand-back reads the same age (`JOIN_LOCK_STALE_MS` in its register.tsx)
export const JOIN_LOCK_STALE_MS = 30 * 1000;
// a row the thread's state lists nowhere this long after the write was never taken: the stash is off or gone
export const JOIN_TAKE_MS = 60 * 1000;
// how long the button reads «joined»
export const JOINED_SHOWN_MS = 3000;

/** @typedef {{ joined?: string[], waiting?: string[], push?: string[] }} Joins */
/**
 * @typedef {{ lock: (path: string) => Promise<boolean>, unlock: (path: string) => Promise<void>,
 *   lockAge: (path: string) => Promise<number | null>,
 *   read: (path: string) => Promise<string | null>,
 *   write: (path: string, text: string, expected: string | null) => Promise<unknown>,
 *   sleep: (ms: number) => Promise<void>, now: () => number }} JoinIo
 */

/**
 * a file two chats write, the join file or the grades file, rewritten under its lock dir: «none» when there is nothing
 * to write; «held» when the lock stays held past ~2 s or the write fails, nothing written then
 * @param {JoinIo} io @param {string} path @param {(was: string | null) => string | null} edit null: nothing to write
 * @returns {Promise<'written' | 'none' | 'held'>}
 */
export async function editLocked(io, path, edit) {
    const lock = `${path}.lock`;
    const until = io.now() + LOCK_WAIT_MS;
    while (!(await io.lock(lock))) {
        const age = await io.lockAge(lock);
        if (age !== null && age >= JOIN_LOCK_STALE_MS)
            await io.unlock(lock).catch(() => {});
        if (io.now() >= until) return 'held';
        await io.sleep(LOCK_RETRY_MS);
    }
    try {
        // herdr writes only over the text it read, null for a new file
        const was = await io.read(path);
        const next = edit(was);
        if (next === null) return 'none';
        await io.write(path, next, was);
        return 'written';
    } catch {
        return 'held';
    } finally {
        await io.unlock(lock).catch(() => {});
    }
}

/**
 * a grade's row the stash hands apart from his words (FRM-630), its level past halt beside it (FRM-722): the stash reads
 * a hot one as its own kind, which pushes
 * @typedef {{ kind: 'grade', level?: 'siesta' | 'hot' } | null} JoinKind
 */
/** @param {string} id @param {string} text @param {JoinKind} kind */
const rowOf = (id, text, kind) => (kind ? { id, ...kind, text } : { id, text });

/** the join kind a note's row carries @param {{ grade?: unknown, level?: string | null }} note @returns {JoinKind} */
export const joinKindOf = (note) =>
    note.grade
        ? note.level === 'siesta' || note.level === 'hot'
            ? { kind: 'grade', level: note.level }
            : { kind: 'grade' }
        : null;

/** any row appended whole, a reaction's included (FRM-582) @param {JoinIo} io @param {string} path @param {object} row */
export const appendRow = async (io, path, row) =>
    (await editLocked(io, path, (was) => {
        const head = was && !was.endsWith('\n') ? `${was}\n` : (was ?? '');
        return `${head}${JSON.stringify(row)}\n`;
    })) === 'written';

/** one join row appended @param {JoinIo} io @param {string} path @param {string} id @param {string} text @param {JoinKind} [kind] */
export const appendJoin = (io, path, id, text, kind = null) =>
    appendRow(io, path, rowOf(id, text, kind));

/**
 * a waiting join's words replaced, its id and place kept; false when its row is gone (a turn took it) or not written
 * yet, the file as it was @param {JoinIo} io @param {string} path @param {string} id @param {string} text @param {JoinKind} [kind]
 */
export const retextJoin = async (io, path, id, text, kind = null) =>
    (await editLocked(io, path, (was) => {
        let isFound = false;
        const next = (was ?? '')
            .split('\n')
            .map((line) => {
                try {
                    if (JSON.parse(line)?.id !== id) return line;
                    isFound = true;
                    return JSON.stringify(rowOf(id, text, kind));
                } catch {
                    return line;
                }
            })
            .join('\n');
        return isFound ? next : null;
    })) === 'written';

/**
 * a waiting join's row leaves the file: «none» when no row holds it (a turn took it, or the write that adds it has not
 * landed) @param {JoinIo} io @param {string} path @param {string} id
 */
export const takeOutJoin = (io, path, id) =>
    editLocked(io, path, (was) => {
        const next = dropJoin(was ?? '', id);
        return next === (was ?? '') ? null : next;
    });

/** a waiting join taken back, false with nothing written @param {JoinIo} io @param {string} path @param {string} id */
export const takeBackJoin = async (io, path, id) =>
    (await takeOutJoin(io, path, id)) === 'written';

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

/**
 * the rows an ended thread handed back that the quill has not taken yet, in send order; an id's first row wins
 * @param {string} file the `back/<sid>.jsonl` file @param {string[]} taken ids already brought back
 * @returns {{ ids: string[], texts: string[] }}
 */
export function backTexts(file, taken) {
    /** @type {Map<string, string>} */
    const rows = new Map();
    for (const line of file.split('\n')) {
        let row;
        try {
            row = JSON.parse(line);
        } catch {
            continue;
        }
        const { id, text } = row ?? {};
        if (typeof id !== 'string' || !id || rows.has(id)) continue;
        if (typeof text === 'string' && text.trim()) rows.set(id, text);
    }
    const kept = [...rows].filter(([id]) => !taken.includes(id));
    return { ids: kept.map(([id]) => id), texts: kept.map(([, t]) => t) };
}

/**
 * where a join stands: «joined», still «waiting» on the thread, «pending» until its state lists it, or «not taken» once
 * it is listed nowhere a minute after the write
 * @param {Joins | null | undefined} joins @param {string} id @param {number} writtenAt @param {number} now
 * @returns {'joined' | 'waiting' | 'pending' | 'not taken'}
 */
export function joinStatus(joins, id, writtenAt, now) {
    if (joins?.joined?.includes(id)) return 'joined';
    if (joins?.waiting?.includes(id) || joins?.push?.includes(id))
        return 'waiting';
    return now - writtenAt >= JOIN_TAKE_MS ? 'not taken' : 'pending';
}

/**
 * why a send pushes instead of joining, in the button's few words; null when it joins
 * @param {Joins | null | undefined} joins
 */
export function pushReason(joins) {
    if (!joins) return 'Sent: joins are off for this thread';
    return null;
}

/** the join file without one id's rows, every other line as written @param {string} file @param {string} id */
export function dropJoin(file, id) {
    return file
        .split('\n')
        .filter((line) => {
            try {
                return JSON.parse(line)?.id !== id;
            } catch {
                return true;
            }
        })
        .join('\n');
}

// x-mod-stash hands joins into a turn as one model-only context line (slipstream.ts `slipstreamNotes`)
const JOINED_HEAD =
    /^💨 dima wrote (?:this|these \d+, in order,) in herdr while you worked; it joins this turn as his own words:\n/;

/**
 * the joins a transcript record carries, in order: the chat draws each as his own message
 * @param {any} entry @returns {string[]}
 */
export function joinedTexts(entry) {
    if (
        entry?.type !== 'attachment' ||
        entry.attachment?.type !== 'hook_additional_context'
    )
        return [];
    return (entry.attachment.content ?? []).flatMap(
        (/** @type {unknown} */ line) => {
            if (typeof line !== 'string') return [];
            // a grade's row comes as its own line, whole (the stash's grade rows)
            if (line.startsWith(GRADE_LEAD)) return [line];
            if (!JOINED_HEAD.test(line)) return [];
            return line
                .replace(JOINED_HEAD, '')
                .replace(/^«/, '')
                .replace(/»$/, '')
                .split('»\n«');
        },
    );
}
