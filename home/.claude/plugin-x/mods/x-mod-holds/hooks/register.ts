import type { EngineInterface, Register } from 'claude-code';

// x-mod-holds: no two sessions write the same file. a session's first Edit or Write of a file holds it until the file
// is committed, the session ends or sits idle; another session's edit of it, or a Bash write to it, is refused and
// names the holder. a session's holds live in its holds file on the shelf, which x and x-mod-guard read.

const errorText = (err: unknown) =>
    err instanceof Error ? err.message : String(err);

// this session's claude process, so a rival can tell a dead holder from a live one
let proc: Proc | undefined;

// file is the real path in its own case, for git; landed once the edit went through
// editedAt: the holder's last edit past its first
type Hold = {
    at: number;
    editedAt?: number;
    file: string;
    top: string;
    landed?: boolean;
};
// follows: the old main's holds this edit takes over as it lands
type Claim = { deny?: string; key?: string; follows?: string[] };
type Holder = { pid?: number; start?: string; idleSince: number | null };
type Proc = { pid: number; start: string };

// a session's holds and holder in the store, from before FRM-571: read only to move them to its holds file
const HOLD = 'hold:';
const HOLDER = 'holder:';
const REFUSED = 'refused:';
// `pass:<sid>:<path>`: dima's tick let this session write a file another holds, until its next commit or its turn's end
const PASS = 'pass:';
// `passed:<holder sid>:<asking sid>:<path>`: the line the holder reads at its next prompt, written by the asking session
const PASSED = 'passed:';
// `spent:<sid>`: the ticks this session already opened a pass on, `<ask id>@<tick time>:<path>`
const SPENT = 'spent:';
const IDLE_MS = 30 * 60 * 1000;
const TICK_MS = 2 * 60 * 60 * 1000;
// dima's ticks, x-mod-stash's record that only his press writes
const STASH_TICKS = { key: 'ticks', plugin: 'x-mod-stash' } as const;

const passKey = (sid: string, path: string) => `${PASS}${sid}:${path}`;
const short = (sid: string) => sid.slice(0, 8);
const dirname = (file: string) => file.slice(0, file.lastIndexOf('/')) || '/';

// a session id carries no ':', so the first one after the prefix ends it
function parseHoldKey(key: string) {
    if (!key.startsWith(HOLD)) return null;
    const cut = key.indexOf(':', HOLD.length);
    return cut < 0
        ? null
        : { path: key.slice(cut + 1), sid: key.slice(HOLD.length, cut) };
}

// the key is lowercased on every platform: APFS is case-insensitive and the mod cannot ask which os it runs on
async function realPath($: EngineInterface, file: string) {
    const resolve = (p: string) =>
        $.fs.stat(p, { resolve: true }).then(
            (s) => s.realPath,
            () => undefined,
        );
    const direct = await resolve(file);
    if (direct) return { file: direct, key: direct.toLowerCase() };
    // a new file has no real path yet; its nearest existing folder does
    let dir = dirname(file);
    let real = await resolve(dir);
    while (!real && dir !== '/') {
        dir = dirname(dir);
        real = await resolve(dir);
    }
    const full = `${real ?? dir}${file.slice(dir.length)}`;
    return { file: full, key: full.toLowerCase() };
}

// twin proc-of — a copy lives in x-mod-stash; the twins lint keeps them equal
async function procOf($: EngineInterface): Promise<Proc | undefined> {
    const r = await $.process.run([
        'sh',
        '-c',
        'echo $PPID; ps -o lstart= -p $PPID',
    ]);
    const [pid, start] = r.stdout.split('\n').map((s) => s.trim());
    return r.exitCode === 0 && pid && start
        ? { pid: Number(pid), start }
        : undefined;
}
// twin end

// the working tree a path sits in, lowercased; '' outside git
async function topOf($: EngineInterface, cwd: string) {
    const r = await $.process
        .run(['git', 'rev-parse', '--show-toplevel'], { cwd })
        .catch(() => null);
    return r?.exitCode === 0 ? r.stdout.trim().toLowerCase() : '';
}

