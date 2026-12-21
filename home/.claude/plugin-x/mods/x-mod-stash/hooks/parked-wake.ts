// 🅿️ the parked-lane wake (PK-351, FRM-692): a lane's members read one by one, each with nothing to do wakes the clio
// running the lane, each reason once per silence; a member on a dialog or on no card wakes her the same way

import type { EngineInterface } from 'claude-code';

import type { LaneRole, StashLane } from '../types/stash.d.ts';
import { dialogsSaid, dueDialogs } from './dialog-wake.ts';
import { isHangDelivering } from './hang-heal.ts';
import {
    type ViewDoors,
    WAKER_RUNG,
    armHot,
    isWindowSpent,
    prepareTurn,
} from './keep-warm.ts';
import { readLanes } from './lanes-store.ts';
import { logAlarmShadow, writeParkedHolds } from './parked-shelf.ts';
import { unbold } from './parse.ts';
import {
    LEDGER_EVERY_MS,
    lastTurnAt,
    openSteps,
    quietBooksOf,
} from './quiet-books.ts';
import { type Registered, laneMember, registry } from './roster.ts';
import {
    MAIN_OWNER,
    MAIN_ROLE,
    type MemberRole,
    TILDE_ROLE,
    type ThreadRecord,
    WING_ROLE,
    currentId,
    homeDir,
    isMember,
    ownerOf,
    runnerOf,
    threadRecords,
} from './session-identity.ts';
import { herdrRow, partsShown, readSwitch } from './settings-store.ts';
import { REPLY, type Reply } from './store-keys.ts';
import { CHUNK_SAYS, nextChunk } from './ticket-chunk.ts';
import { isTurnBusy, selfSubmit } from './turn.ts';
import { bare, minutesOf } from './util.ts';
import { isRungHeld } from './waker.ts';
import { windOf } from './wind.ts';
import { peekHandoff } from './wind-run.ts';

const PARKED_WAKE_MS = 10 * 60_000;
export const PARKED_WOKE = 'parked-woke:';
export const PARKED_PING = 'parked-ping:';
const FINISHED = 'finished';
// herdr's «lane idle alarm after» row, in minutes; empty or unreadable is the 10 min line (FRM-605 exit 4, dima's o125)
export function parkedWakeMs(row: unknown) {
    const minutes =
        typeof row === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(row)
            ? Number(row)
            : row;
    return typeof minutes === 'number' &&
        Number.isFinite(minutes) &&
        minutes > 0
        ? minutes * 60_000
        : PARKED_WAKE_MS;
}
let parkedReadAt = 0;
let isRegistryDown = false;
const parkedUnreadLogged = new Map<string, string>();
// a chunk this close to its end with nothing dispatched after it is a parked lane's question (FRM-602, FRM-692)
const PARKED_STEPS_LEFT = 2;
// a reviewer's wait, and how long a 🔭 wait on anyone but the runner is taken as one
const REVIEWER_WAKE_MS = 30 * 60_000;
// a builder whose last reply named no wait and ran no task has nothing it could be waiting on (the «slice D next» stall)
const QUIET_STALL_MS = 3 * 60_000;
const WIND_STUCK_MS = 3 * 60_000;
const PEEK_MS = 8000;

type Parked = {
    at: number;
    isIdle: boolean;
    name: string;
    role: MemberRole;
    sid: string;
};
// what a rule says of one member or of the lane: `reason` keys «said already», `about` the members whose word re-arms it,
// `also` the ones it is counted as said of too, a member still at work on a finished card
type Hold = {
    about: Parked[];
    also?: Parked[];
    // when the open [done] or [ask] it names was sent
    ping?: number;
    reason: string;
    text: string;
};
// what the runner was told of a member's silence: every reason, until a word of its own
type Woke = { at: number; reasons: string[] };
// one key a member: a ping said on its card is not said again when the card ends; a card's own reasons carry its id
const wokeKey = (sid: string) => `${PARKED_WOKE}${sid}`;
// the open ping a runner was told of, and which runner: once each, whatever the member says after it
type Told = { at: number; to: string };
const pingKey = (sid: string) => `${PARKED_PING}${sid}`;
// a settled codie's finished card was said: no word of its own says it again, until its silence ends
const overKey = (sid: string, lane: StashLane) =>
    `parked-over:${lane.id}:${sid}`;
