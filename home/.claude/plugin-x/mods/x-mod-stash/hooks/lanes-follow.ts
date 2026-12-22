// 🛼 glide's followers, each poll (FRM-385): a linked codie's plan step and a linked plan file moving their cards, and a
// dispatch opening its lane's card through the glide op

import type { EngineInterface } from 'claude-code';

import type { StashLane } from '../types/stash.d.ts';
import { laneCall } from './lanes.ts';
import { isSeatLive, laneSeat, lanesRun, newestCodie } from './lanes-owner.ts';
import { PLAN_RETRY_MS, laneShown, readPlanSteps } from './lanes-reads.ts';
import {
    type LaneChange,
    type PlanRead,
    handMovedAt,
    plansFollowed,
    pointed,
} from './lanes-rules.ts';
import {
    LANE_STEP,
    changeLanes,
    laneStore,
    readLanes,
    takeHeldLaneMoves,
} from './lanes-store.ts';
import { currentOrbit } from './orbit-store.ts';
import { type Registered, laneMember, registry } from './roster.ts';
import {
    type ThreadRecord,
    coordinatorOf,
    homeDir,
    successorOf,
    threadRecords,
} from './session-identity.ts';
import { partsShown } from './settings-store.ts';
import { bare, expandHome } from './util.ts';

type LaneStep = { at: number; step: number };

// a linked codie's plan step moves its lane forward: a step ahead of the pointer and newer than the lane's last move,
// never the finish, which stays its owner's act; the owner's step back holds until codie names a step again (todo 6)
export async function followCodies($: EngineInterface) {
    if (!(await laneSeat($)) || !(await partsShown($))('stash.glide')) return;
    const now = await $.clock.now();
    const turns = (await currentOrbit($)).turns;
    // clio asks at every step: a read with no move costs no lock
    if (!(await codieMoves($, await readLanes($), now, turns)).moves?.length)
        return;
    await changeLanes($, async (fresh) => {
        const made = await codieMoves($, fresh, now, turns);
        return made.moves?.length ? made : undefined;
    });
}
async function codieMoves(
    $: EngineInterface,
    lanes: StashLane[],
    now: number,
    turns: number,
): Promise<LaneChange> {
    const moves: string[] = [];
    const next: StashLane[] = [];
    const seat = await laneSeat($);
    for (const lane of lanes) {
        const codie = lane.members.codie;
        const m =
            lane.endedAt || lane.plan || !codie
                ? undefined
                : ((await $.store
                      .get(LANE_STEP + bare(codie))
                      .catch(() => undefined)) as LaneStep | undefined);
        if (
            !m ||
            m.at <= (lane.history.at(-1)?.at ?? 0) ||
            m.step <= lane.current ||
            m.step >= lane.items.length ||
            !(await seat?.runs(lane))
        ) {
            next.push(lane);
            continue;
        }
        const stepped = pointed(lane.items, m.step);
        next.push({
            ...lane,
            current: stepped.current,
            history: [
                ...lane.history,
                {
                    act: 'step',
                    at: now,
                    by: codie,
                    current: stepped.current,
                    done: stepped.done,
                },
            ],
            items: stepped.items,
            movedAt: turns,
        });
        moves.push(
            `lane ${lane.id} «${lane.title}» moved to step ${stepped.current} by ${codie}`,
        );
    }
    return { lanes: next, moves };
}

// the live hand card linked to a codie dispatched into the lane, whoever opened it, the newest of two: it is the lane's
// card, so the dispatch opens no second one beside it, a resummoned codie's included (FRM-527:W139)
async function handCardOf(
    $: EngineInterface,
    lanes: StashLane[],
    codies: string[],
    live: Registered[],
) {
    let hand: StashLane | undefined;
    for (const l of lanes) {
        if (l.endedAt || l.plan) continue;
        // a link made before its registry row counts by the id, an old card holding a name alone by its row
        const { linkedSid, row } = await laneMember($, live, l, 'codie');
        if ([linkedSid, row?.base.sid].some((id) => id && codies.includes(id)))
            hand = l;
    }
    return hand;
}

