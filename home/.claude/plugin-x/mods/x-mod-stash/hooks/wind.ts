import type { EngineInterface } from 'claude-code';

import type { StashWind } from '../types/stash.d.ts';
import { ORBIT_TOOL } from './orbit.ts';

// 🐦‍🔥 second wind (todo 16): `wind:<sid>`, written by any board's press and read by that session's own stash at its next
// turn, so the ask rides the turn and never starts one (dima's slipstream)
export const WIND = 'wind:';
export async function windOf($: EngineInterface, sid: string) {
    return (await $.store.get(WIND + sid).catch(() => undefined)) as
        | StashWind
        | undefined;
}

// the row a band or a board draws: a cancel the session has heard draws none
export async function windShown($: EngineInterface, sid: string) {
    const row = await windOf($, sid);
    return row?.isTold ? undefined : row;
}

// a board's press on a row: asks, or takes the ask back; a note already delivered is taken back at the next turn, a
// press on a cancel not yet delivered asks again, and a session already compacting goes on (no timer cancels, o2)
export const windAfterPress = (state?: StashWind['state']) => {
    if (!state) return 'asked';
    if (state === 'asked') return undefined;
    if (state === 'writing') return 'cancelled';
    return state === 'cancelled' ? 'writing' : state;
};
// the wind a press asks for, set, never flipped: on asks when none and takes a cancel back; off drops an ask and cancels a write
export const windAfterSet = (on: boolean, state?: StashWind['state']) => {
    if (on) return !state ? 'asked' : state === 'cancelled' ? 'writing' : state;
    if (state === 'asked') return undefined;
    return state === 'writing' ? 'cancelled' : state;
};
// what a press on the cc band asks for, from the state it reads
export const isWindWanted = (state?: StashWind['state']) =>
    !state || state === 'cancelled';
export async function setWind($: EngineInterface, sid: string, on: boolean) {
    return (await applyWind($, sid, { on, type: 'pressed' }))?.state;
}

// a row's phase, «refreshing» told apart by its slug: named (the handoff named, the compact waits for the turn's end) or
// compacting (the run compacts and ingests); the stored word stays «refreshing», which herdr's band reads
export type WindPhase =
    Exclude<StashWind['state'], 'refreshing'> | 'named' | 'compacting';
export const windPhase = (row: StashWind | undefined): WindPhase | undefined =>
    row?.state === 'refreshing'
        ? row.slug
            ? 'named'
            : 'compacting'
        : row?.state;
// a refreshing row older than a compact's longest run was left by a run a hot reload lost: it holds no message, and a
// compacting one goes at the next turn end; a pid cannot tell, since a reload keeps the pid and loses the run
export const isWindLost = (row: StashWind | undefined, now: number) =>
    row?.state === 'refreshing' && now - row.at >= COMPACT_MAX_MS;
// what happened to a session's wind, each from one door: a press, the mod's ask, a turn, the op, the compact, the run
export type WindEvent =
    | { type: 'pressed'; on: boolean }
    | { type: 'modAsked' }
    | { type: 'autoOff' }
    | { type: 'steerHeld' }
    | { type: 'turnTook'; isMidTurn: boolean }
    | { type: 'givenBack'; was: StashWind }
    | { type: 'named'; slug: string; by?: 'mod' | 'proposal' | 'self' }
    | { type: 'workStarted'; what: string }
    | { type: 'turnEnded'; blocked?: string }
    | { type: 'switchedOff' }
    | { type: 'compacted' }
    | { type: 'runStarted' }
    | { type: 'ran' }
    | { type: 'runStopped'; slug: string; isGone?: true };