const wingsIn = (text: string) =>
    [...text.matchAll(/wing (\d+)/giu)].map((m) => m[1]);
// a 🔭 wait on the clio running the lane: «clio» or «coordinator» with no wing named is any runner, a wing its number; `runners` are her own
// display and the card's, a dead wing's whose lane fell to her
function namesRunner(wait: string, runners: string[]) {
    const said = unbold(wait);
    const wings = runners.flatMap(wingsIn);
    return (
        wingsIn(said).some((n) => wings.includes(n)) ||
        /(?<![\w-])(?:clio|coordinator)(?![\w-])/iu.test(
            said.replace(/clio: wing \d+/giu, ''),
        )
    );
}

const goneWinds = new Set<string>();
// (3) a second wind that never fired, its handoff still in the store (23 Nov, case 4)
async function stuckWind(
    $: EngineInterface,
    m: Parked,
    now: number,
): Promise<Hold | undefined> {
    const wind = await windOf($, m.sid);
    if (!wind?.slug) return undefined;
    if (wind.state !== 'refreshing' && wind.state !== 'refused')
        return undefined;
    // a refused wind is stamped at its turn's end, so a word this far past it is a turn since; a refreshing one, at the call
    if (wind.state === 'refused' && m.at - wind.at > WIND_STUCK_MS)
        return undefined;
    if (now - Math.max(wind.at, m.at) < WIND_STUCK_MS) return undefined;
    // a handoff taken never comes back under the same wind, so it is looked for no more
    const key = `${m.sid}|${wind.slug}|${wind.at}`;
    if (goneWinds.has(key)) return undefined;
    const handoff = await peekHandoff($, wind.slug, PEEK_MS);
    if (handoff === 'gone') goneWinds.add(key);
    if (handoff !== 'here') return undefined;
    const by = wind.blocked ?? 'nothing it named';
    return {
        about: [m],
        reason: `wind:${wind.slug}`,
        text: `${m.name} said second wind «${wind.slug}» ${minutesOf(now - wind.at)} min ago, it never fired: held by ${by}; its handoff is still in the store`,
    };
}

type Ping = { at: number; handedOver?: true; tag: string };
// a [done] that handed its chunk to a review or a merge waits on someone else: no wake (dima's o2, 3 of 26 empty on 2 Dec)
const isHandedOver = (ping: Ping | undefined) =>
    ping?.tag === 'done' && ping.handedOver === true;
const openPing = (m: Parked, ping: Ping, now: number) =>
    `${m.name} sent its [${ping.tag}] ${minutesOf(now - ping.at)} min ago, unanswered`;

// the member's 🔭 wait on anyone but the runner, which an open [ask] to the runner outranks; a wait drawn from a live task
// is none
async function waitOf(
    $: EngineInterface,
    m: Parked,
    runners: string[],
    isAsking: boolean,
) {
    const reply = (await $.store.get(REPLY + m.sid)) as Reply | undefined;
    const said = reply?.tasks ? undefined : reply?.wait;
    const isOnOther = said && !isAsking && !namesRunner(said, runners);
    const isQuiet = !reply?.wait && !reply?.tasks?.length;
    return { isQuiet, onOther: isOnOther ? said : undefined, said };
}

// a background run still up; one that ended stays listed with its state, and holds nothing
const hasLiveTask = (reply: Reply | undefined) =>
    Boolean(reply?.tasks?.some((t) => !t.state));

// how long a member with steps left may sit idle before it wakes the runner: a builder that named no wait, ran no task and
// has no [ask] open is quiet, and sooner; the rest stand at the row
const stallAfter = (
    m: Parked,
    wait: Awaited<ReturnType<typeof waitOf>>,
    tag: Ping | undefined,
    wakeAfter: number,
) =>
    m.role === 'codie' && wait.isQuiet && tag?.tag !== 'ask'
        ? Math.min(QUIET_STALL_MS, wakeAfter)
        : wakeAfter;

