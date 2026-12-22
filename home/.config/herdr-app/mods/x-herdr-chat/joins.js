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
// taken, by the steps x-mod-stash takes too (`takeShelfLock` in its shelf-lock.ts), its age the same
export const JOIN_LOCK_STALE_MS = 30 * 1000;
// a row the thread's state lists nowhere this long after the write was never taken: the stash is off or gone
export const JOIN_TAKE_MS = 60 * 1000;
// how long the button reads «joined»
export const JOINED_SHOWN_MS = 3000;

// what he reads when a turn was quicker than his edit, his × or his take-back
export const JOINED_FIRST = 'it joined the turn first';

/** what a thread's state lists of its joins; `taken`: a running turn is taking them @typedef {{ joined?: readonly string[], taken?: readonly string[], waiting?: readonly string[], push?: readonly string[] }} Joins */

/** the join ids a turn has: the ones a running turn is taking, and the ones a finished turn joined @param {Joins | null | undefined} joins */
export const takenIds = (joins) => [
    ...(joins?.taken ?? []),
    ...(joins?.joined ?? []),
];

/** @param {Joins | null | undefined} joins @param {string} id */
export const hasTurn = (joins, id) => takenIds(joins).includes(id);

/**
 * @typedef {{ lock: (path: string) => Promise<boolean>, unlock: (path: string) => Promise<void>,
 *   lockAge: (path: string) => Promise<number | null>, move: (from: string, to: string) => Promise<boolean>,
 *   read: (path: string) => Promise<string | null>,
 *   write: (path: string, text: string, expected: string | null) => Promise<unknown>,
 *   sleep: (ms: number) => Promise<void>, now: () => number }} JoinIo
 */

/** @param {JoinIo} io @param {string} lock */
async function isStale(io, lock) {
    const age = await io.lockAge(lock);
    return age !== null && age >= JOIN_LOCK_STALE_MS;
}
/**
 * a stale lock broken and taken, by one breaker at a time, its age read again under the breaker's own lock:
 * of two that both read it stale, the second would remove the first's fresh one
 * @param {JoinIo} io @param {string} lock
 */
async function takeStaleLock(io, lock) {
    if (!(await isStale(io, lock))) return false;
    const breaker = `${lock}.break`;
    if (!(await io.lock(breaker))) {
        if (!(await isStale(io, breaker))) return false;
        // moved aside under a name of its own: a second waiter's move then fails, never removing a fresh breaker
        const aside = `${breaker}.${io.now()}.${Math.random()}`;
        if (await io.move(breaker, aside)) await io.unlock(aside);
        return false;
    }
    try {
        if (!(await isStale(io, lock))) return false;
        await io.unlock(lock).catch(() => {});
        return await io.lock(lock);
    } finally {
        await io.unlock(breaker).catch(() => {});
    }
}

/**
 * a file two chats write, the join file or the grades file, rewritten under its lock dir: «none» when there is nothing
 * to write; «held» when the lock stays held past ~2 s or the write fails, nothing written then
 * @param {JoinIo} io @param {string} path @param {(was: string | null) => string | null} edit null: nothing to write
 * @returns {Promise<'written' | 'none' | 'held'>}
 */
export async function editLocked(io, path, edit) {
    const lock = `${path}.lock`;
    const until = io.now() + LOCK_WAIT_MS;
    while (!(await io.lock(lock)) && !(await takeStaleLock(io, lock))) {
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
 * where a join stands: «joined», «taken» by a turn that still runs, still «waiting» on the thread, «pending» until its state lists it, or «not taken» once
 * it is listed nowhere a minute after the write
 * @param {Joins | null | undefined} joins @param {string} id @param {number} writtenAt @param {number} now
 * @returns {'joined' | 'taken' | 'waiting' | 'pending' | 'not taken'}
 */
export function joinStatus(joins, id, writtenAt, now) {
    if (joins?.joined?.includes(id)) return 'joined';
    if (hasTurn(joins, id)) return 'taken';
    if (joins?.waiting?.includes(id) || joins?.push?.includes(id))
        return 'waiting';
    return now - writtenAt >= JOIN_TAKE_MS ? 'not taken' : 'pending';
}

/**
 * why a send pushes instead of joining, in the button's few words; null when it joins
 * @param {Joins | null | undefined} joins
 */
export function pushReason(joins) {
    if (!joins) return 'sent: joins are off for this thread';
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

// x-mod-stash hands joins into a turn as one model-only context line (slipstream.ts `slipstreamNotes`), headed by the
// pitch emoji of its day: any emoji may open it, so a swap in the store hides no line already written, and so does the
// «?» of a store that did not read; the set is quiet.ts's `EMOJI`
const JOINED_HEAD =
    /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}]|\u200D|\uFE0F|[0-9#*]\uFE0F?\u20E3|\?)+ dima wrote (?:this|these \d+, in order,) in herdr while you worked; it joins this turn as his own words:\n/u;

// a waiting message the stash handed into the turn as his own prompt (FRM-764); any other plugin's prompt is not his
const HIS_SENDER = 'x-mod-stash';
/** @param {any} origin a record's own, the sender Claude Code names */
export const isSentAsHis = (origin) =>
    origin?.name === HIS_SENDER && origin.asUser === true;
// it sends his «/name args» as «run /name args», since Claude Code refuses a prompt that opens with a slash
export const SENT_AS_RUN = /^run (\/)/;

/**
 * the joins a transcript record carries, in order: the chat draws each as his own message
 * @param {any} entry @returns {string[]}
 */
export function joinedTexts(entry) {
    const sent = entry?.type === 'attachment' ? entry.attachment : null;
    if (sent?.type === 'queued_command')
        return isSentAsHis(sent.origin) &&
            typeof sent.prompt === 'string' &&
            sent.prompt
            ? [sent.prompt.replace(SENT_AS_RUN, '$1')]
            : [];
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
