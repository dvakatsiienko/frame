// 🛼 glide's store (FRM-385): the fleet's lane file, `~/.claude/shelf/lanes.json`, under one lock; dima's steers on a
// card and the moves held for clio's next turn, beside it; the live lanes drawn into this session's state

import type { EngineInterface } from 'claude-code';

import type {
    LaneRole,
    PublishedAsk,
    StashEntry,
    StashLane,
} from '../types/stash.d.ts';
import { type LaneChange, laneRolesNow, lanesAged } from './lanes-rules.ts';
import { steered } from './orbit.ts';
import { PREFIX } from './orbit-store.ts';
import { laneMember, registry } from './roster.ts';
import {
    MAIN_OWNER,
    homeDir,
    identity,
    ownerOf,
    selfRecord,
    successorOf,
} from './session-identity.ts';
import { whileLocked } from './shelf-lock.ts';
import { errorText, serial, writeWhole } from './util.ts';

type Entry = StashEntry;

const LANES = { key: 'lanes', plugin: 'x-mod-stash' } as const;
const LANE_ASKS = { key: 'laneAsks', plugin: 'x-mod-stash' } as const;
// 🛼 a member's lane step from its plan op, one key per registry name, written only by that session (todo 6)
export const LANE_STEP = 'lane-step:';
// the moves a lane owner's stash made from codie's step, held for that thread's next tool call or prompt
const LANE_MOVES = 'lane-moves';
async function movesKey($: EngineInterface) {
    const label = ownerOf(await selfRecord($));
    return label === MAIN_OWNER ? LANE_MOVES : `${LANE_MOVES}:${label}`;
}
// dima's steer on a lane's current step and its 🛎️ tick, one store key per lane: any board writes it, so the shelf file
// keeps its one writer, clio's lane op
export const LANE_STEER = 'lane-steer:';

async function heldLaneMoves($: EngineInterface) {
    const held = await $.store.get(await movesKey($)).catch(() => undefined);
    return Array.isArray(held) ? (held as string[]) : [];
}

// moves a dropped prompt took go back ahead of any held since; a lock held past its wait never drops them
// the held moves, once: they leave the store as they join clio's turn
// clio's every step asks: none held costs no lock, and a held list is read again under it
export async function takeHeldLaneMoves($: EngineInterface) {
    if (!(await heldLaneMoves($)).length) return [];
    // a throw after the delete (the lock's rmdir) still hands back what it took; one before it leaves them held
    let taken: string[] = [];
    return lanesWrite($, async () => {
        const held = await heldLaneMoves($);
        if (held.length) await $.store.delete(await movesKey($));
        taken = held;
        return held;
    }).catch(() => taken);
}
export async function laneMovesGivenBack($: EngineInterface, moves: string[]) {
    if (!moves.length) return;
    const giveBack = async () =>
        $.store.set(await movesKey($), [...moves, ...(await heldLaneMoves($))]);
    await lanesWrite($, giveBack).catch(giveBack);
}

const lanesFile = (home: string | undefined) =>
    `${home}/.claude/shelf/lanes.json`;
const archiveFile = (home: string | undefined) =>
    `${home}/.claude/shelf/lanes-archive.json`;
export const LANES_UNREAD =
    'the lanes file is there but would not read, so nothing was written over it';

// the shelf file as it stands: every lane, ended ones kept as the record; only a file that is not there is no lanes, one
// that is there and would not read is `undefined`, never written over
export async function laneStore(
    $: EngineInterface,
): Promise<StashLane[] | undefined> {
    const file = lanesFile(await homeDir($).catch(() => undefined));
    const text = await $.fs.read(file).catch(() => undefined);
    if (text === undefined)
        return (await $.fs.exists(file).catch(() => true)) ? undefined : [];
    try {
        const body = JSON.parse(text);
        return Array.isArray(body?.lanes)
            ? (body.lanes as StashLane[]).map(laneRolesNow)
            : undefined;
    } catch {
        return undefined;
    }
}
// for a draw or a read that writes nothing back
export async function readLanes($: EngineInterface) {
    return (await laneStore($)) ?? [];
}