// the member's own rules, the first that holds (FRM-692's order); `left` is the card's open steps; herdr's row is a builder's
// alone, a reviewer's 30 min and a wait's stand whatever it says
function memberHold(
    m: Parked,
    now: number,
    wakeAfter: number,
    left: number,
    tag: Ping | undefined,
    wait: Awaited<ReturnType<typeof waitOf>>,
    isAsking: boolean,
    isSettled: boolean,
    laneId: string,
    isBuilderIdle: boolean,
): Hold | undefined {
    if (isHandedOver(tag)) return undefined;
    const idle = now - m.at;
    // a reviewer's [done] is its clean, acted on and never answered; a turn of its own past the row after it: the member went on,
    // its [done] was no parking
    if (
        tag?.tag === 'done' &&
        m.role !== 'sixth-sense' &&
        m.at - tag.at < wakeAfter &&
        now - Math.max(tag.at, m.at) >= wakeAfter
    )
        return {
            about: [m],
            ping: tag.at,
            reason: 'done',
            text: openPing(m, tag, now),
        };
    if (!left)
        return tag && isAsking && idle >= wakeAfter
            ? {
                  about: [m],
                  ping: tag.at,
                  reason: 'ask',
                  text: openPing(m, tag, now),
              }
            : undefined;
    if (isSettled && !isAsking) return undefined;
    const sat = `${m.name} idle ${minutesOf(idle)} min`;
    if (wait.onOther)
        return idle >= REVIEWER_WAKE_MS
            ? {
                  about: [m],
                  reason: `${laneId}:wait`,
                  text: `${sat}, ${wait.onOther}`,
              }
            : undefined;
    const ask = isAsking ? ', its [ask] unanswered' : '';
    const ping = isAsking ? tag?.at : undefined;
    const isQuiet = stallAfter(m, wait, tag, wakeAfter) < wakeAfter;
    const on =
        ask ||
        (wait.said ? `, ${wait.said}` : '') ||
        (isQuiet ? ', its last reply named no wait' : '');
    if (m.role === 'codie')
        return idle >= stallAfter(m, wait, tag, wakeAfter)
            ? {
                  about: [m],
                  ping,
                  reason: `${laneId}:builder`,
                  text: `${sat} with ${left} step${left === 1 ? '' : 's'} left${on}`,
              }
            : undefined;
    // FRM-729 B: a reviewer that named no wait, ran no task and asks nothing, beside an idle builder, holds the lane up:
    // the row, never 30 min (15 Dec 14:48, a 27-min stall); beside a working builder it waits on the next round
    const isQuietStall = wait.isQuiet && !isAsking && isBuilderIdle;
    return idle >= (isQuietStall ? wakeAfter : REVIEWER_WAKE_MS)
        ? {
              about: [m],
              ping,
              reason: `${laneId}:reviewer`,
              text: `${sat}${on}`,
          }
        : undefined;
}

// (2) and (6), the lane's own line: a finished card with a member still idle on it, or a chunk near its end with nothing
// dispatched after it and no member working or waiting
async function laneHold(
    $: EngineInterface,
    lane: StashLane,
    members: Parked[],
    now: number,
    wakeAfter: number,
    isParked: boolean,
    isSaid: (reason: string) => boolean,
    // a settled codie its finished card named already: a word of its own re-arms nothing
    isOver: (m: Parked) => boolean,
): Promise<Hold | undefined> {
    const open = openSteps(lane);
    if (!open.length) {
        if (!lane.items.length) return undefined;
        const idle = members.filter(
            (m) => m.isIdle && now - m.at >= wakeAfter && !isOver(m),
        );
        return idle.length
            ? {
                  about: idle,
                  also: members,
                  reason: `${lane.id}:${FINISHED}`,
                  text: `«${lane.title}» (${lane.id}) finished, nothing queued for ${idle.map((m) => m.name).join(', ')}, idle ${minutesOf(now - Math.max(...idle.map((m) => m.at)))} min`,
              }
            : undefined;
    }
    if (!isParked) return undefined;
    const chunk = open[0]?.ticket;
    // a hand-made card names no ticket: it has no chunk to end, so its idle time is the wake
    if (!chunk)
        return {
            about: members,
            reason: `${lane.id}:open`,
            text: `«${lane.title}» has open steps`,
        };
    // the chunk is the run of open steps from the pointer that share its ticket; the next ticket's steps end it
    const after = open.findIndex((x) => x.ticket !== chunk);
    const left = after < 0 ? open.length : after;
    if (left > PARKED_STEPS_LEFT) return undefined;
    const head = `«${lane.title}» (${lane.id}): ${left} step${left === 1 ? '' : 's'} left in ${chunk}`;
    const next = open.find((x) => x.ticket && x.ticket !== chunk)?.ticket;
    if (!next)
        return {
            about: members,
            reason: `${lane.id}:nothing`,
            text: `${head}, nothing queued, sign the next`,
        };
    const state = await nextChunk($, next, now, (c) =>
        isSaid(`${lane.id}:${next}:${c}`),
    );
    return state && state !== 'dispatched'
        ? {
              about: members,
              reason: `${lane.id}:${next}:${state}`,
              text: `${head}; next chunk ${next} ${CHUNK_SAYS[state]}`,
          }
        : undefined;
}

