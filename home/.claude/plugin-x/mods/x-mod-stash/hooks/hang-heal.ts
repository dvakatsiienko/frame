// 🩺 hang-heal's events delivered (FRM-696 slice A): x's watcher writes them to the shelf, each clio reads the ones it
// hears from its own cursor, and dima's become orbit alarms on the main clio's board. behind the watcher's `deliver`
// switch, so nothing reaches a session before the cutover

import type { EngineInterface } from 'claude-code';

import { type ViewDoors, prepareTurn } from './keep-warm.ts';
import { raiseAlarm } from './orbit-tool.ts';
import {
    MAIN_OWNER,
    homeDir,
    ownerOf,
    selfRecord,
} from './session-identity.ts';
import { isTurnBusy, selfSubmit } from './turn.ts';

// `hang-read:<owner>`: the last event id this clio took; `hang-notes:<owner>`: the lines its next prompt carries;
// `hang-wake:<owner>`: set while a note waiting there needs her act, so an idle clio is woken for it
const HANG_READ = 'hang-read:';
const HANG_NOTES = 'hang-notes:';
const HANG_WAKE = 'hang-wake:';
// the kinds a clio acts on; any other rides her next prompt (FRM-748)
const WAKING_KINDS = ['parked', 'resume-due'] as const;
// the watcher ticks each minute: three missed is a stopped job
const STALE_MS = 3 * 60_000;
type HangEvent = {
    hint?: boolean;
    id: number;
    kind: string;
    name?: string;
    text: string;
    to: string;
};

// the stamp whose events this process last read, and whether it told a stale watcher in this stretch
let seenStamp: number | undefined;
let isStaleTold = false;

function parsed(text: string | undefined): unknown {
    try {
        return JSON.parse(text ?? '');
    } catch {
        return undefined;
    }
}

async function addNotes($: EngineInterface, owner: string, lines: string[]) {
    if (!lines.length) return;
    const was = (await $.store.get(HANG_NOTES + owner)) as string[] | undefined;
    await $.store.set(HANG_NOTES + owner, [...(was ?? []), ...lines]);
}

async function watcherStatus($: EngineInterface, dir: string) {
    return parsed(
        await $.fs.read(`${dir}/status.json`).catch(() => undefined),
    ) as { deliver?: unknown; stamp?: unknown } | undefined;
}

// the cutover's one switch: while it is on and the watcher ticks, it tells a parked lane and the parked wake's own turn
// steps aside; a stopped watcher hands the parked lanes back to it
export async function isHangDelivering($: EngineInterface) {
    const home = await homeDir($).catch(() => undefined);
    if (!home) return false;
    const status = await watcherStatus($, `${home}/.claude/shelf/hang-heal`);
    return (
        status?.deliver === true &&
        typeof status.stamp === 'number' &&
        (await $.clock.now()) - status.stamp < STALE_MS
    );
}

// the minutes since the watcher last ticked, while it delivers and has stopped 3 min or more; else undefined
export async function watcherDownMin($: EngineInterface) {
    const home = await homeDir($).catch(() => undefined);
    if (!home) return undefined;
    const status = await watcherStatus($, `${home}/.claude/shelf/hang-heal`);
    if (status?.deliver !== true || typeof status.stamp !== 'number')
        return undefined;
    const age = (await $.clock.now()) - status.stamp;
    return age >= STALE_MS ? Math.floor(age / 60_000) : undefined;
}

export async function takeHangEvents($: EngineInterface, view: ViewDoors) {
    const owner = ownerOf(await selfRecord($).catch(() => undefined));
    const home = await homeDir($).catch(() => undefined);
    if (!owner || !home) return;
    const dir = `${home}/.claude/shelf/hang-heal`;
    const status = await watcherStatus($, dir);
    // delivery off forgets the cursor, so turning it on again starts at the log's end and never floods what it held back
    if (status?.deliver !== true) {
        if ((await $.store.get(HANG_READ + owner)) !== undefined)
            await $.store.delete(HANG_READ + owner);
        return;
    }
    const stamp = typeof status.stamp === 'number' ? status.stamp : 0;
    if (owner === MAIN_OWNER) {
        const age = (await $.clock.now()) - stamp;
        const isStale = age >= STALE_MS;
        if (isStale && !isStaleTold) {
            await addNotes($, owner, [
                `🩺 hang-heal's watcher is down: its last tick was ${Math.round(age / 60_000)} min ago, so nothing stuck is seen; restart it, loaded or not: launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.dima.x-hang-heal.plist; launchctl kickstart -k gui/$(id -u)/com.dima.x-hang-heal`,
            ]);
            await $.store.set(HANG_WAKE + owner, true);
        }
        isStaleTold = isStale;
    }
    if (stamp !== seenStamp) {
        seenStamp = stamp;
        await readEvents($, owner, dir);
    }
    await wakeFor($, owner, view);
}

