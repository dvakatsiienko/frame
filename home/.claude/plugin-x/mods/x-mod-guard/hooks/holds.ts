import type { EngineInterface } from 'claude-code';

import type { Context } from './rules/command.ts';
import { stashSweep, stashSweeps } from './rules/floor.ts';

// x-mod-holds writes each session's holder and holds to its holds file on the shelf, `holds/<sid>.json`; a whole-tree stash
// over a file another live session holds is refused here, by the one Bash parser. the release checks are holds' own: a holder
// idle 30 min, a dead pid, a landed hold clean in git. an unreadable file holds nothing
const IDLE_MS = 30 * 60 * 1000;
type Hold = { at: number; file: string; landed?: boolean; top?: string };
type Holder = { pid?: number; start?: string; idleSince: number | null };
type HoldsFile = { holder?: Holder | null; holds?: Hold[] };

// twin holder-gone — a copy lives in x-mod-holds; the twins lint keeps them equal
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
// twin end

// the holds another live session keeps, read from its holds file
async function liveHolds($: EngineInterface, ctx: Context) {
    const sessions = await holdsFiles($, `${ctx.home}/.claude/shelf/holds`);
    await storeHolds($, `${ctx.home}/.claude/plugins/store`, sessions);
    const sid = await $.session.id();
    const now = await $.clock.now();
    const live: { hold: Hold; holder: string }[] = [];
    for (const [holder, f] of sessions) {
        if (holder === sid) continue;
        for (const hold of f.holds ?? [])
            if (!(await isReleased($, f.holder ?? undefined, hold, now)))
                live.push({ hold, holder });
    }
    return live;
}

// every `<sid>.json` of the holds dir, by session id; one that does not read or parse holds nothing
async function holdsFiles($: EngineInterface, dir: string) {
    const sessions = new Map<string, HoldsFile>();
    for (const f of await $.fs.list(dir).catch(() => [])) {
        if (!f.name.endsWith('.json') || f.name.startsWith('.')) continue;
        let file: HoldsFile = {};
        try {
            const raw = JSON.parse(await $.fs.read(`${dir}/${f.name}`)) as {
                holder?: unknown;
                holds?: unknown;
            } | null;
            file = {
                holder: isObject(raw?.holder) ? (raw?.holder as Holder) : null,
                holds: (Array.isArray(raw?.holds) ? raw.holds : []).filter(
                    isHold,
                ),
            };
        } catch {}
        sessions.set(f.name.slice(0, -'.json'.length), file);
    }
    return sessions;
}

// any session writes a holds file: an entry of another shape holds nothing, so one bad file never lets every stash through
const isObject = (v: unknown) => typeof v === 'object' && v !== null;
const isHold = (h: unknown): h is Hold =>
    isObject(h) &&
    typeof (h as Hold).file === 'string' &&
    typeof (h as Hold).at === 'number';

// until: the release after FRM-571. a session that started on the old x-mod-holds keeps its holds in that mod's store until
// its turn ends and the mod reloads: a session with no holds file is read from the store's `hold:<sid>:` keys, one with a
// file never
const STORE_FILE = /^x-mod-holds_.*\.json$/;
async function storeHolds(
    $: EngineInterface,
    dir: string,
    sessions: Map<string, HoldsFile>,
) {
    const store: Record<string, unknown> = {};
    for (const f of await $.fs.list(dir).catch(() => [])) {
        if (!STORE_FILE.test(f.name)) continue;
        try {
            Object.assign(
                store,
                JSON.parse(await $.fs.read(`${dir}/${f.name}`)),
            );
        } catch {}
    }
    const old = new Map<string, HoldsFile>();
    for (const [key, value] of Object.entries(store)) {
        const cut = key.indexOf(':', 'hold:'.length);
        if (!key.startsWith('hold:') || cut < 0) continue;
        const sid = key.slice('hold:'.length, cut);
        if (sessions.has(sid)) continue;
        const f = old.get(sid) ?? {
            holder: store[`holder:${sid}`] as Holder | undefined,
            holds: [],
        };
        f.holds?.push(value as Hold);
        old.set(sid, f);
    }
    for (const [sid, f] of old) sessions.set(sid, f);
}

// a whole-tree stash in a repo where another live session holds a file sweeps that file too
export async function stashOver(
    $: EngineInterface,
    command: string,
    cwd: string,
    ctx: Context,
) {
    const dirs = stashSweeps(command, cwd, ctx);
    if (!dirs.length) return undefined;
    const live = await liveHolds($, ctx);
    for (const dir of dirs) {
        const found = live.find(
            ({ hold }) =>
                hold.top !== undefined &&
                (dir === hold.top || dir.startsWith(`${hold.top}/`)),
        );
        if (found) return stashSweep(dir, found.hold.file, found.holder);
    }
    return undefined;
}

async function isReleased(
    $: EngineInterface,
    holder: Holder | undefined,
    hold: Hold,
    now: number,
) {
    if (await isGone($, holder, now)) return true;
    if (!hold.landed) return false;
    const git = await $.process
        .run(['git', 'status', '--porcelain', '--', hold.file], {
            cwd: hold.file.slice(0, hold.file.lastIndexOf('/')) || '/',
        })
        .catch(() => null);
    return git?.exitCode !== 0 || git.stdout.trim() === '';
}