// every write of the lanes file, its steers and its held moves: one at a time in this session, since a poll, a prompt and
// a glide op share the temp file, and under the file's lock dir across sessions, since every clio thread writes it
const lanesLocked = serial();
export function lanesWrite<T>($: EngineInterface, job: () => Promise<T>) {
    return lanesLocked(async () =>
        whileLocked(
            $,
            `${lanesFile(await homeDir($).catch(() => undefined))}.lock`,
            job,
        ),
    );
}
// a change worked out from the file read under the lock, never from a read before it, so a peer's write between the two
// is never lost (FRM-703 H9: two creates once took one id); the board redraws once the lock is let go
export async function changeLanes<T = undefined>(
    $: EngineInterface,
    change: (
        fresh: StashLane[],
    ) => Promise<LaneChange<T> | undefined> | LaneChange<T> | undefined,
): Promise<{ why: string } | { out?: T }> {
    const done = await lanesWrite($, () => lanesChanged($, change)).catch(
        (err: unknown) => {
            const why = `the lanes file was not kept: ${errorText(err)}`;
            $.ui.log(`x-mod-stash: ${why}`);
            return { why };
        },
    );
    if ('why' in done) return done;
    if (done.lanes)
        await showLanes($, done.lanes).catch((err: unknown) =>
            $.ui.log(
                `x-mod-stash: the lanes file was kept, its board redraw broke: ${errorText(err)}`,
            ),
        );
    return { out: done.out };
}
// each card carries its ticked steps: the deck's count is done of all, never the pointer (FRM-656: l96 read 49/116)
async function lanesChanged<T>(
    $: EngineInterface,
    change: (
        fresh: StashLane[],
    ) => Promise<LaneChange<T> | undefined> | LaneChange<T> | undefined,
): Promise<{ why: string } | { lanes?: StashLane[]; out?: T }> {
    const fresh = await laneStore($);
    if (!fresh) return { why: LANES_UNREAD };
    const made = await change(fresh);
    if (!made) return {};
    const home = await homeDir($).catch(() => undefined);
    const counted = made.lanes.map((l) => ({
        ...l,
        done: l.items.filter((x) => x.isDone).length,
    }));
    // old ended cards move out first, so a lanes file that lost them always has them in the archive
    const aged = lanesAged(counted, await $.clock.now());
    const isArchived =
        aged.length > 0 && (await archived($, home, aged).catch(() => false));
    const movedOut = new Set(isArchived ? aged.map((l) => l.id) : []);
    const keptCards = counted.filter((l) => !movedOut.has(l.id));
    try {
        await writeWhole(
            $,
            identity.proc?.pid ?? 0,
            lanesFile(home),
            `${JSON.stringify({ lanes: keptCards }, null, 2)}\n`,
        );
    } catch (err) {
        const why = `the lanes file was not kept: ${errorText(err)}`;
        $.ui.log(`x-mod-stash: ${why}`);
        return { why };
    }
    // past the write the change is kept: a throw from here on logs, never answers «not kept»
    await laneWriteAfter($, fresh, made).catch((err: unknown) =>
        $.ui.log(
            `x-mod-stash: the lanes file was kept, its after-steps broke: ${errorText(err)}`,
        ),
    );
    return {
        lanes: made.lanes.filter((l) => !movedOut.has(l.id)),
        out: made.out,
    };
}
// the aged cards join the archive file, whole; an archive that is there but would not read moves nothing
async function archived(
    $: EngineInterface,
    home: string | undefined,
    aged: StashLane[],
) {
    const file = archiveFile(home);
    const text = await $.fs.read(file).catch(() => undefined);
    if (text === undefined && (await $.fs.exists(file).catch(() => true)))
        return false;
    const before: unknown = text === undefined ? [] : JSON.parse(text)?.lanes;
    if (!Array.isArray(before)) return false;
    const moved = new Set(aged.map((l) => l.id));
    const lanes = [
        ...(before as StashLane[]).filter((l) => !moved.has(l.id)),
        ...aged,
    ];
    await writeWhole(
        $,
        identity.proc?.pid ?? 0,
        file,
        `${JSON.stringify({ lanes }, null, 2)}\n`,
    );
    return true;
}
async function laneWriteAfter<T>(
    $: EngineInterface,
    before: StashLane[],
    made: LaneChange<T>,
) {
    // a steer was about the step it sat on: it leaves when the lane's current step is another one, by its text, so an
    // edit that only moves the step keeps dima's steer
    const was = new Map(before.map((l) => [l.id, l.items[l.current]?.text]));
    for (const l of made.lanes)
        if (was.has(l.id) && was.get(l.id) !== l.items[l.current]?.text)
            await $.store.delete(LANE_STEER + l.id).catch(() => undefined);
    if (made.moves?.length)
        await $.store.set(await movesKey($), [
            ...(await heldLaneMoves($)),
            ...made.moves,
        ]);
}

