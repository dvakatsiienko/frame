import type { EngineInterface, Register } from 'claude-code';

// x-mod-holds: no two sessions write the same file. a session's first Edit or Write of a file holds it until the file
// is committed, the session ends or sits idle; another session's edit of it, or a Bash write to it, is refused and
// names the holder. x-mod-guard refuses a Bash write to a held file from this store.

const errorText = (err: unknown) =>
    err instanceof Error ? err.message : String(err);

// this session's claude process, so a rival can tell a dead holder from a live one
let proc: Proc | undefined;

// holds: a session's first edit of a file holds it; another session's edit of it is refused.
// $.store has no compare-and-set, so each session writes only its own keys and the earliest claim wins.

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

const HOLD = 'hold:';
const HOLDER = 'holder:';
const REFUSED = 'refused:';
// `pass:<sid>:<path>`: dima's tick let this session write a file another holds, until its next commit or its turn's end;
// x-mod-guard reads it from this store file for a Bash write
const PASS = 'pass:';
// `passed:<holder sid>:<asking sid>:<path>`: the line the holder reads at its next prompt, written by the asking session
const PASSED = 'passed:';
// `spent:<sid>`: the ticks this session already opened a pass on, `<ask id>@<tick time>:<path>`
const SPENT = 'spent:';
const IDLE_MS = 30 * 60 * 1000;
const TICK_MS = 2 * 60 * 60 * 1000;
// dima's ticks, x-mod-stash's record that only his press writes
const STASH_TICKS = { key: 'ticks', plugin: 'x-mod-stash' } as const;

const holdKey = (sid: string, path: string) => `${HOLD}${sid}:${path}`;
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

// `~/.claude/shelf/holds/<sid>.json`: a session's holder and holds, the file x and x-mod-guard read; a session writes
// only its own. subagents fire these hooks under the session's id, so every write of it waits its turn here
const shelfQueue = serial();

async function holdsDir($: EngineInterface) {
    return `${await $.env.get('HOME')}/.claude/shelf/holds`;
}

// the session's file rewritten whole from its keys; a session holding nothing has none
function keepShelf($: EngineInterface, sid: string) {
    return shelfQueue(() => writeShelf($, sid)).catch(() =>
        $.ui.log(
            `x-mod-holds: could not write the holds file of ${short(sid)}`,
        ),
    );
}

async function writeShelf($: EngineInterface, sid: string) {
    const path = `${await holdsDir($)}/${sid}.json`;
    const holder = (await $.store.get(HOLDER + sid)) as Holder | undefined;
    const holds: Hold[] = [];
    for (const key of await $.store.keys()) {
        if (parseHoldKey(key)?.sid !== sid) continue;
        const hold = (await $.store.get(key)) as Hold | undefined;
        if (hold) holds.push(hold);
    }
    if (!holder && !holds.length) {
        await $.process.run(['rm', '-f', path]);
        return;
    }
    const body = { holder: holder ?? null, holds };
    await writeWhole($, proc?.pid ?? 0, path, `${JSON.stringify(body)}\n`);
}

// a session that died or sat idle never removes its own file: any session's start does
async function pruneShelf($: EngineInterface, self: string) {
    const dir = await holdsDir($);
    const now = await $.clock.now();
    for (const f of await $.fs.list(dir).catch(() => [])) {
        if (f.kind !== 'file' || !f.name.endsWith('.json')) continue;
        if (f.name === `${self}.json`) continue;
        const raw = await $.fs.read(`${dir}/${f.name}`).catch(() => '');
        let holder: Holder | undefined;
        try {
            holder = (JSON.parse(raw) as { holder?: Holder }).holder;
        } catch {}
        if (await isGone($, holder ?? undefined, now))
            await $.process.run(['rm', '-f', `${dir}/${f.name}`]);
    }
}

async function isReleased(
    $: EngineInterface,
    sid: string,
    hold: Hold,
    now: number,
) {
    const holder = (await $.store.get(HOLDER + sid)) as Holder | undefined;
    if (await isGone($, holder, now)) return true;
    // a hold whose edit has not landed yet (a permission prompt open) is clean and still held
    return hold.landed === true && isClean($, hold.file);
}

// a holder that crashed or went idle never settles its own keys
async function sweep($: EngineInterface, self: string) {
    const now = await $.clock.now();
    for (const key of await $.store.keys()) {
        if (!key.startsWith(HOLDER) || key === HOLDER + self) continue;
        const holder = (await $.store.get(key)) as Holder | undefined;
        if (await isGone($, holder, now))
            await dropAll($, key.slice(HOLDER.length));
    }
}

