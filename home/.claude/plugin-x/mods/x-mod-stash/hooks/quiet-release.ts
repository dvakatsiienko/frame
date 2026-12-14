// 🤫 quiet comms' held pings (FRM-662): their share of the one held store, read and written whole, and their release —
// one hidden row past the quiet wait while clio is idle, or a riding line's push

import type { EngineInterface } from 'claude-code';

import type { QuietPing, StashQuiet } from '../types/stash.d.ts';
import {
    HELD,
    type HeldStore,
    QUIET_HELD,
    heldKeys,
    heldStore,
    isCompactingNow,
    quietHeldOf,
    quietLocked,
    quietPingOf,
    saveHeld,
} from './held.ts';
import { type ViewDoors, armHot, prepareTurn } from './keep-warm.ts';
import { PREFIX } from './orbit-store.ts';
import { ticketOf } from './parse.ts';
import { isNeedingClio, messageKind, rideWaitMs } from './quiet.ts';
import { quietFlushed } from './quiet-books.ts';
import { memberOf, registry } from './roster.ts';
import { currentId } from './session-identity.ts';
import { partsShown, quietKindsOff, readNumber } from './settings-store.ts';
import { selfSubmit } from './turn.ts';
import { bare } from './util.ts';

// the running turn, so a mid-turn reload still knows it is busy
const TURN = { key: 'turn', plugin: 'x-mod-stash' } as const;
// what the next prompt carries, the list emptied; a list that would not empty waits, or it rides every prompt. the caller
// logs it flushed once the prompt went on, or puts it back (`quietPutBack`)
export async function quietTake($: EngineInterface): Promise<StashQuiet> {
    const quiet = await quietOf($);
    if (!quiet.held.length) return quiet;
    if (!(await saveQuiet($, { ...quiet, held: [] }))) return { held: [] };
    return quiet;
}
// quiet comms' share of the one held store (FRM-583); the store is the list's truth, never a `$.state` read, since every
// read of one dispatch sees one moment
export async function quietOf($: EngineInterface): Promise<StashQuiet> {
    const keys = await heldKeys($);
    if (!keys) return { held: [] };
    const { messages } = await heldStore($, keys);
    return { held: messages.filter((m) => m.isQuiet).map(quietPingOf) };
}
// true once the held list is in the store; the store's other messages stay as they are
export async function saveQuiet($: EngineInterface, q: StashQuiet) {
    const keys = await heldKeys($);
    if (!keys) return false;
    const kept = await heldStore($, keys);
    return saveHeld($, keys, {
        ...kept,
        messages: [
            ...kept.messages.filter((m) => !m.isQuiet),
            ...q.held.map(quietHeldOf),
        ].sort((a, b) => a.at - b.at),
    });
}
export const quietNote = (held: QuietPing[]) =>
    [
        `🤫 quiet comms: ${held.length} held member ping${held.length === 1 ? '' : 's'}; read them, act only if one changes the plan, never relay them to dima.`,
        ...held.map(
            (p) =>
                `- ${new Date(p.at).toTimeString().slice(0, 5)} ${p.from} (${messageKind(p.text, p.tag)}): ${p.text}`,
        ),
    ].join('\n');