async function wokeOf($: EngineInterface, members: Parked[]) {
    const woke = new Map<string, Woke | undefined>();
    for (const m of members)
        woke.set(
            m.sid,
            (await $.store.get(wokeKey(m.sid))) as Woke | undefined,
        );
    return woke;
}
// a ping moves `at` back to the reply before it, so only a newer word re-arms
const isSaidOf = (was: Woke | undefined, m: Parked, reason: string) =>
    !!was && was.at >= m.at && was.reasons?.includes(reason) === true;
async function parkedOf(
    $: EngineInterface,
    row: Pick<Registered, 'base' | 'startedAt'>,
    role: MemberRole,
    home: string,
    now: number,
): Promise<Parked> {
    const { name, sid, status } = row.base;
    // a member whose transcript does not read is at work, as far as the wake knows
    const at = await lastTurnAt($, home, sid, row.startedAt);
    return {
        at: at ?? now,
        // cc reads «shell» for an idle session with a watch or a background command up, and a live task is no wait
        isIdle: (status === 'idle' || status === 'shell') && at !== undefined,
        name,
        role,
        sid,
    };
}
// one turn of the runner; false is a refused one, so nothing it named counts as said
async function sayLine(
    $: EngineInterface,
    said: Pick<Hold, 'text'>[],
    view: ViewDoors,
) {
    const line = `🅿️ parked lane: ${said.map((h) => h.text).join('; ')}.`;
    const outcome = await selfSubmit($, 'parked', line, false, () =>
        prepareTurn($, view),
    );
    if (outcome === 'landed') {
        await logAlarmShadow($, 'turn', line);
        return true;
    }
    await armHot($, view);
    return false;
}
// one turn of the runner naming every fresh hold, then what it named kept per member; a refused turn keeps nothing
async function sayParked(
    $: EngineInterface,
    fresh: Hold[],
    members: Parked[],
    woke: Map<string, Woke | undefined>,
    view: ViewDoors,
    owner: string,
) {
    // hang-heal tells the clio from its relay of the shelf's holds, so a parked line counts as said with no turn of its
    // own; a dialog's wake is not relayed and keeps its turn
    if (!(await isHangDelivering($)) && !(await sayLine($, fresh, view)))
        return false;
    for (const m of members) {
        const ping = fresh.find((h) => h.ping && h.about.includes(m))?.ping;
        if (ping)
            await $.store.set(pingKey(m.sid), {
                at: ping,
                to: owner,
            } satisfies Told);
        const said = fresh
            .filter((h) => (h.also ?? h.about).includes(m))
            .map((h) => h.reason);
        if (!said.length) continue;
        const was = woke.get(m.sid);
        const kept = was && was.at >= m.at ? was : undefined;
        await $.store.set(wokeKey(m.sid), {
            at: kept?.at ?? m.at,
            reasons: [...(kept?.reasons ?? []), ...said],
        } satisfies Woke);
    }
    return true;
}

// every live record of a summoned member or a wing, card or no card, and the clio a dialog of its wakes: a wing's is main, and
// a member's whose wing stands on one too
async function wakeForDialogs(
    $: EngineInterface,
    read: Pick<RecordRead, 'now' | 'rows' | 'self' | 'threads'>,
    view: ViewDoors,
) {
    const due = await dueDialogs($, read);
    if (!due || !(await sayLine($, due, view))) return;
    await dialogsSaid($, due, ownerOf(read.self));
}

