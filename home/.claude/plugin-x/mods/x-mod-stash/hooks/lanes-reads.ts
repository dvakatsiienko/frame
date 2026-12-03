// 🛼 the x reads a lane card leans on, each cached: a lane plan's step lines and x's record of a dispatched lane

import type { EngineInterface } from 'claude-code';

import type { PlanRead } from './lanes-rules.ts';
import { type ThreadRecord, threadRecords } from './session-identity.ts';
import { xRead } from './x-cli.ts';

// one rule, one reader (FRM-570): x parses a lane plan's step lines; x runs only when the file's mtime moved since its
// last parse, from home so the shim runs main's x
const planParses = new Map<
    string,
    { mtimeMs: number; steps?: unknown; failedAt?: number }
>();
// a poll tries a failing x again on an unmoved file this often, so one that fails costs no spawn every 4 s
export const PLAN_RETRY_MS = 30_000;
export async function readPlanSteps(
    $: EngineInterface,
    path: string,
    retryMs = 0,
): Promise<PlanRead> {
    const cut = path.lastIndexOf('/');
    const entry = (await $.fs.list(path.slice(0, cut)).catch(() => [])).find(
        (f) => f.name === path.slice(cut + 1),
    );
    if (!entry) return { state: 'gone' };
    const kept = planParses.get(path);
    if (kept?.mtimeMs === entry.mtimeMs && Array.isArray(kept.steps))
        return { steps: kept.steps };
    const now = await $.clock.now();
    if (
        kept?.mtimeMs === entry.mtimeMs &&
        now - (kept.failedAt ?? Number.NEGATIVE_INFINITY) < retryMs
    )
        return { state: 'stale' };
    const read = await xRead($, ['lane', 'plan-steps', path]);
    const steps = (read?.data as { steps?: unknown } | undefined)?.steps;
    if (!Array.isArray(steps)) {
        planParses.set(path, { failedAt: now, mtimeMs: entry.mtimeMs });
        return { state: 'stale' };
    }
    planParses.set(path, { mtimeMs: entry.mtimeMs, steps });
    return { steps };
}

// FRM-649 (FRM-616:W36–W38): a lane card's title is x's lane record, «<scope> — <what>», read once per change of the lane's
// records in x's thread store (a dispatch, a sixth sense joining; `at` moves with every x sync), never each poll, and a failed read is tried again next
// poll; title undefined when x has no record or it names no what; sixth: the sixth sense x's record names, linked beside
// the codie; isFresh: read on this call, the one time a card takes the title, so a hand retitle stands
type LaneShown = { isFresh?: boolean; title?: string; sixth?: string };
const laneShowns = new Map<string, LaneShown & { key: string }>();
export async function laneShown(
    $: EngineInterface,
    codie: ThreadRecord & { lane: string },
): Promise<LaneShown> {
    const key = (await threadRecords($))
        .filter((t) => t.lane === codie.lane)
        .map(
            (t) =>
                `${t.sessionId}|${t.role}|${t.dispatchedAt ?? 0}|${t.ticket ?? ''}`,
        )
        .sort()
        .join(',');
    const kept = laneShowns.get(codie.lane);
    if (kept?.key === key) return { sixth: kept.sixth, title: kept.title };
    const read = await xRead($, ['lane', 'show', codie.lane]);
    const record = read?.data as
        | { scope?: unknown; what?: unknown; members?: unknown }
        | undefined;
    const sixth =
        record?.members && typeof record.members === 'object'
            ? Object.entries(record.members).find(
                  ([, role]) => role === 'sixth-sense',
              )?.[0]
            : undefined;
    const title =
        typeof record?.scope === 'string' &&
        typeof record.what === 'string' &&
        record.scope &&
        record.what
            ? `${record.scope} — ${codie.ticket ? `${codie.ticket} ` : ''}${record.what}`
            : undefined;
    if (read) laneShowns.set(codie.lane, { key, sixth, title });
    return { isFresh: true, sixth, title };
}

export function resetLaneReads() {
    planParses.clear();
    laneShowns.clear();
}
