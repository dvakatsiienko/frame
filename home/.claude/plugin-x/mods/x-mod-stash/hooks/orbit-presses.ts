// 🛎️ dima's presses on the orbit (FRM-662): a tick, a take-back or a steer pressed on the board or herdr's orbit, the
// marks they leave for the running turn or the next prompt: no press here starts a turn of its own (dima, 2026-11-25); herdr's push does,
// by a prompt of his that names the ask, and reads its mark as any prompt does (FRM-757)

import type { EngineInterface } from 'claude-code';

import type {
    OrbitAsk,
    StashOrbit,
    StashPlan,
    TurnTick,
} from '../types/stash.d.ts';
import { setMobile } from './board-state.ts';
import { carried } from './fields.ts';
import { type ViewDoors, armHot, prepareTurn } from './keep-warm.ts';
import {
    hasPlanMark,
    isAllAsksMarkable,
    isRideable,
    lockJoined,
    marksGivenBack,
    planTaken,
    queueEmptied,
    queueMoved,
    ridden,
    rideGivenBack,
    rideOver,
    takenBack,
} from './orbit.ts';
import { isShown, isStranded, strandedLine } from './orbit-ask-kind.ts';
import {
    currentOrbit,
    inMarking,
    markAsksNow,
    recordTicks,
    saveOrbit,
} from './orbit-store.ts';
import {
    MAIN_OWNER,
    currentId,
    ownerOf,
    sessionName,
    threadRecords,
} from './session-identity.ts';
import { partsShown } from './settings-store.ts';
import { isTurnBusy, selfSubmit } from './turn.ts';
import { noteTicks } from './turn-log.ts';
import { onOneLine } from './util.ts';

// mobile mode: mods draw nothing on the phone, so the session prints the open asks as the asks fence instead