type RecordRead = {
    now: number;
    onCard: Set<string>;
    rows: Registered[];
    self: ThreadRecord;
    tagOf: (sid: string) => Ping | undefined;
    threads: ThreadRecord[];
    wakeAfter: number;
};
// a member x summoned that no open card names (a starry, a lane between two cards): its record alone shows it, and only its
// open [done] or [ask] says anything, since idle between batches is its normal state (FRM-698, dima's o6)
async function wakeForUncarded(
    $: EngineInterface,
    { now, onCard, rows, self, tagOf, threads, wakeAfter }: RecordRead,
    view: ViewDoors,
    home: string,
) {
    const mine = ownerOf(self);
    const owners = new Set(
        threads
            .filter((t) => rows.some((r) => r.base.sid === t.sessionId))
            .map(ownerOf),
    );
    const members: Parked[] = [];
    const holds: Hold[] = [];
    const open: Hold[] = [];
    for (const t of threads) {
        if (!isMember(t.role)) continue;
        const row = rows.find((r) => r.isAlive && r.base.sid === t.sessionId);
        if (!row || onCard.has(t.sessionId)) continue;
        // a dead wing's member falls to main, as its card does
        const runner =
            t.coordinator && owners.has(t.coordinator)
                ? t.coordinator
                : MAIN_OWNER;
        const ping = tagOf(t.sessionId);
        if (runner !== mine || !ping) continue;
        if (ping.tag === 'done' && t.role === 'sixth-sense') continue;
        if (isHandedOver(ping)) continue;
        const m = await parkedOf($, row, t.role, home, now);
        // no other rule names a member on no card: a turn of its own or a resume after the ping answers nothing
        const isOpen = ping.tag === 'ask' || ping.tag === 'done';
        const quietFor = now - Math.max(ping.at, m.at);
        if (!m.isIdle || !isOpen || quietFor < wakeAfter) continue;
        const hold = {
            about: [m],
            ping: ping.at,
            reason: ping.tag,
            text: openPing(m, ping, now),
        };
        // the shelf lists every open hold, told or not, as the lanes' holds are
        open.push(hold);
        const told = (await $.store.get(pingKey(m.sid))) as Told | undefined;
        if (told?.at === ping.at && [mine, MAIN_OWNER].includes(told.to))
            continue;
        members.push(m);
        holds.push(hold);
    }
    if (holds.length && !(await isTurnBusy($)))
        await sayParked(
            $,
            holds,
            members,
            await wokeOf($, members),
            view,
            mine,
        );
    return open;
}

// a carded lane is tilde's when a member's record names it as coordinator
async function isTildeLane(
    $: EngineInterface,
    rows: Registered[],
    lane: StashLane,
    threads: ThreadRecord[],
) {
    for (const role of ['codie', 'sixth-sense'] as const) {
        const { sid } = await laneMember($, rows, lane, role);
        if (
            sid &&
            threads.some(
                (t) => t.sessionId === sid && t.coordinator === TILDE_ROLE,
            )
        )
            return true;
    }
    return false;
}

