// what a conversation leaves behind: a /clear or a resume forgets it, an exit keeps only its last reply, and the ended
// ones are pruned at a start; each key is forgotten by its owner, this module only calls them in order

import type { EngineInterface } from 'claude-code';

import { BAND_PRESSED, BAND_REFUSED, forgetBandReads } from './band-presses.ts';
import { BOOT } from './boot.ts';
import { DIALOG } from './dialog-wake.ts';
import { HELD, QUIET_HELD } from './held.ts';
import {
    JOIN_DONE,
    JOIN_OWED,
    JOIN_REACTIONS,
    JOIN_SENT,
    JOIN_TAKEN,
    handBackJoins,
    leaveJoins,
} from './joins.ts';
import {
    AUTO_WIND,
    HOT,
    WAKER,
    WAKER_CLAIM,
    WAKER_LIMIT,
    WAKER_RUNG,
    WAKER_TOLD,
    forgetWarm,
} from './keep-warm.ts';
import {
    KEPT,
    PREFIX,
    forgetAsks,
    keepState,
    pruneKept,
} from './orbit-store.ts';
import { PARKED_PING, PARKED_WOKE } from './parked-wake.ts';
import { forgetReply, pruneReplies } from './reply-fix.ts';
import { registry } from './roster.ts';
import { SEAT_SEEN, SEAT_TOLD } from './seat.ts';
import {
    endIdentity,
    homeDir,
    pruneSuccessors,
    refreshThreads,
} from './session-identity.ts';
import { dropState, forgetModel } from './session-record.ts';
import { BAND_READ, MODEL, REPLY } from './store-keys.ts';
import { setPrimed } from './turn.ts';
import { forgetTold } from './turn-notes.ts';
import { CONTEXT, forgetContext } from './usage.ts';
import { COMPACTING, WIND, forgetWind } from './wind.ts';
import { FILL, forgetFill } from './wind-run.ts';

// everything this mod keeps for one conversation, each through its owner; a new per-session key joins this list, or a
// /clear leaves it behind for good (marks did, FRM-400); the seat keys alone stay for a resume, till the start's prune
export async function forget($: EngineInterface, sid: string, isExit = false) {
    await leaveJoins($, sid);
    await dropState($, sid).catch(() => undefined);
    await forgetBandReads($, sid);
    await forgetAsks($, sid);
    await forgetWarm($, sid, isExit);
    await forgetReply($, sid, isExit);
    await forgetContext($, sid);
    await forgetModel($, sid);
    await forgetWind($, sid);
    await forgetFill($, sid);
}

// a killed session ends with no session.end, so `forget` never runs for it: past this age its keys go at a start, once a day.
// every key family built from a session's id is here (`../stash-session-keys.test.ts`), but `herdr-read:`, whose loss
// would replay dima's old presses into a session resumed after it
const GONE_DAYS = 7;
const SESSION_FAMILIES = [
    AUTO_WIND,
    BAND_PRESSED,
    BAND_READ,
    BAND_REFUSED,
    BOOT,
    COMPACTING,
    CONTEXT,
    DIALOG,
    FILL,
    HELD,
    HOT,
    JOIN_DONE,
    JOIN_OWED,
    JOIN_REACTIONS,
    JOIN_SENT,
    JOIN_TAKEN,
    KEPT,
    MODEL,
    WAKER,
    WAKER_CLAIM,
    WAKER_LIMIT,
    WAKER_RUNG,
    WAKER_TOLD,
    PARKED_PING,
    PARKED_WOKE,
    PREFIX,
    QUIET_HELD,
    REPLY,
    SEAT_SEEN,
    SEAT_TOLD,
    WIND,
] as const;
// dima's 🔥 and 🔋 off and his 🍃 press outlive their session, so a seat's default never turns them back on at a resume;
// a shift over an off keeps it as `was` (mods/set.ts withWaker)
type Off = { off?: boolean; was?: { off?: boolean } } | undefined;
const isKeptOff = (family: string, v: unknown) =>
    family === AUTO_WIND
        ? (v as { on?: boolean } | undefined)?.on === false
        : family === HOT
          ? (v as Off)?.off === true
          : family === WAKER &&
            ((v as Off)?.off === true || (v as Off)?.was?.off === true);
const JOIN_FAMILIES = [
    JOIN_DONE,
    JOIN_OWED,
    JOIN_REACTIONS,
    JOIN_SENT,
    JOIN_TAKEN,
] as const;
const PRUNED_AT = 'pruned-at';
const SESSION_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
async function pruneGone($: EngineInterface, now: number) {
    const last = await $.store.get(PRUNED_AT);
    if (typeof last === 'number' && now - last < 86_400_000) return;
    // the keys first, the registry last: a session that starts or resumes meanwhile is live by then
    const keys = await $.store.keys();
    const home = await homeDir($);
    const found = await $.process.run([
        'find',
        `${home}/.claude/projects`,
        '-maxdepth',
        '2',
        '-name',
        '*.jsonl',
        '-mtime',
        // `d`: a bare number rounds the age up to whole days
        `-${GONE_DAYS}d`,
    ]);
    const recent = found.stdout
        .split('\n')
        .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.jsonl'.length))
        .filter((sid) => SESSION_ID.test(sid));
    const rows = await registry($);
    const entries = (await $.fs.list(`${home}/.claude/sessions`)).filter((f) =>
        f.name.endsWith('.json'),
    );
    // a lookup that failed, found nobody or missed a torn registry file says nothing about who is gone
    if (found.exitCode !== 0 || !recent.length) return;
    if (!rows.length || rows.length < entries.length) return;
    const kept = new Set([
        await $.session.id(),
        ...recent,
        ...rows.map((r) => r.base.sid),
    ]);
    // a killed thread's unjoined rows go back to herdr before its join keys go, which name the rows already joined
    const handedBack = new Map<string, boolean>();
    for (const key of keys) {
        const family = SESSION_FAMILIES.find((f) => key.startsWith(f));
        if (!family) continue;
        const sid = key.slice(family.length);
        if (!SESSION_ID.test(sid) || kept.has(sid)) continue;
        if (isKeptOff(family, await $.store.get(key))) continue;
        if (JOIN_FAMILIES.some((f) => f === family)) {
            if (!handedBack.has(sid))
                handedBack.set(
                    sid,
                    home !== undefined &&
                        (await handBackJoins($, home, sid).catch(() => false)),
                );
            if (!handedBack.get(sid)) continue;
        }
        await $.store.delete(key);
    }
    await $.store.set(PRUNED_AT, now);
}

// an ended session's reply is dropped a day after it ended, a kept state and a successor link a week after their last save
export async function pruneEnded($: EngineInterface) {
    const now = await $.clock.now();
    await pruneKept($, now);
    await pruneSuccessors($, now);
    await pruneReplies($, now);
    await pruneGone($, now).catch(() => undefined);
}

// a /clear or a resume leaves the conversation behind; an exit keeps only its last reply
export async function endSession(
    $: EngineInterface,
    sid: string,
    isLeft: boolean,
) {
    await refreshThreads($);
    if (isLeft) {
        // the process outlives a /clear, so the next conversation is primed again: no session.start fires for it
        setPrimed(false);
        forgetTold();
        // the process goes on under a new id with no session.start: the next read takes it fresh
        endIdentity(sid);
        await forget($, sid);
    } else {
        // a quit keeps what the board drew, so the resumed session draws it again
        await keepState($).catch(() => undefined);
        await forget($, sid, true);
    }
}