const byOf = (row: StashWind | undefined) => (row?.by ? { by: row.by } : {});
// the one transition of a `wind:` row, pure: undefined is no row
export function windNext(
    row: StashWind | undefined,
    event: WindEvent,
    now: number,
): StashWind | undefined {
    const phase = windPhase(row);
    switch (event.type) {
        case 'pressed': {
            // a cancel already heard: an on asks anew, an off changes nothing
            if (row?.isTold)
                return event.on ? { at: now, state: 'asked' } : row;
            const state = windAfterSet(event.on, row?.state);
            if (!state) return undefined;
            return state === row?.state ? row : { at: now, state };
        }
        case 'modAsked':
            return row ?? { at: now, by: 'mod', state: 'asked' };
        case 'autoOff':
            if (row?.by !== 'mod') return row;
            // its note went out: the session hears of the take-back, and its late call is refused
            if (phase === 'writing') return { at: now, state: 'cancelled' };
            return phase === 'asked' ? undefined : row;
        case 'steerHeld':
            return { at: now, state: 'writing' };
        case 'turnTook':
            if (phase === 'asked')
                return { at: now, ...byOf(row), state: 'writing' };
            // the turn that hears a cancel, at its start or at a step, keeps the row till it ends, so its late call is refused
            if (row && phase === 'cancelled') {
                if (!row.isTold) return { ...row, isTold: true };
                return event.isMidTurn ? row : undefined;
            }
            if (phase === 'refused' || (phase === 'stopped' && row?.slug))
                return undefined;
            return row;
        case 'givenBack': {
            const isUntouched =
                event.was.state === 'asked'
                    ? phase === 'writing'
                    : row === undefined || row.isTold === true;
            return isUntouched ? event.was : row;
        }
        case 'named':
            // he took the wind back while the session wrote its handoff: every call of the turn that hears it lands on nothing
            if (phase === 'cancelled') return row;
            return {
                at: now,
                ...(row ? byOf(row) : event.by ? { by: event.by } : {}),
                slug: event.slug,
                state: 'refreshing',
            };
        case 'workStarted':
            return row?.state === 'refreshing' && !row.blocked
                ? { ...row, blocked: event.what }
                : row;
        case 'turnEnded':
            if (row?.isTold) return undefined;
            if (phase === 'compacting' && isWindLost(row, now))
                return undefined;
            return phase === 'named' && event.blocked && row?.slug
                ? {
                      at: now,
                      blocked: event.blocked,
                      slug: row.slug,
                      state: 'refused',
                  }
                : row;
        case 'switchedOff':
            // a named handoff is never compacted onto later: the thread worked on past it
            return phase === 'named' ? undefined : row;
        case 'compacted':
            return phase === 'asked' ||
                phase === 'writing' ||
                phase === 'compacting'
                ? undefined
                : row;
        case 'runStarted':
            return { at: now, ...byOf(row), state: 'refreshing' };
        case 'ran':
            return undefined;
        case 'runStopped':
            return {
                at: now,
                ...(event.isGone ? { isGone: event.isGone } : {}),
                slug: event.slug,
                state: 'stopped',
            };
        default:
            return event satisfies never;
    }
}
// the one writer of `wind:<sid>`: every door sends its event here, from this session or a board's press in another
export async function applyWind(
    $: EngineInterface,
    sid: string,
    event: WindEvent,
) {
    const was = await windOf($, sid);
    const next = windNext(was, event, await $.clock.now());
    if (next === was) return next;
    if (next) await $.store.set(WIND + sid, next satisfies StashWind);
    else await $.store.delete(WIND + sid);
    return next;
}

export const WIND_EXAMPLE = {
    op: 'second-wind',
    pending: 'none',
    slug: 'mods-lane-9-4',
} as const;
export const WIND_HOW = `write your handoff with x:handoff, or \`x handoff write\` where that skill is missing (audience: your own role token, slug <lane or topic>-<n>); its first first-act is your role's init list — every skill your role loads at its start and every file it reads whole (codie: x:crew-codie, x:crew-dna read whole, the tree's AGENTS.md, and its lane's own, plugin-authoring for a mods codie; clio: her boot), since a compact re-attaches only some of your skills. then call ${ORBIT_TOOL} with its three fields, filled like ${JSON.stringify(WIND_EXAMPLE)}: slug the handoff you wrote, yours in place of the example's, pending none, or what is still pending (a subagent, a watch, a task not parked; a background command survives the compact and is no pending), which holds the compact until it resolves, never your work: at that turn's end the mod compacts this conversation and ingests the handoff, so your next turn starts fresh from it.`;
export const WIND_WORDS =
    'a second wind is a graceful context refresh, a request, never urgent — the session and its coders resolve every subagent and park everything before the compact, so nothing is lost.';
// `compacting:<sid>`: the engine is compacting this session, from the compact's start to its end
export const COMPACTING = 'compacting:';
export const COMPACT_MAX_MS = 10 * 60_000;

export async function forgetWind($: EngineInterface, sid: string) {
    await $.store.delete(WIND + sid);
}