// a hide never strands a look (FRM-645:W29): 60 min with no follow is one line to the poster's coordinator, else main
// clio; main clio's own ask wakes her instead, once idle. told only once it went, so a refused send goes at the next poll
export async function tellStranded($: EngineInterface, view: ViewDoors) {
    const now = await $.clock.now();
    const sid = await currentId($);
    if (!sid || !(await partsShown($))('stash.orbit')) return;
    // one a poll, read fresh each time: a follow that lands meanwhile is never escalated
    const a = (await currentOrbit($)).asks.find((x) => isStranded(x, now));
    if (!a) return;
    const threads = await threadRecords($);
    const self = threads.find((t) => t.sessionId === sid);
    const line = strandedLine(
        a,
        (await sessionName($)) ?? self?.display ?? sid,
        self?.ticket,
    );
    const live = threads.filter(
        (t) => t.pid !== undefined && t.sessionId !== sid,
    );
    const lead =
        live.find(
            (t) => ownerOf(t) !== '' && ownerOf(t) === self?.coordinator,
        ) ?? live.find((t) => ownerOf(t) === MAIN_OWNER);
    if (ownerOf(self) === MAIN_OWNER) {
        if (await isTurnBusy($)) return;
        const outcome = await selfSubmit($, 'stranded', line, false, () =>
            prepareTurn($, view),
        );
        if (outcome !== 'landed') {
            await armHot($, view);
            return;
        }
    } else {
        if (!lead) return;
        const sent = await $.session.send({
            text: line,
            to: { sessionId: lead.sessionId },
        });
        if (!sent.isDelivered) return;
    }
    await inMarking(async () => {
        const o = await currentOrbit($);
        await saveOrbit($, {
            ...o,
            asks: o.asks.map((x) =>
                // a follow that hid it anew while this went is owed its own line
                x.id === a.id && x.hidden?.at === a.hidden?.at
                    ? { ...x, hidden: { ...x.hidden, isTold: true } }
                    : x,
            ),
        });
    });
}
// the turn log's read of a tick, taken before the lock clears the mark
function tickOf(a: OrbitAsk): TurnTick {
    const { pressedAt } = a;
    return {
        isSteer: Boolean(a.steer?.trim()),
        pick: a.mark === 'rejected' ? 'replay' : 'tick',
        waitS:
            pressedAt !== undefined && a.openedAt !== undefined
                ? Math.max(0, Math.round((pressedAt - a.openedAt) / 1000))
                : null,
    };
}
// a turn takes his marks in the marking queue: a press lands wholly before or after the lock, never inside it
export function takeMarks(
    $: EngineInterface,
    pick: (o: StashOrbit) => OrbitAsk[],
) {
    return inMarking(async () => {
        const o = await currentOrbit($);
        const asks = pick(o);
        if (asks.length) await saveOrbit($, lockJoined(o, asks));
        await noteTicks($, asks.map(tickOf));
        carried(
            $,
            asks.map((a) => `orbit:steer:${a.id}`),
        );
        return asks;
    });
}
// his marks go with a prompt of his queued behind the running turn: its context is told wherever it lands
export function rideMarks($: EngineInterface, text: string) {
    return inMarking(async () => {
        const o = takenBack(await currentOrbit($));
        const asks = o.asks.filter(isRideable);
        await saveOrbit($, ridden(o, asks, text));
        await noteTicks($, asks.map(tickOf));
        carried(
            $,
            asks.map((a) => `orbit:steer:${a.id}`),
        );
        return asks;
    });
}
async function withQueue(
    $: EngineInterface,
    change: (o: StashOrbit) => StashOrbit,
) {
    await inMarking(async () => {
        const o = await currentOrbit($);
        if (!o.queue?.length) return;
        const next = change(o);
        if (next !== o) await saveOrbit($, next);
    });
}
// a queued prompt of his reached a turn, by its words
export function landRiding(
    $: EngineInterface,
    landed: string,
    door: 'delivery' | 'prompt',
) {
    return withQueue($, (o) => rideOver(o, landed, door));
}
export function freeRiding($: EngineInterface) {
    return withQueue($, queueEmptied);
}
export function noteQueueMove($: EngineInterface, text: string) {
    return withQueue($, (o) => queueMoved(o, text));
}
export function giveBackRide($: EngineInterface, text: string) {
    return inMarking(async () =>
        saveOrbit($, rideGivenBack(await currentOrbit($), text)),
    );
}
export function giveBackMarks($: EngineInterface, asks: OrbitAsk[]) {
    return inMarking(async () => {
        const o = await currentOrbit($);
        await saveOrbit($, marksGivenBack(o, asks));
    });
}
// a dropped prompt's phases mark goes back, unless a newer plan or mark stands since
export function givePlanMarkBack($: EngineInterface, plan: StashPlan) {
    return inMarking(async () => {
        const o = await currentOrbit($);
        if (JSON.stringify(o.plan) !== JSON.stringify(planTaken(plan))) return;
        await saveOrbit($, { ...o, plan });
    });
}
// a turn takes his phases mark the same way: a reorder lands wholly before or after
export function takePlanMark($: EngineInterface) {
    return inMarking(async () => {
        const o = await currentOrbit($);
        if (!hasPlanMark(o.plan)) return undefined;
        await saveOrbit($, { ...o, plan: planTaken(o.plan) });
        carried($, ['plan:steer']);
        return o.plan;
    });
}
async function pressMarkNow(
    $: EngineInterface,
    id: string,
    mark: 'accepted' | 'rejected',
) {
    await setMobile($, false);
    const ask = (await currentOrbit($)).asks.find((a) => a.id === id);
    // a press on a frame drawn before his prompt locked the ask changes nothing, so it keeps the record (S1)
    if (!ask || ask.isLocked || ask.isResolved) return;
    const next = ask.mark === mark ? undefined : mark;
    const isTicked = next === 'accepted';
    if (isTicked) await recordTicks($, [ask], true);
    const pressedAt = next ? await $.clock.now() : undefined;
    const isKept = await markAsksNow(
        $,
        (a) =>
            a.id === id
                ? {
                      ...a,
                      isChanged: false,
                      isHerdrMark: undefined,
                      mark: next,
                      pressedAt,
                  }
                : a,
        false,
        undefined,
    );
    // a mark that never landed takes its record with it, so a guard never honours a tick the board does not show
    if (!isTicked || !isKept) await recordTicks($, [ask], false);
}
// ✅ is a press on the frame he read: an ask added since waits for its own look
async function pressAllAsksNow(
    $: EngineInterface,
    drawn: Pick<OrbitAsk, 'id' | 'text'>[],
) {
    await setMobile($, false);
    const open = (await currentOrbit($)).asks.filter(
        (a) => !a.mark && !a.isLocked && !a.isResolved && isShown(a),
    );
    // the text too: a follow keeps the id and asks a new question he has not read
    const asks = open.filter(
        (a) =>
            drawn.some((d) => d.id === a.id && d.text === a.text) &&
            isAllAsksMarkable(a),
    );
    // a merge ask is ⚠️: a silent skip would read as a block at the guard
    const skipped = open.filter((a) => !asks.includes(a));
    if (skipped.length)
        await $.ui.toast(
            `✅ left unticked: ${skipped.map((a) => `${a.id} ${onOneLine(a.text)}`).join('; ')}`,
        );
    if (!asks.length) return;
    await recordTicks($, asks, true);
    const pressedAt = await $.clock.now();
    const isKept = await markAsksNow(
        $,
        (a) =>
            asks.some((x) => x.id === a.id)
                ? {
                      ...a,
                      isChanged: false,
                      isHerdrMark: undefined,
                      mark: 'accepted',
                      pressedAt,
                  }
                : a,
        false,
        undefined,
    );
    if (!isKept) await recordTicks($, asks, false);
}
export async function pressAllAsks(
    $: EngineInterface,
    drawn: Pick<OrbitAsk, 'id' | 'text'>[],
) {
    await inMarking(() => pressAllAsksNow($, drawn));
}
export async function pressMark(
    $: EngineInterface,
    id: string,
    mark: 'accepted' | 'rejected',
) {
    await inMarking(() => pressMarkNow($, id, mark));
}