async function isClean($: EngineInterface, file: string) {
    const r = await $.process
        .run(['git', 'status', '--porcelain', '--', file], {
            cwd: dirname(file),
        })
        .catch(() => null);
    // the folder is gone, and the file with it
    if (!r) return true;
    if (r.exitCode === 0) return r.stdout.trim() === '';
    // outside a repo nothing can be committed, so nothing is held
    if (!/not a git repository/i.test(r.stderr))
        $.ui.log(`x-mod-holds: git status failed on ${file}, hold released`);
    return true;
}

// twin holder-gone — a copy lives in x-mod-guard; the twins lint keeps them equal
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

// twin write-whole — a copy lives in x-mod-stash; the twins lint keeps them equal
// whole or not at all: a reader never meets a half-written file
export async function writeWhole(
    $: EngineInterface,
    pid: number,
    path: string,
    text: string,
) {
    const cut = path.lastIndexOf('/');
    // the pid in the name: every session writes the second-wind store, and a shared temp would let one session's
    // rename move another's half-written file into place
    const temp = `${path.slice(0, cut)}/.${path.slice(cut + 1)}.${pid}.tmp`;
    await $.fs.write(temp, text);
    const r = await $.process.run(['mv', '-f', temp, path]);
    if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'mv failed');
}
// twin end

// twin serial — a copy lives in x-mod-stash; the twins lint keeps them equal
// one job at a time over a read-change-write that spans awaits: each waits for the one before, and a throw never stops
// the queue
export function serial() {
    let tail: Promise<unknown> = Promise.resolve();
    const locked = <T>(job: () => Promise<T>) => {
        const run = tail.then(job);
        tail = run.catch(() => undefined);
        return run;
    };
    const reset = () => {
        tail = Promise.resolve();
    };
    return Object.assign(locked, { reset });
}
// twin end

// `~/.claude/shelf/holds/<sid>.json`: a session's holder and its holds, their one home; x and x-mod-guard read them there.
// a session writes only its own file, so «the earliest claim wins» needs no lock between sessions; subagents fire these
// hooks under the session's id, so every change to its file waits its turn here
const shelfQueue = serial();

type HoldsFile = { holder: Holder | null; holds: Hold[] };

async function holdsDir($: EngineInterface) {
    return `${await $.env.get('HOME')}/.claude/shelf/holds`;
}

// a file that does not read or parse holds nothing
async function readHolds(
    $: EngineInterface,
    path: string,
): Promise<HoldsFile | undefined> {
    try {
        const f = JSON.parse(await $.fs.read(path)) as Partial<HoldsFile>;
        return {
            holder: isObject(f?.holder) ? (f.holder as Holder) : null,
            holds: (Array.isArray(f?.holds) ? f.holds : []).filter(isHold),
        };
    } catch {
        return undefined;
    }
}

// any session writes a holds file: an entry of another shape holds nothing, so one bad file never turns every hold off
const isObject = (v: unknown) => typeof v === 'object' && v !== null;
const isHold = (h: unknown): h is Hold =>
    isObject(h) &&
    typeof (h as Hold).file === 'string' &&
    typeof (h as Hold).at === 'number';

// every session's holds file, by session id
async function allHolds($: EngineInterface) {
    const dir = await holdsDir($);
    const files = new Map<string, HoldsFile>();
    for (const f of await $.fs.list(dir).catch(() => [])) {
        if (f.kind !== 'file' || !f.name.endsWith('.json')) continue;
        if (f.name.startsWith('.')) continue;
        const held = await readHolds($, `${dir}/${f.name}`);
        if (held) files.set(f.name.slice(0, -'.json'.length), held);
    }
    return files;
}