async function claimsOn($: EngineInterface, path: string) {
    const claims: { sid: string; key: string; hold: Hold }[] = [];
    for (const key of await $.store.keys()) {
        const parsed = parseHoldKey(key);
        if (parsed?.path !== path) continue;
        const hold = (await $.store.get(key)) as Hold | undefined;
        if (hold) claims.push({ hold, key, sid: parsed.sid });
    }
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

// the refusal when another live session holds the path; a released hold is cleared on the way, one that follows the seat only
// as this session's edit lands: until then it still keeps every other session out
async function heldBy(
    $: EngineInterface,
    sid: string,
    file: string,
    path: string,
    now: number,
) {
    const follows: string[] = [];
    for (const c of await claimsOn($, path)) {
        if (c.sid === sid) continue;
        if (await isReleased($, c.sid, c.hold, now)) {
            await $.store.delete(c.key);
            continue;
        }
        if (await followsSeat($, sid, c.sid, c.hold)) {
            follows.push(c.key);
            continue;
        }
        await $.store.set(REFUSED + c.sid, { at: now, by: sid, path });
        return {
            deny: refusal(file, c.sid, c.hold, now),
            follows,
            holder: c.sid,
        };
    }
    return { follows };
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

// a deny when another session holds the file; the key when this call took a new hold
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
    const mine = holdKey(sid, path);
    const own = (await $.store.get(mine)) as Hold | undefined;
    // the edit that goes through lands a hold a failed one left unlanded, and stamps a landed one
    if (own) return { follows, key: mine };
    // the holder first: a rival reading the hold without it would take it for released
    if (!(await $.store.get(HOLDER + sid)))
        await $.store.set(HOLDER + sid, { ...proc, idleSince: null });
    await $.store.set(mine, {
        at: now,
        file: real,
        top: await topOf($, dirname(real)),
    });
    // no compare-and-set: a rival that wrote meanwhile refuses this claim; a true tie refuses both, the next try settles it
    const rival = (await claimsOn($, path)).find(
        (c) => c.sid !== sid && !follows.includes(c.key),
    );
    if (!rival) return { follows, key: mine };
    await $.store.delete(mine);
    return { deny: refusal(file, rival.sid, rival.hold, now) };
}

async function dropUnlanded($: EngineInterface, key: string) {
    const hold = (await $.store.get(key)) as Hold | undefined;
    if (hold && !hold.landed) await $.store.delete(key);
}

async function land($: EngineInterface, key: string, follows: string[]) {
    const hold = (await $.store.get(key)) as Hold | undefined;
    if (!hold) return;
    await $.store.set(
        key,
        hold.landed
            ? { ...hold, editedAt: await $.clock.now() }
            : { ...hold, landed: true },
    );
    for (const old of follows) await $.store.delete(old);
}

async function markBusy($: EngineInterface) {
    const sid = await $.session.id();
    const holder = (await $.store.get(HOLDER + sid)) as Holder | undefined;
    if (holder?.idleSince == null) return;
    await $.store.set(HOLDER + sid, { ...holder, idleSince: null });
    await keepShelf($, sid);
}

// drop this session's holds whose files are clean again; answers how many are left
async function releaseClean($: EngineInterface, sid: string) {
    let left = 0;
    for (const key of await $.store.keys()) {
        if (parseHoldKey(key)?.sid !== sid) continue;
        const hold = (await $.store.get(key)) as Hold | undefined;
        if (!hold || (await isClean($, hold.file))) await $.store.delete(key);
        else left++;
    }
    return left;
}

// a commit run through the shell, `git commit` (past git's own `-C <dir>`, `-c <k=v>` and `--flags`) or `x lane commit`
const COMMIT =
    /\b(?:git(?:\s+(?:-[Cc]\s+\S+|--[a-z][a-z-]*(?:=\S+)?))*|x\s+lane)\s+commit\b/;

// a turn ended: start the idle clock and drop the holds whose files are clean again
async function settle($: EngineInterface) {
    const sid = await $.session.id();
    await dropPasses($, sid);
    await sweep($, sid);
    const holder = (await $.store.get(HOLDER + sid)) as Holder | undefined;
    if (!holder) return;
    if (await releaseClean($, sid))
        await $.store.set(HOLDER + sid, {
            ...holder,
            idleSince: await $.clock.now(),
        });
    else {
        await $.store.delete(HOLDER + sid);
        await $.store.delete(REFUSED + sid);
    }
    await keepShelf($, sid);
}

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

// fail-open: a store or git error lets the edit through, with a line in the transcript
// the tool input is the model's: a path that is not a string is not guarded
async function guard($: EngineInterface, file: unknown): Promise<Claim> {
    if (typeof file !== 'string') return {};
    try {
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
        if (sid) await pruneShelf($, sid).catch(() => undefined);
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
        await keepShelf($, e.sessionId);
        return next(e);
    });

    // `/clear` and `/resume` leave the conversation: its holds go now
    on('command.run', async ($, e, next) => {
        if (e.command !== 'clear' && e.command !== 'resume') return next(e);
        const left = await $.session.id().catch(() => undefined);
        const r = await next(e);
        if (!left) return r;
        await dropAll($, left).catch(() => undefined);
        await keepShelf($, left);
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
            else if (g.key)
                await land($, g.key, g.follows ?? []).catch(() => undefined);
            if (g.key) await keepShelf($, await $.session.id());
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
            await keepShelf($, sid);
        }
        return r;
    });
};