// a card names who runs its lane now: x drops a stopped codie's record, and the name is what then says whose card it is
async function runnerKept(
    $: EngineInterface,
    card: StashLane | undefined,
    side: string | undefined,
) {
    if (!card || card.runner === side) return;
    await changeLanes($, (now) => ({
        lanes: now.map((l) => {
            if (l.id !== card.id || l.endedAt) return l;
            const { runner: _was, ...rest } = l;
            return side ? { ...rest, runner: side } : rest;
        }),
    }));
}

// a card op the follower makes; a refused one is said at the poll's end, never lost
async function followerCall(
    $: EngineInterface,
    refused: string[],
    input: Parameters<typeof laneCall>[1],
) {
    const made = await laneCall($, input);
    if (!('deny' in made)) return true;
    refused.push(made.deny);
    return false;
}

// a dispatch opens its lane's card (FRM-602): x's record of a live codie names the lane, whose plan file holds the steps,
// and its coordinator, whose session opens the card; a record nobody dispatched (a summon's) opens none. a lane whose card ended after its newest dispatch opens none again, and the newest live codie dispatched into a
// lane holds its link
export async function openDispatchedLanes($: EngineInterface) {
    const seat = await laneSeat($);
    if (!seat || !(await partsShown($))('stash.glide')) return;
    const records = await threadRecords($);
    const live = (await registry($)).filter((r) => r.isAlive);
    const dispatched = records.filter(
        (t): t is ThreadRecord & { lane: string } =>
            t.role === 'codie' &&
            /^[\w.-]+$/.test(t.lane ?? '') &&
            Boolean(t.dispatchedBy),
    );
    if (!dispatched.length) return;
    const home = (await homeDir($).catch(() => undefined)) ?? '';
    const refused: string[] = [];
    const fleet = { records, rows: live };
    for (const codie of dispatched) {
        const member = live.find((r) => r.base.sid === codie.sessionId);
        if (
            !member ||
            newestCodie(codie.lane, fleet) !== codie ||
            coordinatorOf(codie, (owner) => isSeatLive(fleet, owner)) !==
                seat.label
        )
            continue;
        const plan = `~/.local/state/x/lanes/${codie.lane}/lane-plan.md`;
        const path = expandHome(plan, home);
        const lanes = await laneStore($);
        if (!lanes) return;
        const onPlan = lanes.filter((l) => expandHome(l.plan, home) === path);
        const open = onPlan.find((l) => !l.endedAt);
        const codies = dispatched
            .filter((t) => t.lane === codie.lane)
            .map((t) => t.sessionId);
        await runnerKept(
            $,
            open ?? (await handCardOf($, lanes, codies, live)),
            seat.side,
        );
        const shown = await laneShown($, codie);
        // a card that took this dispatch's plan keeps the title she gave it, a reload's fresh read included
        const isTaken = open?.history.some(
            (h) => h.act === 'take' && h.at >= (codie.dispatchedAt ?? 0),
        );
        if (
            open &&
            !isTaken &&
            shown.isFresh &&
            shown.title &&
            open.title !== shown.title
        )
            await followerCall($, refused, {
                act: 'edit',
                id: open.id,
                title: shown.title,
            });
        const sixth = shown.sixth;
        if (
            open &&
            sixth &&
            open.linkedIds?.['sixth-sense'] !== sixth &&
            live.some((r) => r.base.sid === sixth)
        )
            await followerCall($, refused, {
                act: 'link',
                id: open.id,
                role: 'sixth-sense',
                session: sixth,
            });
        const linked = open?.linkedIds?.codie;
        const linkedSid = linked && (await successorOf($, linked));
        const isOlders = dispatched.some(
            (t) => t.sessionId === linkedSid && t.sessionId !== codie.sessionId,
        );
        // a resummon's overlap: the older codie's card goes once a hand card links the newer one, so the lane keeps one
        if (
            open &&
            isOlders &&
            (await handCardOf($, lanes, [codie.sessionId], live))
        )
            await followerCall($, refused, { act: 'end', id: open.id });
        else if (open) {
            if (bare(open.members.codie ?? '') !== bare(member.base.name))
                await followerCall($, refused, {
                    act: 'link',
                    id: open.id,
                    role: 'codie',
                    session: codie.sessionId,
                });
            continue;
        }
        // a card ended before this dispatch frees the plan for a new one; one ended after it closed the lane for good.
        // the dispatch's time is `dispatchedAt`: `at` is moved by every x sync, which brought an ended card back
        if (onPlan.some((l) => (l.endedAt ?? 0) >= (codie.dispatchedAt ?? 0)))
            continue;
        const text = await $.fs.read(path).catch(() => undefined);
        if (text === undefined) continue;
        const steps = await readPlanSteps($, path);
        // read again: a move of hers may have landed while x answered
        const fresh = await laneStore($);
        if (!fresh) return;
        const hand = await handCardOf($, fresh, codies, live);
        if (hand) {
            const at = await $.clock.now();
            // the plan create refuses (no step, one with no ticket) would freeze the card, so it stays by hand
            const isFollowable =
                'steps' in steps &&
                steps.steps.length > 0 &&
                steps.steps.every((x) => x.ticket);
            if (isFollowable && (codie.dispatchedAt ?? 0) > handMovedAt(hand))
                // decided again on the card as the lock holds it: one a peer ended, linked to a plan or moved by hand since
                // the read above takes nothing
                await changeLanes($, (now) => {
                    const card = now.find((l) => l.id === hand.id);
                    if (
                        !card ||
                        card.endedAt ||
                        card.plan ||
                        (codie.dispatchedAt ?? 0) <= handMovedAt(card)
                    )
                        return undefined;
                    return {
                        lanes: now.map((l) =>
                            l === card
                                ? {
                                      ...l,
                                      history: [
                                          ...l.history,
                                          {
                                              act: 'take',
                                              at,
                                              current: l.current,
                                              done: l.items.filter(
                                                  (x) => x.isDone,
                                              ).length,
                                          },
                                      ],
                                      plan,
                                  }
                                : l,
                        ),
                    };
                });
            continue;
        }
        const title =
            shown.title ||
            text
                .match(/^# (.+)$/m)?.[1]
                ?.replace(/\s+—\s+lane plan\s*$/, '')
                .trim() ||
            codie.lane;
        const input = { act: 'create', plan, title };
        if (!(await followerCall($, refused, input))) continue;
        const card = (await readLanes($)).find(
            (l) => !l.endedAt && l.plan === plan,
        );
        if (card)
            await followerCall($, refused, {
                act: 'link',
                id: card.id,
                role: 'codie',
                session: codie.sessionId,
            });
    }
    // the poll logs a step's error once, until it passes
    if (refused.length) throw new Error(refused.join('; '));
}

// a linked card is its lane plan file: each poll its numbered lines are the steps; an unreadable file keeps the last state
export async function followPlans($: EngineInterface) {
    if (!(await laneSeat($)) || !(await partsShown($))('stash.glide')) return;
    const lanes = await lanesRun(
        $,
        (await readLanes($)).filter((l) => l.plan && !l.endedAt),
    );
    if (!lanes.length) return;
    const home = (await homeDir($).catch(() => undefined)) ?? '';
    const reads = new Map<string, PlanRead>();
    for (const lane of lanes)
        if (lane.plan && !lane.endedAt && !reads.has(lane.plan))
            reads.set(
                lane.plan,
                await readPlanSteps(
                    $,
                    expandHome(lane.plan, home),
                    PLAN_RETRY_MS,
                ),
            );
    const now = await $.clock.now();
    const turns = (await currentOrbit($)).turns;
    if (!plansFollowed(lanes, reads, now, turns)) return;
    await changeLanes($, (fresh) => plansFollowed(fresh, reads, now, turns));
}

// a lane owner's every step: a codie's step first, then the moves held for her turn
export async function takeLaneMoves($: EngineInterface) {
    // the marks this turn took are in hand: a pid read that fails here costs a step's news, which the poll reads again
    await followCodies($).catch(() => undefined);
    return takeHeldLaneMoves($);
}
