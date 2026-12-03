// 🔒 whether a hold still stands: its holder gone, idle or released, the seat it follows, the refusal it names

import type { EngineInterface } from 'claude-code';

import {
    type Hold,
    type Holder,
    IDLE_MS,
    allHolds,
    dropAll,
    holdsDir,
    readHolds,
} from './holds-file.ts';
import { isClean, short } from './paths.ts';

// a holder that ended, went idle or died holds nothing
async function isGone(
    $: EngineInterface,
    holder: Holder | undefined,
    now: number,
) {
    if (!holder) return true;
    if (holder.idleSince !== null && now - holder.idleSince >= IDLE_MS)
        return true;
    if (holder.pid && holder.start) {
        const ps = await $.process.run([
            'ps',
            '-o',
            'lstart=',
            '-p',
            String(holder.pid),
        ]);
        // a reused pid starts at another time
        if (ps.stdout.trim() !== holder.start) return true;
    }
    return false;
}

// a session that died or sat idle never removes its own file: any session's start does, and its store keys go with it
export async function pruneHolds($: EngineInterface, self: string) {
    const now = await $.clock.now();
    const dir = await holdsDir($);
    for (const f of await $.fs.list(dir).catch(() => [])) {
        if (f.kind !== 'file') continue;
        // a writer that died between its write and its move leaves `.<sid>.json.<pid>.tmp` (holds-file.ts writeWhole)
        const writer = /^\..+\.(\d+)\.tmp$/.exec(f.name)?.[1];
        if (writer) {
            const ps = await $.process.run(['ps', '-o', 'pid=', '-p', writer]);
            if (!ps.stdout.trim())
                await $.process.run(['rm', '-f', `${dir}/${f.name}`]);
            continue;
        }
        if (!f.name.endsWith('.json')) continue;
        const sid = f.name.slice(0, -'.json'.length);
        if (sid === self || sid.startsWith('.')) continue;
        const held = await readHolds($, `${dir}/${f.name}`);
        if (!(await isGone($, held?.holder ?? undefined, now))) continue;
        await $.process.run(['rm', '-f', `${dir}/${f.name}`]);
        await dropAll($, sid);
    }
}

export async function isReleased(
    $: EngineInterface,
    holder: Holder | null,
    hold: Hold,
    now: number,
) {
    if (await isGone($, holder ?? undefined, now)) return true;
    // a hold whose edit has not landed yet (a permission prompt open) is clean and still held
    return hold.landed === true && isClean($, hold.file);
}

export async function claimsOn($: EngineInterface, path: string) {
    const claims: { sid: string; hold: Hold; holder: Holder | null }[] = [];
    for (const [sid, f] of await allHolds($))
        for (const hold of f.holds)
            if (hold.file.toLowerCase() === path)
                claims.push({ hold, holder: f.holder, sid });
    return claims;
}

export function refusal(file: string, sid: string, hold: Hold, now: number) {
    const mins = Math.round((now - hold.at) / 60000);
    return `x-mod-holds: ${file} is held by session ${short(sid)}, which took it ${mins} min ago. wait, or ask it to commit the file.`;
}

// the main seat moved to this session from the holder, after its last edit of the file: the hold follows the seat, never one
// in a worktree, where a wing goes on editing (FRM-596). x writes both fields
// on the record it makes coordinator; a store that does not read keeps every hold
async function followsSeat(
    $: EngineInterface,
    sid: string,
    holder: string,
    hold: Hold,
) {
    const home = await $.env.get('HOME').catch(() => undefined);
    const raw = await $.fs
        .read(`${home}/.claude/shelf/threads.json`)
        .catch(() => '');
    try {
        const { threads } = JSON.parse(raw) as {
            threads: {
                role?: unknown;
                seatTakenAt?: unknown;
                seatTakenFrom?: unknown;
                sessionId?: unknown;
            }[];
        };
        const own = threads.find((t) => t.sessionId === sid);
        return (
            own?.role === 'coordinator' &&
            own.seatTakenFrom === holder &&
            typeof own.seatTakenAt === 'number' &&
            (hold.editedAt ?? hold.at) < own.seatTakenAt &&
            !hold.top.includes('/.claude/worktrees/')
        );
    } catch {
        return false;
    }
}

// the refusal when another live session holds the path. a released hold is passed over, never rewritten: it stays in its
// holder's file until that session settles it. a hold that follows the seat opens only to the new main; once the new main's
// own edit of the file landed, it takes the old main's place for every other session
export async function heldBy(
    $: EngineInterface,
    sid: string,
    file: string,
    path: string,
    now: number,
) {
    const follows: string[] = [];
    const claims = await claimsOn($, path);
    for (const c of claims) {
        if (c.sid === sid) continue;
        if (await isReleased($, c.holder, c.hold, now)) continue;
        if (await followsSeat($, sid, c.sid, c.hold)) {
            follows.push(c.sid);
            continue;
        }
        if (await isTakenOver($, c, claims)) continue;
        return {
            deny: refusal(file, c.sid, c.hold, now),
            follows,
            holder: c.sid,
        };
    }
    return { follows };
}

// the new main's landed hold on the same file stands in for the old main's
export async function isTakenOver(
    $: EngineInterface,
    c: { sid: string; hold: Hold },
    claims: { sid: string; hold: Hold }[],
) {
    for (const d of claims)
        if (
            d.sid !== c.sid &&
            d.hold.landed === true &&
            (await followsSeat($, d.sid, c.sid, c.hold))
        )
            return true;
    return false;
}
