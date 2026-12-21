// 🛼 who runs a lane (FRM-767): the one answer every glide door asks — the opener, the op, the plan and codie followers,
// dima's steers

import type { EngineInterface } from 'claude-code';

import type { StashLane } from '../types/stash.d.ts';
import { type Registered, laneMember, registry } from './roster.ts';
import {
    MAIN_OWNER,
    type ThreadRecord,
    ownerOf,
    runnerOf,
    selfRecord,
    threadRecords,
} from './session-identity.ts';
import { bare } from './util.ts';

type Fleet = { records: ThreadRecord[]; rows: Registered[] };

const isSeatLive = ({ records, rows }: Fleet, label: string) =>
    records.some(
        (t) =>
            ownerOf(t) === label &&
            rows.some((r) => r.isAlive && r.base.sid === t.sessionId),
    );

// a lane's owner by its codie's record: its live coordinator, which a takeover moves; a tilde that is gone hands the lane
// back to the clio that dispatched it, and one whose clio is gone too falls to main
export const ownerByCodie = (codie: ThreadRecord, fleet: Fleet) =>
    [codie.coordinator, codie.dispatchedBy].find(
        (label) => label && isSeatLive(fleet, label),
    ) ?? MAIN_OWNER;

// a lane's newest live codie, whichever coordinator dispatched it: one codie holds the lane's card, and its coordinator
// runs it. `at` moves at every x sync, so the dispatch's own time decides
const dispatchTime = (t: ThreadRecord) => t.dispatchedAt ?? t.at ?? 0;
export const newestCodie = (lane: string, { records, rows }: Fleet) =>
    records.reduce<ThreadRecord | undefined>(
        (newest, t) =>
            t.role === 'codie' &&
            t.lane === lane &&
            t.dispatchedBy &&
            rows.some((r) => r.isAlive && r.base.sid === t.sessionId) &&
            (!newest || dispatchTime(t) > dispatchTime(newest))
                ? t
                : newest,
        undefined,
    );
const laneOfPlan = (plan: string | undefined) =>
    plan?.match(/\/lanes\/([\w.-]+)\/lane-plan\.md$/)?.[1];

// whether this session runs a card, asked card by card; undefined when it is no clio and no tilde. a card whose codie has
// no record is its maker's, and one whose owner is gone falls to main
export async function laneSeat($: EngineInterface) {
    const self = await selfRecord($);
    const label = ownerOf(self);
    if (!self || !label) return undefined;
    return {
        label,
        runs: async (lane: StashLane) => {
            const fleet = {
                records: await threadRecords($),
                rows: await registry($).catch(() => []),
            };
            const { sid } = await laneMember($, fleet.rows, lane, 'codie');
            const linked = fleet.records.find((t) => t.sessionId === sid);
            const name = laneOfPlan(lane.plan) ?? linked?.lane;
            // a codie sent on to another lane says nothing of this one: the card stays its maker's
            const codie =
                (name && newestCodie(name, fleet)) ||
                (linked?.lane === name ? linked : undefined);
            const maker = fleet.records.find(
                (t) =>
                    lane.runner &&
                    ownerOf(t) &&
                    bare(runnerOf(t)) === bare(lane.runner),
            );
            const made = ownerOf(maker);
            const owner = codie
                ? ownerByCodie(codie, fleet)
                : made && isSeatLive(fleet, made)
                  ? made
                  : MAIN_OWNER;
            return owner === label;
        },
        // the name a card carries for its runner; main's carry none
        side: label === MAIN_OWNER ? undefined : runnerOf(self),
    };
}
export async function lanesRun($: EngineInterface, lanes: StashLane[]) {
    const seat = await laneSeat($);
    const mine: StashLane[] = [];
    if (seat)
        for (const lane of lanes) if (await seat.runs(lane)) mine.push(lane);
    return mine;
}