// the one idle alarm of a lane (PK-351:W44, FRM-692): its members are read one by one, and one turn of the clio running it
// names every rule that holds, each once per silence, shift or not; a busy turn or a refused wake asks again at the next read
// FRM-729:W26: a pace park or stop is a wait the fleet chose, so no idle line while it stands: a live clio seat's (main or a
// wing, whose waker it is) stored rung for a window not yet reset; the 5h window is the account's, so it quiets
// every lane. a dead seat's rung, or one from a past window, quiets nothing
async function isPaceParked(
    $: EngineInterface,
    rows: readonly Registered[],
    threads: readonly ThreadRecord[],
    now: number,
) {
    for (const t of threads) {
        if (t.role !== MAIN_ROLE && t.role !== WING_ROLE) continue;
        if (!rows.some((r) => r.base.sid === t.sessionId)) continue;
        const kept = (await $.store
            .get(WAKER_RUNG + t.sessionId)
            .catch(() => undefined)) as
            | { isMuted?: unknown; resetsAt?: unknown; rung?: unknown }
            | undefined;
        if (
            typeof kept?.resetsAt === 'number' &&
            now < kept.resetsAt &&
            typeof kept.rung === 'string' &&
            !kept.isMuted &&
            isRungHeld(kept.rung)
        )
            return true;
    }
    return false;
}
export async function wakeForParkedLanes($: EngineInterface, view: ViewDoors) {
    const now = await $.clock.now();
    if (now - parkedReadAt < LEDGER_EVERY_MS) return;
    parkedReadAt = now;
    const threads = await threadRecords($);
    const myId = await currentId($);
    const self = threads.find((t) => t.sessionId === myId);
    const isMain = self?.role === MAIN_ROLE;
    const isTilde = self?.role === TILDE_ROLE;
    if (!self || (!isMain && !isTilde && self.role !== WING_ROLE)) return;
    const shown = await partsShown($);
    if (!shown('stash.glide') || (await isWindowSpent($))) return;
    const home = (await homeDir($)) ?? '';
    const rows = (await registry($).catch(() => [])).filter((r) => r.isAlive);
    // this session is one of them, so a read that finds none failed
    if (!rows.length) {
        if (!isRegistryDown)
            await $.ui.log(
                'x-mod-stash: the session registry did not read; the idle alarm asks again at the next poll',
            );
        isRegistryDown = true;
        return;
    }
    isRegistryDown = false;
    const wakeAfter = parkedWakeMs(await herdrRow($, home, 'stash.park.after'));
    // with quiet comms off no send of a clio's is booked, so no ping reads as open
    const isBooked = await readSwitch($, 'quiet');
    const lanes = (await readLanes($)).filter((lane) => !lane.endedAt);
    const books = await quietBooksOf($, now, lanes);
    const tagOf = isBooked ? books.open : () => undefined;
    await wakeForDialogs($, { now, rows, self, threads }, view);
    if (await isPaceParked($, rows, threads, now)) {
        await writeParkedHolds($, ownerOf(self), now, []);
        return;
    }
    const onCard = new Set<string>();
    // a member reused before its old card is ended is idle on the card with steps left, never on the finished one
    const onOpenCard = new Set(
        lanes
            .filter((lane) => openSteps(lane).length)
            .flatMap((lane) => [
                ...Object.values(lane.members),
                ...Object.values(lane.linkedIds ?? {}),
            ]),
    );
    for (const lane of lanes)
        for (const role of ['codie', 'sixth-sense'] as const) {
            const { sid } = await laneMember($, rows, lane, role);
            if (sid) onCard.add(sid);
        }
    const found = await wakeForUncarded(
        $,
        { now, onCard, rows, self, tagOf, threads, wakeAfter },
        view,
        home,
    );
    // a lane skipped for a busy turn leaves its holds unread, so the shelf keeps the last whole read
    let isWhole = true;
    for (const lane of lanes) {
        // a dead wing's lane falls to main; a card tilde made is main's too, and tilde wakes for it beside
        const isRunnerLive = threads.some(
            (t) =>
                t.pid !== undefined &&
                t.role === WING_ROLE &&
                bare(runnerOf(t)) === bare(lane.runner ?? ''),
        );
        // tilde wakes for a lane whose members it summoned, beside the clio whose card it is (FRM-368:W506)
        const isMine = isTilde
            ? await isTildeLane($, rows, lane, threads)
            : lane.runner && (isRunnerLive || !isMain)
              ? bare(lane.runner) === bare(runnerOf(self))
              : isMain;
        if (!isMine) continue;
        const left = openSteps(lane).length;
        const isFinished = !left;
        const members: Parked[] = [];
        const unread: string[] = [];
        for (const [role, name] of Object.entries(lane.members)) {
            if (!name) continue;
            const id = lane.linkedIds?.[role as LaneRole];
            if (isFinished && [name, id].some((x) => x && onOpenCard.has(x)))
                continue;
            const { row } = await laneMember($, rows, lane, role as LaneRole);
            if (!row) {
                unread.push(`${role} «${name}»`);
                continue;
            }
            if (row.base.sid === myId) continue;
            members.push(await parkedOf($, row, role as LaneRole, home, now));
        }
        if (!members.length) continue;
        // a member with no live session counts as gone; said once per silence, since `at` moves only on a new word
        const silence = `${Math.max(...members.map((m) => m.at))}|${unread.join()}`;
        if (
            unread.length &&
            members.every((m) => m.isIdle) &&
            parkedUnreadLogged.get(lane.id) !== silence
        ) {
            parkedUnreadLogged.set(lane.id, silence);
            await $.ui.log(
                `x-mod-stash: lane ${lane.id} reads no live session for ${unread.join(', ')}; counted as gone`,
            );
        }
        if (await isTurnBusy($)) {
            isWhole = false;
            continue;
        }
        const woke = await wokeOf($, members);
        const isSaid = (m: Parked, reason: string) =>
            isSaidOf(woke.get(m.sid), m, reason);
        const reviewer = (await laneMember($, rows, lane, 'sixth-sense')).sid;
        const settledAt = (m: Parked) =>
            m.role === 'codie' && isBooked
                ? books.settledAt(lane, m.sid, reviewer)
                : undefined;
        const over = new Map<string, boolean>();
        for (const m of members) {
            const key = overKey(m.sid, lane);
            const isOver = (await $.store.get(key)) !== undefined;
            if (isOver && isBooked && settledAt(m) === undefined)
                await $.store.delete(key);
            else over.set(m.sid, isOver);
        }
        const holds: Hold[] = [];
        // a builder with a background run still up is at work, whatever its registry row says; a run that ended stays listed
        // with its state, and holds nothing; a lane with no builder session keeps its reviewer's 30 min
        let isBuilderIdle = false;
        for (const m of members.filter((b) => b.role === 'codie')) {
            const reply = (await $.store.get(REPLY + m.sid)) as
                | Reply
                | undefined;
            isBuilderIdle = m.isIdle && !hasLiveTask(reply);
            if (!isBuilderIdle) break;
        }
        let isParked = true;
        for (const m of members) {
            if (!m.isIdle) {
                isParked = false;
                continue;
            }
            const tag = tagOf(m.sid);
            const isAsking = tag?.tag === 'ask' && now - tag.at >= wakeAfter;
            const wait = await waitOf(
                $,
                m,
                [runnerOf(self), lane.runner ?? ''],
                isAsking,
            );
            const idle = now - m.at;
            if (
                idle < stallAfter(m, wait, tag, wakeAfter) ||
                (wait.onOther && idle < REVIEWER_WAKE_MS)
            )
                isParked = false;
            const hold =
                (shown('stash.second-wind')
                    ? await stuckWind($, m, now)
                    : undefined) ??
                memberHold(
                    m,
                    now,
                    wakeAfter,
                    left,
                    tag,
                    wait,
                    isAsking,
                    settledAt(m) !== undefined,
                    lane.id,
                    isBuilderIdle,
                );
            if (hold) holds.push(hold);
        }
        // a lane whose codie handed its chunk over waits on a review or a merge: its own line says nothing either
        const isHandedOverLane = members.some(
            (m) => m.role === 'codie' && isHandedOver(tagOf(m.sid)),
        );
        const ofLane = isHandedOverLane
            ? undefined
            : await laneHold(
                  $,
                  lane,
                  members,
                  now,
                  wakeAfter,
                  isParked,
                  (reason) => members.every((m) => isSaid(m, reason)),
                  (m) => settledAt(m) !== undefined && over.get(m.sid) === true,
              );
        if (ofLane) holds.unshift(ofLane);
        found.push(...holds);
        const fresh = holds.filter((h) =>
            h.about.some((m) => !isSaid(m, h.reason)),
        );
        if (!fresh.length) continue;
        const isSayingOver = ofLane && !left && fresh.includes(ofLane);
        const owner = ownerOf(self);
        if (!(await sayParked($, fresh, members, woke, view, owner))) continue;
        if (isSayingOver)
            for (const m of members)
                if (settledAt(m) !== undefined)
                    await $.store.set(overKey(m.sid, lane), settledAt(m));
    }
    if (isWhole)
        await writeParkedHolds(
            $,
            ownerOf(self),
            now,
            found.map((h) => ({
                reason: h.reason,
                sids: h.about.map((m) => m.sid),
                text: h.text,
            })),
        );
}

export function resetParkedWake() {
    parkedReadAt = 0;
    isRegistryDown = false;
    parkedUnreadLogged.clear();
    goneWinds.clear();
}