// one turn of an idle clio carrying every waiting note, once one needs her; a busy one carries them at her next prompt,
// and a refused turn leaves them for the next poll
async function wakeFor($: EngineInterface, owner: string, view: ViewDoors) {
    if (!(await $.store.get(HANG_WAKE + owner)) || (await isTurnBusy($)))
        return;
    const taken = await takeHangNotes($);
    if (!taken) return;
    const { lines } = taken;
    const outcome = await selfSubmit(
        $,
        'hang-heal',
        lines.join('\n'),
        false,
        () => prepareTurn($, view),
    );
    if (outcome === 'landed') return;
    await addNotes($, owner, lines);
    await $.store.set(HANG_WAKE + owner, true);
}

async function readEvents($: EngineInterface, owner: string, dir: string) {
    const events = (
        (await $.fs.read(`${dir}/events.jsonl`).catch(() => undefined)) ?? ''
    )
        .split('\n')
        .map((l) => parsed(l) as HangEvent | undefined)
        .filter((e): e is HangEvent => typeof e?.id === 'number');
    const last = Math.max(0, ...events.map((e) => e.id));
    const cursor = await $.store.get(HANG_READ + owner);
    // a first read starts at the log's end: what the watcher said before delivery was on is history
    if (typeof cursor !== 'number') {
        await $.store.set(HANG_READ + owner, last);
        return;
    }
    const notes: string[] = [];
    let isWaking = false;
    for (const e of events.filter((e) => e.id > cursor)) {
        const isMine =
            e.to === owner ||
            (owner === MAIN_OWNER && e.to === 'dima' && e.hint === true);
        if (isMine) {
            notes.push(`🩺 hang-heal${e.hint ? ' hint' : ''}: ${e.text}`);
            isWaking ||= !e.hint && WAKING_KINDS.some((k) => k === e.kind);
        } else if (owner === MAIN_OWNER && e.to === 'dima') {
            const raised = await raiseAlarm($, {
                body: e.text.slice(0, 200),
                pick: 'look, then tick once it is handled',
                title: `🩺 ${e.name ?? 'a thread'}: ${e.kind}`.slice(0, 45),
            });
            // a refused alarm (orbit switched off) still reaches dima, through main's reply
            if ('deny' in raised) {
                notes.push(
                    `🩺 hang-heal for dima, orbit refused it: ${e.text}`,
                );
                isWaking = true;
            }
        }
    }
    await addNotes($, owner, notes);
    if (isWaking) await $.store.set(HANG_WAKE + owner, true);
    if (last > cursor) await $.store.set(HANG_READ + owner, last);
}

// the lines this clio's next prompt carries, taken once, and whether they were due to wake her
export async function takeHangNotes($: EngineInterface) {
    const owner = ownerOf(await selfRecord($).catch(() => undefined));
    if (!owner) return undefined;
    const lines = (await $.store.get(HANG_NOTES + owner)) as
        | string[]
        | undefined;
    if (!lines?.length) return undefined;
    const isWaking = (await $.store.get(HANG_WAKE + owner)) === true;
    await $.store.delete(HANG_NOTES + owner);
    await $.store.delete(HANG_WAKE + owner);
    return { isWaking, lines, owner };
}
// a prompt that never went in: its lines go back ahead of what came since, the wake with them
export async function hangNotesGivenBack(
    $: EngineInterface,
    { isWaking, lines, owner }: HangTaken,
) {
    const since = (await $.store.get(HANG_NOTES + owner)) as
        | string[]
        | undefined;
    await $.store.set(HANG_NOTES + owner, [...lines, ...(since ?? [])]);
    if (isWaking) await $.store.set(HANG_WAKE + owner, true);
}
type HangTaken = { isWaking: boolean; lines: string[]; owner: string };

export function resetHangHeal() {
    seenStamp = undefined;
    isStaleTold = false;
}