export type LaneSteer = { steer?: string; isTaken?: boolean };
export type TakenSteer = { id: string; steer: LaneSteer; step?: string };

// a dropped prompt's taken steers go back: a steer pressed again since stands, and one whose lane moved to another step
// meanwhile stays gone, as a move drops it; a lock held past its wait, or a file that will not read, gives them back
// anyway: his words are never dropped on a read that failed
export async function laneSteersGivenBack(
    $: EngineInterface,
    taken: TakenSteer[],
) {
    if (!taken.length) return;
    const giveBack = async () => {
        const lanes = await laneStore($);
        const now = await laneSteers($);
        for (const t of taken) {
            const lane = lanes?.find((l) => l.id === t.id);
            const isOnStep =
                !lanes || lane?.items[lane.current]?.text === t.step;
            if (!now[t.id] && isOnStep)
                await $.store.set(LANE_STEER + t.id, t.steer);
        }
        return lanes;
    };
    const lanes = await lanesWrite($, giveBack).catch(giveBack);
    if (lanes) await showLanes($, lanes);
}

export async function laneSteers($: EngineInterface) {
    const steers: Record<string, LaneSteer> = {};
    for (const key of await $.store.keys().catch(() => [] as string[])) {
        if (!key.startsWith(LANE_STEER)) continue;
        const n = (await $.store.get(key).catch(() => undefined)) as
            | LaneSteer
            | undefined;
        if (n) steers[key.slice(LANE_STEER.length)] = steered(n);
    }
    return steers;
}

export async function changeLaneSteer(
    $: EngineInterface,
    id: string,
    change: (n: LaneSteer) => LaneSteer,
) {
    const was = (await laneSteers($))[id] ?? {};
    const n = change(was);
    // a bare tick counts too: «good to go on this step», no steer needed (dima's shot, 10-13 18:01: the tick did nothing)
    if (n.steer || n.isTaken) await $.store.set(LANE_STEER + id, n);
    else await $.store.delete(LANE_STEER + id);
    await showLanes($, await readLanes($));
}

// the live lanes into this session's state, only when they changed: a write redraws the board; each carries its steer
let lanesShown = '';
export async function showLanes($: EngineInterface, lanes: StashLane[]) {
    const steers = await laneSteers($);
    const live = lanes
        .filter((l) => !l.endedAt)
        .map((l) => ({
            ...l,
            isSteerTaken: steers[l.id]?.isTaken,
            steer: steers[l.id]?.steer,
        }));
    const asks: Record<string, PublishedAsk[]> = {};
    const rows = live.some((l) => Object.keys(l.members).length)
        ? await registry($).catch(() => [])
        : [];
    // each lane's member to the session id it runs under now, its linked id first, so a retitle after the link keeps it;
    // the card's asks are keyed by that id, so two lanes whose members share a name never swap asks
    for (const lane of live) {
        const memberSids: Partial<Record<LaneRole, string>> = {};
        for (const [role, member] of Object.entries(lane.members)) {
            if (!member) continue;
            // no live row: the name, as the card's asks were keyed before any link
            const sid =
                (await laneMember($, rows, lane, role as LaneRole)).row?.base
                    .sid ?? (await successorOf($, member));
            memberSids[role as LaneRole] = sid;
            if (asks[sid]) continue;
            const entry = (await $.store
                .get(PREFIX + sid)
                .catch(() => undefined)) as Entry | undefined;
            asks[sid] = (entry?.items ?? []).map(steered);
        }
        lane.memberSids = memberSids;
    }
    const text = JSON.stringify({ asks, live });
    if (text === lanesShown) return;
    lanesShown = text;
    await $.state.set(LANES, live).catch(() => undefined);
    await $.state.set(LANE_ASKS, asks).catch(() => undefined);
}

// a start or a reload draws the lanes again, whatever this module drew before it
export async function reshowLanes($: EngineInterface) {
    lanesShown = '';
    await showLanes($, await readLanes($));
}

export function resetLanesStore() {
    lanesLocked.reset();
    lanesShown = '';
}