// this session's file changed in one step: read, change, written whole; a change that answers undefined removes it
function changeHolds<T>(
    $: EngineInterface,
    sid: string,
    change: (
        f: HoldsFile | undefined,
    ) => Promise<{ file: HoldsFile | undefined; out: T }>,
) {
    return shelfQueue(async () => {
        const path = `${await holdsDir($)}/${sid}.json`;
        const { file, out } = await change(await readHolds($, path));
        if (!file) await $.process.run(['rm', '-f', path]);
        else
            await writeWhole(
                $,
                proc?.pid ?? 0,
                path,
                `${JSON.stringify(file)}\n`,
            );
        return out;
    });
}

// a session that started on the old mod kept its holds in the store: they move to its file, once
async function moveFromStore($: EngineInterface, sid: string) {
    const keys = (await $.store.keys()).filter(
        (k) => parseHoldKey(k)?.sid === sid,
    );
    const holder = (await $.store.get(HOLDER + sid)) as Holder | undefined;
    if (!keys.length && !holder) return;
    const moved: Hold[] = [];
    for (const key of keys) {
        const hold = (await $.store.get(key)) as Hold | undefined;
        if (hold) moved.push(hold);
    }
    await changeHolds($, sid, async (f) => {
        const kept = f?.holds ?? [];
        const known = new Set(kept.map((h) => h.file.toLowerCase()));
        const holds = [
            ...kept,
            ...moved.filter((h) => !known.has(h.file.toLowerCase())),
        ];
        return {
            file: { holder: f?.holder ?? holder ?? null, holds },
            out: undefined,
        };
    });
    for (const key of keys) await $.store.delete(key);
    await $.store.delete(HOLDER + sid);
}

// a session that died or sat idle never removes its own file: any session's start does, and its store keys go with it
async function pruneHolds($: EngineInterface, self: string) {
    const now = await $.clock.now();
    const dir = await holdsDir($);
    for (const f of await $.fs.list(dir).catch(() => [])) {
        if (f.kind !== 'file' || !f.name.endsWith('.json')) continue;
        const sid = f.name.slice(0, -'.json'.length);
        if (sid === self || sid.startsWith('.')) continue;
        const held = await readHolds($, `${dir}/${f.name}`);
        if (!(await isGone($, held?.holder ?? undefined, now))) continue;
        await $.process.run(['rm', '-f', `${dir}/${f.name}`]);
        await dropAll($, sid);
    }
}

async function isReleased(
    $: EngineInterface,
    holder: Holder | null,
    hold: Hold,
    now: number,
) {
    if (await isGone($, holder ?? undefined, now)) return true;
    // a hold whose edit has not landed yet (a permission prompt open) is clean and still held
    return hold.landed === true && isClean($, hold.file);
}

async function claimsOn($: EngineInterface, path: string) {
    const claims: { sid: string; hold: Hold; holder: Holder | null }[] = [];
    for (const [sid, f] of await allHolds($))
        for (const hold of f.holds)
            if (hold.file.toLowerCase() === path)
                claims.push({ hold, holder: f.holder, sid });
    return claims;
}

function refusal(file: string, sid: string, hold: Hold, now: number) {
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
async function heldBy(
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
        await $.store.set(REFUSED + c.sid, { at: now, by: sid, path });
        return {
            deny: refusal(file, c.sid, c.hold, now),
            follows,
            holder: c.sid,
        };
    }
    return { follows };
}

