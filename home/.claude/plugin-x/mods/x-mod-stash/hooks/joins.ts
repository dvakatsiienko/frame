import type { EngineInterface } from 'claude-code';

import {
    AGENT_LINE,
    SENT_LINES,
    agentText,
    sentAsHis,
} from './his-messages.ts';
import { type JoinRow, joinRows } from './orbit.ts';
import { dropTicks, inMarking, recordTick } from './orbit-store.ts';
import {
    bookOf,
    grantOf,
    reactionTake,
    settleReactions,
    tookInto,
    yesPresses,
    yesWithdrawn,
} from './reactions.ts';
import { currentId, homeDir, identity } from './session-identity.ts';
import { herdrRows, partsShown } from './settings-store.ts';
import { unknownKinds } from './slipstream.ts';
import { noteHerdrJoins } from './turn-log.ts';
import { serial, writeWhole } from './util.ts';

// dima's rows herdr writes into a thread's turn: the one reader of `herdr-joins/`, taken into a turn, stamped at its end,
// handed back when the thread ends

// the join queue (FRM-584): `join-taken:<sid>` the ids handed into the running turn, `join-done:<sid>` the ids a
// completed turn took, which herdr reads as `joined`, kept whole while the thread lives, since its rows stay in the file
export const JOIN_TAKEN = 'join-taken:';
export const JOIN_DONE = 'join-done:';
// `join-sent:<sid>`: his messages sent into a turn as his own prompts (FRM-764), each until its delivery is proven; a sent
// id is on the taken list too
export const JOIN_SENT = 'join-sent:';
// `join-reactions:<sid>`: his reactions' book (reactions.ts `ReactionBook`), so a delivered one stays delivered
export const JOIN_REACTIONS = 'join-reactions:';
// `join-owed:<sid>`: an ended thread whose hand-back a held lock refused, retried at the sweep
export const JOIN_OWED = 'join-owed:';
const JOINS_DIR = 'herdr-joins';
const joinsFile = (home: string, sid: string) =>
    `${home}/.claude/shelf/${JOINS_DIR}/${sid}.jsonl`;