// another session's quiet comms pings, for its row: the one store under its id, the name's and the older one's before it
export async function quietPingsOf(
    $: EngineInterface,
    name: string,
    sid: string,
) {
    const stores = (await Promise.all(
        [HELD + sid, ...(name ? [HELD + bare(name)] : [])].map((key) =>
            $.store.get(key).catch(() => undefined),
        ),
    )) as (Partial<HeldStore> | undefined)[];
    const held = stores
        .flatMap((s) => s?.messages ?? [])
        .filter((m) => m.isQuiet);
    return held.length
        ? held.map(quietPingOf)
        : await $.store.get(QUIET_HELD + sid).catch(() => undefined);
}
// nothing goes in while a turn runs, nor while the engine compacts: a row appended then lands in the messages it is replacing
async function isIdleNow($: EngineInterface) {
    if ((await $.state.get(TURN).catch(() => undefined))?.value?.isBusy)
        return false;
    const sid = await currentId($);
    const isWindOn = (await partsShown($))('stash.second-wind');
    return !sid || !(await isCompactingNow($, sid, isWindOn));
}
// past the wait, the list is taken under the lock and written outside it: an append never holds up a message, and a
// refused one puts its lines back
async function quietDue($: EngineInterface) {
    const q = await quietOf($);
    if (!q.held.length || !(await isIdleNow($))) return [];
    const now = await $.clock.now();
    const waitMs = (await readNumber($, 'quietWait')) * 60_000;
    const rideMs = await rideMsOf($, waitMs, q.held);
    // a riding line short of its own wait stays for its push: the hidden row never takes it early
    const isWaiting = (p: QuietPing) => {
        const ms = rideMs(p);
        return ms !== undefined && now - p.at < ms;
    };
    const due = q.held.filter((p) => !isWaiting(p));
    if (!due.length || now - Math.min(...due.map((p) => p.at)) < waitMs)
        return [];
    const kept = q.held.filter(isWaiting);
    return (await saveQuiet($, { ...q, held: kept })) ? due : [];
}
// how long a held line rides before its push; a line pushed once never again, a [done] whose sender's next step waits on
// dima's board never
async function rideMsOf($: EngineInterface, waitMs: number, held: QuietPing[]) {
    const kindsOff = await quietKindsOff($);
    const onBoard = new Set<QuietPing>();
    for (const p of held)
        if (p.tag === 'done' && (await isOnHisBoard($, p.from, p.at, p.text)))
            onBoard.add(p);
    return (p: QuietPing) =>
        p.isPushed || onBoard.has(p)
            ? undefined
            : rideWaitMs(p, waitMs, kindsOff);
}
// how close before a [done] its sender's orbit must have changed for the ask to be the [done]'s next step
const BOARD_FRESH_MS = 30 * 60_000;
// the [done]'s next step already sits on dima's board (FRM-748, the comms run's #73, #76, #86, #137, #139): its sender
// published an ask he has not ticked in the half hour before it, naming the ticket the [done] names, and the [done] itself
// asks clio nothing (clio's call on sixth sense round 1: an unrelated ask in the window does not count)
export async function isOnHisBoard(
    $: EngineInterface,
    from: string,
    at: number,
    text: string,
) {
    const ticket = ticketOf(text);
    if (!ticket || isNeedingClio(text, from)) return false;
    const sid = memberOf(await registry($).catch(() => []), from)?.base.sid;
    if (!sid) return false;
    const entry = (await $.store.get(PREFIX + sid).catch(() => undefined)) as
        | { at?: unknown; items?: unknown }
        | undefined;
    if (typeof entry?.at !== 'number' || at - entry.at > BOARD_FRESH_MS)
        return false;
    const items: unknown[] = Array.isArray(entry.items) ? entry.items : [];
    const names = new RegExp(String.raw`\b${ticket}\b`);
    return items.some(
        (a) =>
            !!a &&
            typeof a === 'object' &&
            !('mark' in a && a.mark) &&
            names.test(JSON.stringify(a)),
    );
}
// a riding line past its own wait takes the whole list with it, once; the lines due are the late ones
async function quietLate($: EngineInterface) {
    const q = await quietOf($);
    if (!q.held.some((p) => !p.isPushed) || !(await isIdleNow($)))
        return { held: [], late: [] };
    const now = await $.clock.now();
    const rideMs = await rideMsOf(
        $,
        (await readNumber($, 'quietWait')) * 60_000,
        q.held,
    );
    const late = q.held.filter((p) => {
        const ms = rideMs(p);
        return ms !== undefined && now - p.at >= ms;
    });
    if (!late.length || !(await saveQuiet($, { ...q, held: [] })))
        return { held: [], late: [] };
    return { held: q.held, late };
}
export async function quietPutBack($: EngineInterface, held: QuietPing[]) {
    const q = await quietOf($);
    await saveQuiet($, { ...q, held: [...held, ...q.held] });
}
// a riding line due while clio is idle starts her turn through the mod's one push door (FRM-727); a refused or dropped
// push hands the list back marked, so the hidden append takes it after the quiet wait and nothing pushes twice
async function quietPushLate(
    $: EngineInterface,
    { held, late }: { held: QuietPing[]; late: QuietPing[] },
    view: ViewDoors,
) {
    const outcome = await selfSubmit($, 'quiet', quietNote(held), false, () =>
        prepareTurn($, view),
    );
    if (outcome !== 'landed') {
        await armHot($, view);
        // only the lines whose wait passed used their push; a riding line not due yet keeps its own
        await quietLocked(() =>
            quietPutBack(
                $,
                held.map((p) =>
                    late.includes(p) ? { ...p, isPushed: true as const } : p,
                ),
            ),
        );
        return;
    }
    // only the riding lines due started her turn; the rest rode it
    await quietLocked(async () => {
        await quietFlushed($, late, 'late');
        await quietFlushed(
            $,
            held.filter((p) => !late.includes(p)),
        );
    });
}
// held pings past the wait while clio is idle: one hidden row, no turn (probe Q2, 11:46:50); a riding line due first
// pushes them all instead
export async function quietIdle($: EngineInterface, view: ViewDoors) {
    const taken = await quietLocked(() => quietLate($));
    if (taken.held.length) return quietPushLate($, taken, view);
    const due = await quietLocked(() => quietDue($));
    if (!due.length) return;
    const appended = await $.session
        .append({
            message: {
                content: [{ text: quietNote(due), type: 'text' }],
                type: 'user',
            },
        })
        .catch(() => undefined);
    if (!appended || 'deny' in appended) {
        await quietLocked(() => quietPutBack($, due));
        return;
    }
    await quietLocked(() => quietFlushed($, due));
}