// the new main's landed hold on the same file stands in for the old main's
async function isTakenOver(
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

// dima's tick on an ask quoting this file in one backtick span, live 2 h and not yet spent here, opens a pass: this
// session writes the file past the hold until its next commit or its turn's end, and the holder hears of it once
async function passOn(
    $: EngineInterface,
    sid: string,
    path: string,
    holder: string,
    now: number,
) {
    if (await $.store.get(passKey(sid, path))) return true;
    const { value: ticks = [] } = await $.state
        .get(STASH_TICKS)
        .catch(() => ({ value: [] }));
    const spent = ((await $.store.get(SPENT + sid)) ?? []) as string[];
    const home = await $.env.get('HOME').catch(() => undefined);
    for (const t of [...ticks].reverse()) {
        const use = `${t.id}@${t.at}:${path}`;
        if (now - t.at > TICK_MS || t.at > now || spent.includes(use)) continue;
        for (const quoted of t.targets) {
            const target = quoted.trim().replace(/^~(?=\/)/, home ?? '~');
            if (!target.startsWith('/')) continue;
            if ((await realPath($, target)).key !== path) continue;
            const live = spent.filter(
                (s) => now - Number(s.split('@')[1]?.split(':')[0]) <= TICK_MS,
            );
            await $.store.set(SPENT + sid, [...live, use]);
            await $.store.set(passKey(sid, path), { at: now, tick: t.id });
            await $.store.set(`${PASSED}${holder}:${sid}:${path}`, {
                at: now,
                by: sid,
                file: target,
            });
            return true;
        }
    }
    return false;
}

async function dropPasses($: EngineInterface, sid: string) {
    for (const key of await $.store.keys())
        if (key.startsWith(`${PASS}${sid}:`)) await $.store.delete(key);
}

// the one line a holder reads when dima let another session write a file it holds
async function passedNotes($: EngineInterface) {
    const sid = await $.session.id();
    const notes: string[] = [];
    for (const key of await $.store.keys()) {
        if (!key.startsWith(`${PASSED}${sid}:`)) continue;
        const p = (await $.store.get(key)) as
            | { by: string; file: string }
            | undefined;
        await $.store.delete(key);
        if (p)
            notes.push(
                `x-mod-holds: dima's tick let session ${short(p.by)} write ${p.file} past your hold, until its next commit or its turn's end; your hold stays for every other session.`,
            );
    }
    return notes;
}

// a deny when another session holds the file; the path when this call took or keeps a hold
async function claim(
    $: EngineInterface,
    file: string,
    proc: Proc | undefined,
): Promise<Claim> {
    const sid = await $.session.id();
    const { key: path, file: real } = await realPath($, file);
    const now = await $.clock.now();
    const held = await heldBy($, sid, file, path, now);
    // a pass takes no hold of its own: the file stays the holder's for every other session
    if (held.holder !== undefined)
        return (await passOn($, sid, path, held.holder, now))
            ? {}
            : { deny: held.deny };
    const { follows } = held;
    const top = await topOf($, dirname(real));
    const isNew = await changeHolds($, sid, async (f) => {
        // the edit that goes through lands a hold a failed one left unlanded, and stamps a landed one
        if (f?.holds.some((h) => h.file.toLowerCase() === path))
            return { file: f, out: false };
        return {
            file: {
                holder: withProc(f?.holder, proc),
                holds: [...(f?.holds ?? []), { at: now, file: real, top }],
            },
            out: true,
        };
    });
    if (!isNew) return { key: path };
    // no compare-and-set: a rival that wrote meanwhile refuses this claim; a true tie refuses both, the next try settles it
    const claims = await claimsOn($, path);
    for (const rival of claims) {
        if (rival.sid === sid || follows.includes(rival.sid)) continue;
        if (await isReleased($, rival.holder, rival.hold, now)) continue;
        if (await isTakenOver($, rival, claims)) continue;
        await dropHold($, sid, path);
        return { deny: refusal(file, rival.sid, rival.hold, now) };
    }
    return { key: path };
}

async function dropHold($: EngineInterface, sid: string, path: string) {
    await changeHolds($, sid, async (f) => ({
        file: f && {
            ...f,
            holds: f.holds.filter((h) => h.file.toLowerCase() !== path),
        },
        out: undefined,
    }));
}

async function dropUnlanded($: EngineInterface, path: string) {
    const sid = await $.session.id();
    await changeHolds($, sid, async (f) => ({
        file: f && {
            ...f,
            holds: f.holds.filter(
                (h) => h.landed || h.file.toLowerCase() !== path,
            ),
        },
        out: undefined,
    }));
}

async function land($: EngineInterface, path: string) {
    const sid = await $.session.id();
    const at = await $.clock.now();
    await changeHolds($, sid, async (f) => ({
        file: f && {
            ...f,
            holds: f.holds.map((h) =>
                h.file.toLowerCase() !== path
                    ? h
                    : h.landed
                      ? { ...h, editedAt: at }
                      : { ...h, landed: true },
            ),
        },
        out: undefined,
    }));
}

// a new turn: no longer idle. back past the idle window, its holds were released meanwhile, so it takes back only the files
// no other session holds now: two sessions never lock each other out (FRM-703 H4)
async function markBusy($: EngineInterface) {
    const sid = await $.session.id();
    const now = await $.clock.now();
    const back = await changeHolds($, sid, async (f) => {
        if (!f) return { file: f, out: undefined };
        const idleSince = f.holder?.idleSince;
        const isBack = idleSince != null && now - idleSince >= IDLE_MS;
        const holds: Hold[] = [];
        for (const h of f.holds)
            if (!isBack || !(await isHeldElsewhere($, sid, h, now)))
                holds.push(h);
        return {
            file: {
                holder: { ...withProc(f.holder, proc), idleSince: null },
                holds,
            },
            out: isBack ? holds : undefined,
        };
    });
    // a rival may have claimed a file between the read above and this write: read again, and the rival keeps it
    for (const h of back ?? [])
        if (await isHeldElsewhere($, sid, h, now))
            await dropHold($, sid, h.file.toLowerCase());
}
async function isHeldElsewhere(
    $: EngineInterface,
    sid: string,
    hold: Hold,
    now: number,
) {
    for (const rival of await claimsOn($, hold.file.toLowerCase()))
        if (
            rival.sid !== sid &&
            !(await isReleased($, rival.holder, rival.hold, now))
        )
            return true;
    return false;
}
// a holder carries the session's pid once it is known, so a session that dies mid-turn releases by its dead pid
const withProc = (holder: Holder | null | undefined, p: Proc | undefined) => ({
    ...holder,
    ...p,
    idleSince: holder?.idleSince ?? null,
});

// drop this session's holds whose files are clean again; answers how many are left
async function releaseClean($: EngineInterface, sid: string) {
    return changeHolds($, sid, async (f) => {
        if (!f) return { file: f, out: 0 };
        const holds: Hold[] = [];
        for (const h of f.holds) if (!(await isClean($, h.file))) holds.push(h);
        return { file: { ...f, holds }, out: holds.length };
    });
}

// a commit run through the shell, `git commit` (past git's own `-C <dir>`, `-c <k=v>` and `--flags`) or `x lane commit`
const COMMIT =
    /\b(?:git(?:\s+(?:-[Cc]\s+\S+|--[a-z][a-z-]*(?:=\S+)?))*|x\s+lane)\s+commit\b/;

// a turn ended: start the idle clock, or with nothing left held, the session holds nothing and its file goes
async function settle($: EngineInterface) {
    const sid = await $.session.id();
    await dropPasses($, sid);
    const now = await $.clock.now();
    // one step: a subagent's edit queued between a release and the idle stamp would be lost with the file
    const left = await changeHolds($, sid, async (f) => {
        const holds: Hold[] = [];
        for (const h of f?.holds ?? [])
            if (!(await isClean($, h.file))) holds.push(h);
        return {
            file:
                f && holds.length
                    ? {
                          holder: f.holder && { ...f.holder, idleSince: now },
                          holds,
                      }
                    : undefined,
            out: holds.length,
        };
    });
    if (!left) await $.store.delete(REFUSED + sid);
}

// a session's keys in this store; its holds file is its own to remove, or a start's prune
async function dropAll($: EngineInterface, sid: string) {
    for (const key of await $.store.keys())
        if (
            parseHoldKey(key)?.sid === sid ||
            key.startsWith(`${PASS}${sid}:`) ||
            key.startsWith(`${PASSED}${sid}:`)
        )
            await $.store.delete(key);
    await $.store.delete(HOLDER + sid);
    await $.store.delete(REFUSED + sid);
    await $.store.delete(SPENT + sid);
}

async function dropFile($: EngineInterface, sid: string) {
    await changeHolds($, sid, async () => ({
        file: undefined,
        out: undefined,
    }));
}

// fail-open: a store, file or git error lets the edit through, with a line in the transcript
// the tool input is the model's: a path that is not a string is not guarded
async function guard($: EngineInterface, file: unknown): Promise<Claim> {
    if (typeof file !== 'string') return {};
    try {
        // a hot reload can run this hook before its session.start
        proc ??= await procOf($).catch(() => undefined);
        return await claim($, file, proc);
    } catch (err) {
        $.ui.log(
            `x-mod-holds: ${errorText(err)}; the edit went through unguarded`,
        );
        return {};
    }
}

export const register: Register = (on) => {
    on('session.start', async ($, e, next) => {
        proc = await procOf($).catch(() => {
            $.ui.log(
                'x-mod-holds: no pid for this session, a dead holder releases only by idle',
            );
            return undefined;
        });
        const sid = await $.session.id().catch(() => undefined);
        if (sid) {
            await moveFromStore($, sid).catch(() =>
                $.ui.log("x-mod-holds: could not move this session's holds"),
            );
            await pruneHolds($, sid).catch(() => undefined);
        }
        return next(e);
    });

    // a new turn: this session is no longer idle, so its holds keep
    on('prompt.submit', async ($, e, next) => {
        await markBusy($).catch(() => undefined);
        const notes = await passedNotes($).catch(() => [] as string[]);
        const sent = await next(e);
        return !notes.length || sent.drop !== undefined
            ? sent
            : { ...sent, context: [...(sent.context ?? []), ...notes] };
    });

    on('turn.complete', async ($, e, next) => {
        const r = await next(e);
        // a subagent's turn ending is not the session going idle
        if (e.agentId) return r;
        await settle($).catch(() =>
            $.ui.log("x-mod-holds: could not settle this turn's holds"),
        );
        return r;
    });

    on('session.end', async ($, e, next) => {
        await dropAll($, e.sessionId).catch(() => undefined);
        await dropFile($, e.sessionId).catch(() => undefined);
        return next(e);
    });

    // `/clear` and `/resume` leave the conversation: its holds go now
    on('command.run', async ($, e, next) => {
        if (e.command !== 'clear' && e.command !== 'resume') return next(e);
        const left = await $.session.id().catch(() => undefined);
        const r = await next(e);
        if (!left) return r;
        await dropAll($, left).catch(() => undefined);
        await dropFile($, left).catch(() => undefined);
        return r;
    });

    on(
        'tool.call',
        { tool: /^(Edit|Write|NotebookEdit)$/ },
        async ($, e, next) => {
            const g = await guard(
                $,
                'notebook_path' in e
                    ? e.notebook_path
                    : 'file_path' in e
                      ? e.file_path
                      : undefined,
            );
            if (g.deny) return { deny: g.deny };
            const r = await next(e);
            // a hook beneath refused the edit or the tool errored: no write came, so the hold this call took would only
            // block a rival, unlanded and never released, until its holder idles 30 min
            if (g.key && (r.deny !== undefined || r.isError))
                await dropUnlanded($, g.key).catch(() => undefined);
            else if (g.key) await land($, g.key).catch(() => undefined);
            return r;
        },
    );

    // a commit made through Bash releases its clean files now, not at the turn's end
    on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
        const command = 'command' in e ? e.command : undefined;
        const r = await next(e);
        if (typeof command === 'string' && COMMIT.test(command)) {
            const sid = await $.session.id();
            await dropPasses($, sid).catch(() => undefined);
            await releaseClean($, sid).catch(() =>
                $.ui.log('x-mod-holds: could not release after a commit'),
            );
        }
        return r;
    });
};