const idsOf = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
// a list the store will not give throws: read as empty, it would hand every row in again
export async function joinsOf($: EngineInterface, home: string, sid: string) {
    const rows = joinRows(
        await $.fs.read(joinsFile(home, sid)).catch(() => ''),
    );
    const done = idsOf(await $.store.get(JOIN_DONE + sid));
    const taken = idsOf(await $.store.get(JOIN_TAKEN + sid));
    return { done, rows, taken };
}
// a take and a turn's settle both read and write the taken list across awaits: parallel tool calls wait their turn
export const joinsLocked = serial();
type SentJoin = { at: number; id: string; text: string };
async function sentOf($: EngineInterface, sid: string) {
    const v = await $.store.get(JOIN_SENT + sid);
    return Array.isArray(v) ? (v as SentJoin[]) : [];
}
// the sends whose answer this process still waits for: any other record lost its answer to a reload or a quit
const awaited = new Set<string>();
// when a send whose answer is lost may be called dropped: a prompt that starts a turn finds the queue drained and a thread
// that ends reads no more, but at a step the queue may hold it still
type ProofAt = 'step' | 'prompt' | 'end';
// the rows no turn took yet, the sends whose answer was lost settled first
export async function freshJoins(
    $: EngineInterface,
    home: string,
    sid: string,
    at: ProofAt = 'step',
) {
    await proveSends($, home, sid, at);
    const { done, rows, taken } = await joinsOf($, home, sid);
    return {
        fresh: rows.filter(
            (r) => !done.includes(r.id) && !taken.includes(r.id),
        ),
        taken,
    };
}
// sends about to go: kept before the first leaves, so a reload in between finds them
export async function holdSends(
    $: EngineInterface,
    sid: string,
    sends: readonly SentJoin[],
) {
    const ids = sends.map((s) => s.id);
    await $.store.set(JOIN_SENT + sid, [...(await sentOf($, sid)), ...sends]);
    const taken = idsOf(await $.store.get(JOIN_TAKEN + sid));
    await $.store.set(JOIN_TAKEN + sid, [...taken, ...ids]);
}
export const awaitSend = (id: string) => {
    awaited.add(id);
};
// rows that stand in the transcript as his own words read joined for good, whatever becomes of the turn
export async function landJoins(
    $: EngineInterface,
    sid: string,
    ids: readonly string[],
) {
    const done = idsOf(await $.store.get(JOIN_DONE + sid));
    await $.store.set(JOIN_DONE + sid, [...done, ...ids]);
    await untake($, sid, ids);
    await noteHerdrJoins($, ids.length).catch(() => undefined);
}
// a send answered: delivered, its row reads joined for good, whatever becomes of the turn; not delivered, it waits again in
// its place. a record already settled (the thread left meanwhile) is left alone
export async function settleSends(
    $: EngineInterface,
    sid: string,
    ids: readonly string[],
    isDelivered: boolean,
) {
    for (const id of ids) awaited.delete(id);
    const sent = await sentOf($, sid);
    const settled = sent.filter((s) => ids.includes(s.id)).map((s) => s.id);
    if (!settled.length) return;
    if (isDelivered) await landJoins($, sid, settled);
    else await untake($, sid, settled);
    const left = sent.filter((s) => !settled.includes(s.id));
    if (left.length) await $.store.set(JOIN_SENT + sid, left);
    else await $.store.delete(JOIN_SENT + sid);
}
// a send whose answer is lost settles by the transcript: its row is the proof
async function proveSends(
    $: EngineInterface,
    home: string,
    sid: string,
    at: ProofAt,
) {
    // a thread that ends hears no more answers, so one still awaited is proven there too
    const lost = (await sentOf($, sid)).filter(
        (s) => at === 'end' || !awaited.has(s.id),
    );
    if (!lost.length) return;
    const read = await $.process.run(['sh', '-c', SENT_LINES, 'sh', home, sid]);
    if (read.exitCode !== 0) throw new Error('the transcript was not read');
    const said = sentAsHis(read.stdout);
    // each transcript row proves one send, so the same words sent twice need two
    const isSaid = (s: SentJoin) => {
        const n = said.findIndex(
            (t) => t.text === s.text.trim() && t.at >= s.at,
        );
        if (n >= 0) said.splice(n, 1);
        return n >= 0;
    };
    const delivered = lost.filter(isSaid).map((s) => s.id);
    const dropped = lost
        .map((s) => s.id)
        .filter((id) => !delivered.includes(id));
    await settleSends($, sid, delivered, true);
    if (at !== 'step') await settleSends($, sid, dropped, false);
}
// the rows no turn took yet, handed into this one in order, and held as taken until it completes; a list that cannot
// be kept hands nothing in, so a row is never joined unstamped
export async function takeJoins(
    $: EngineInterface,
    isMine: (row: JoinRow) => boolean = () => true,
) {
    const sid = await currentId($);
    const home = await homeDir($).catch(() => undefined);
    if (!sid || !home || !(await partsShown($))('stash.joins')) return [];
    const { fresh: free, taken } = await freshJoins($, home, sid);
    const fresh = free.filter(isMine);
    if (!fresh.length) return [];
    await $.store.set(JOIN_TAKEN + sid, [...taken, ...fresh.map((r) => r.id)]);
    for (const kind of unknownKinds(fresh))
        $.ui.log(
            `x-mod-stash: error: a herdr join of kind «${kind}» names no row of the kinds table; it joined as an unknown kind`,
        );
    if (!fresh.some((r) => r.reaction)) return fresh;
    const book = bookOf(
        await $.store.get(JOIN_REACTIONS + sid).catch(() => undefined),
    );
    const grants = await tickYes($, home, sid, yesPresses(fresh, book));
    const take = reactionTake(fresh, book, await herdrRows($, home), grants);
    // a yes he took back, or a 👎 he added, takes the tick with it, even after its turn landed
    for (const messageId of yesWithdrawn(fresh))
        await inMarking(() => dropTicks($, reactionTickId(messageId))).catch(
            () => undefined,
        );
    // a book that cannot be kept never costs the turn his rows, which are already held as taken
    await $.store
        .set(JOIN_REACTIONS + sid, tookInto(book, take))
        .catch((err: unknown) =>
            $.ui.log(
                `x-mod-stash: error: the reactions book was not kept (${String(err)}); his reactions join this turn as read`,
            ),
        );
    return take.rows;
}
// herdr rows typed by hand: a line, a note on selected words, a slash command; a tick, a reaction, a grade are presses
const TYPED_JOINS = ['typed', 'annotation', 'slash'] as const;
// when he typed the newest row taken, if he typed it (FRM-751): herdr stamps no time on a row, so the file's last
// write says it; a grade written after a typed row is the newest, and counts for nothing
export async function typedJoinAt(
    $: EngineInterface,
    rows: readonly { kind: string }[],
) {
    const newest = rows.at(-1);
    if (!newest || !(TYPED_JOINS as readonly string[]).includes(newest.kind))
        return undefined;
    const sid = await currentId($).catch(() => undefined);
    const home = await homeDir($).catch(() => undefined);
    if (!sid || !home) return undefined;
    return (await $.fs.stat(joinsFile(home, sid)).catch(() => undefined))
        ?.mtimeMs;
}
// his yes on an agent's message that asks one command is a tick of that command (FRM-742): the herdr row is his proof,
// the words come from the transcript entry the row names, and a record that cannot be kept ticks nothing; the commands
// that were recorded, by message id
const reactionTickId = (messageId: string) => `reaction:${messageId}`;
const MESSAGE_ID = /^[\w-]{8,64}$/;
async function tickYes(
    $: EngineInterface,
    home: string,
    sid: string,
    presses: ReadonlyMap<string, { at: number; firstWords: string }>,
) {
    const granted = new Map<string, string>();
    if (!presses.size || !(await partsShown($))('stash.reactions'))
        return granted;
    for (const [messageId, press] of presses) {
        if (!MESSAGE_ID.test(messageId)) continue;
        const said = await $.process
            .run(['sh', '-c', AGENT_LINE, 'sh', home, sid, messageId])
            .then((r) => agentText(r.stdout.trim(), messageId))
            .catch(() => '');
        const command = grantOf(said);
        if (!command) continue;
        const isKept = await inMarking(() =>
            recordTick($, {
                at: press.at,
                id: reactionTickId(messageId),
                targets: [command],
                text: press.firstWords,
            }),
        )
            .then(() => true)
            .catch(() => false);
        if (isKept) granted.set(messageId, command);
    }
    return granted;
}
// a completed turn stamps what it took; an interrupted or failed one hands it in again at the next turn
export async function settleJoins($: EngineInterface, isLanded: boolean) {
    const sid = await currentId($);
    if (!sid) return;
    // a sent message settles by its own delivery, never by this turn's end
    const sent = (await sentOf($, sid)).map((s) => s.id);
    const taken = idsOf(
        await $.store.get(JOIN_TAKEN + sid).catch(() => undefined),
    ).filter((id) => !sent.includes(id));
    if (!taken.length) return;
    const book = bookOf(
        await $.store.get(JOIN_REACTIONS + sid).catch(() => undefined),
    );
    if (book.on.length || book.off.length)
        await $.store.set(
            JOIN_REACTIONS + sid,
            settleReactions(book, isLanded),
        );
    if (isLanded) {
        await noteHerdrJoins($, taken.length).catch(() => undefined);
        const done = idsOf(await $.store.get(JOIN_DONE + sid));
        await $.store.set(JOIN_DONE + sid, [...done, ...taken]);
    }
    await untake($, sid, taken);
}
// a dropped catch-up's own rows go back, and only those: a row a prompt took meanwhile stays taken by its turn
export async function untakeJoins($: EngineInterface, ids: readonly string[]) {
    const sid = await currentId($);
    if (sid && ids.length) await untake($, sid, ids);
}
async function untake($: EngineInterface, sid: string, ids: readonly string[]) {
    const taken = idsOf(await $.store.get(JOIN_TAKEN + sid));
    const kept = taken.filter((id) => !ids.includes(id));
    if (kept.length) await $.store.set(JOIN_TAKEN + sid, kept);
    else await $.store.delete(JOIN_TAKEN + sid);
}
// a thread that ends hands the rows it never joined back to herdr: they move to `herdr-joins/back/<sid>.jsonl` as
// herdr wrote them, under the lock dir both sides take (`<sid>.jsonl.lock`, no compare-and-swap exists: clio's call 7);
// a lock held elsewhere answers false, and the sweep tries again
async function forgetJoins($: EngineInterface, sid: string) {
    await $.store.delete(JOIN_TAKEN + sid).catch(() => undefined);
    await $.store.delete(JOIN_DONE + sid).catch(() => undefined);
    await $.store.delete(JOIN_REACTIONS + sid).catch(() => undefined);
    await $.store.delete(JOIN_SENT + sid).catch(() => undefined);
}
// a lock dir this old was left by a crash, never by a live writer (both hold it for well under a second): broken and
// taken. herdr's chat reads the same age (`JOIN_LOCK_STALE_MS` in x-herdr-chat/joins.js:12)
const JOIN_LOCK_STALE_MS = 30 * 1000;
export async function takeJoinLock($: EngineInterface, lock: string) {
    if ((await $.process.run(['mkdir', lock])).exitCode === 0) return true;
    if (!(await isJoinLockStale($, lock))) return false;
    // one breaker at a time, the age read again under it: two waiters that both read the lock stale once both broke it,
    // the second removing the first's fresh lock (FRM-555 step 130); a breaker lock a crash left is stale the same way
    const breaker = `${lock}.break`;
    if ((await $.process.run(['mkdir', breaker])).exitCode !== 0) {
        if (!(await isJoinLockStale($, breaker))) return false;
        // moved aside under a name of its own: a second waiter's move then fails, never removing a fresh breaker
        const aside = `${breaker}.${identity.proc?.pid ?? 0}.${await $.clock.now()}`;
        if ((await $.process.run(['mv', breaker, aside])).exitCode === 0)
            await $.process.run(['rmdir', aside]);
        return false;
    }
    try {
        if (!(await isJoinLockStale($, lock))) return false;
        await $.process.run(['rmdir', lock]);
        return (await $.process.run(['mkdir', lock])).exitCode === 0;
    } finally {
        await $.process.run(['rmdir', breaker]);
    }
}
async function isJoinLockStale($: EngineInterface, lock: string) {
    const at = (await $.fs.stat(lock).catch(() => undefined))?.mtimeMs;
    return at !== undefined && (await $.clock.now()) - at >= JOIN_LOCK_STALE_MS;
}
// one job under a lock dir several sessions take: a live holder waited out for 2 s, then a throw
export async function whileLocked<T>(
    $: EngineInterface,
    lock: string,
    job: () => Promise<T>,
) {
    for (let tries = 0; !(await takeJoinLock($, lock)); tries++) {
        if (tries === 20) throw new Error('another session holds its lock');
        // a process sleep spends none of the hook's 10 s budget, where $.clock.sleep would (engine.md)
        await $.process.run(['sleep', '0.1']);
    }
    try {
        return await job();
    } finally {
        await $.process.run(['rmdir', lock]);
    }
}
export async function handBackJoins(
    $: EngineInterface,
    home: string,
    sid: string,
) {
    const file = joinsFile(home, sid);
    // no join folder, no joins; otherwise the file is read only under the lock, so a row herdr writes meanwhile goes too
    const hasDir = await $.fs
        .exists(`${home}/.claude/shelf/${JOINS_DIR}`)
        .catch(() => false);
    if (!hasDir) {
        await forgetJoins($, sid);
        return true;
    }
    const lock = `${file}.lock`;
    if (!(await takeJoinLock($, lock))) return false;
    if ((await $.fs.read(file).catch(() => undefined)) === undefined) {
        await $.process.run(['rmdir', lock]);
        await forgetJoins($, sid);
        return true;
    }
    try {
        // every line no turn joined goes back as herdr wrote it, a line this side could not read included; a reaction
        // never goes to a successor (his tick, 26 Nov): it was on this thread's bubble
        await proveSends($, home, sid, 'end');
        const { done } = await joinsOf($, home, sid);
        const text = await $.fs.read(file).catch(() => '');
        const joined = new Set(
            joinRows(text)
                .filter((r) => done.includes(r.id))
                .map((r) => r.line),
        );
        const back = text
            .split('\n')
            .filter(
                (line) => line.trim() && !joined.has(line) && !isReaction(line),
            );
        if (back.length) {
            const dir = `${home}/.claude/shelf/${JOINS_DIR}/back`;
            await $.process.run(['mkdir', '-p', dir]);
            const kept = await $.fs.read(`${dir}/${sid}.jsonl`).catch(() => '');
            await writeWhole(
                $,
                identity.proc?.pid ?? 0,
                `${dir}/${sid}.jsonl`,
                `${kept}${back.map((line) => `${line}\n`).join('')}`,
            );
        }
        await $.process.run(['rm', '-f', file]);
    } finally {
        await $.process.run(['rmdir', lock]);
    }
    await forgetJoins($, sid);
    return true;
}

// a reaction row, whole or broken, is this thread's bubble's: it never goes back
function isReaction(line: string) {
    try {
        return (
            (JSON.parse(line) as { kind?: unknown } | null)?.kind === 'reaction'
        );
    } catch {
        return false;
    }
}

// a conversation that leaves hands its taken rows back; a hand-back that fails is owed, so a later start retries it
export async function leaveJoins($: EngineInterface, sid: string) {
    const home = await homeDir($).catch(() => undefined);
    const isHandedBack = home
        ? await handBackJoins($, home, sid).catch(() => false)
        : true;
    if (!isHandedBack)
        await $.store.set(JOIN_OWED + sid, true).catch(() => undefined);
}

export function resetJoins() {
    joinsLocked.reset();
    awaited.clear();
}
