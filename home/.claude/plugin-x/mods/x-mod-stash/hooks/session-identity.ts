import type { EngineInterface } from 'claude-code';

import { tickForget, tickRead } from './tick-reads.ts';
import { KEPT_MS, basename, errorText, resetObject } from './util.ts';

// who this session is: its id across a /clear, its project and label, its claude process, and its thread record as x
// wrote it; one owner, read through `identity`, changed only by the events below
type Proc = { pid: number; start: string };
type Identity = {
    // the id a /clear left, until the next load reads the new one and writes the successor
    clearedFrom?: string;
    // the id the last /clear left, until what was held under it moved: a message held there is still this thread's
    heldFrom?: string;
    label: string;
    proc?: Proc;
    // the dir the session started in: its project, whose .claude settings the threshold input writes
    projectDir?: string;
    selfId?: string;
};
const loaded = (): Identity => ({
    clearedFrom: undefined,
    heldFrom: undefined,
    label: 'session',
    proc: undefined,
    projectDir: undefined,
    selfId: undefined,
});
const state = loaded();
export const identity: Readonly<Identity> = state;

// the repo root, not the cwd: a cd in the shell must not rename the thread; a hot reload's start carries the shell's
// cwd, which follows a `cd`, so the root stays the project's
export async function startIdentity($: EngineInterface, cwd: string) {
    state.selfId = await $.session.id();
    state.projectDir = await $.session.root().catch(() => cwd);
    const top = (await $.session.repo())?.root ?? cwd;
    state.label = basename(top);
    state.proc = await procOf($).catch(() => {
        $.ui.log(
            'x-mod-stash: no pid for this session, so its row reads no registry name',
        );
        return undefined;
    });
}

// after a /clear the process goes on under a new id, and no session.start fires
export async function refreshSelfId($: EngineInterface) {
    state.selfId = await $.session.id().catch(() => state.selfId);
}

// the id a /clear left, once the next id is read: its successor is written, then continueFromCleared
export const clearedNow = () =>
    state.clearedFrom && state.selfId && state.selfId !== state.clearedFrom
        ? state.clearedFrom
        : undefined;

export function continueFromCleared() {
    state.clearedFrom = undefined;
}

// the process goes on under a new id with no session.start: the next read takes it fresh
export function endIdentity(sessionId: string) {
    state.selfId = undefined;
    state.clearedFrom = sessionId;
    state.heldFrom = sessionId;
}

// what the id a /clear left held is under the new one: the old id is another conversation's again
export function heldMoved() {
    state.heldFrom = undefined;
}

// this session's id as session.start read it, else asked now; undefined when the engine cannot say
export async function currentId($: EngineInterface) {
    return state.selfId ?? (await $.session.id().catch(() => undefined));
}

// main clio by her record, so a handoff's new clio keeps the lanes once summon records her, and no name grants them
export async function isLaneOwner($: EngineInterface) {
    return (await selfRecord($))?.role === MAIN_ROLE;
}

// the two that resume the fleet at a window's reset, each her own part of it (FRM-765)
export const isWatchSeat = (role: string | undefined) =>
    role === MAIN_ROLE || role === TILDE_ROLE;

// the name ListAgents shows lives in the session registry, keyed by the claude process id
// this session's process, resolved at its first read: a hook can run before a reloaded module's session.start, where
// a module variable is still unset (clio's glide was refused after a /reload-plugins, 2026-10-12 20:05)
export async function procNow($: EngineInterface) {
    state.proc ??= await procOf($).catch(() => undefined);
    return state.proc;
}

// this session's own registry entry, `~/.claude/sessions/<pid>.json`
export async function selfEntry(
    $: EngineInterface,
): Promise<{ kind?: unknown; name?: unknown } | undefined> {
    const pid = (await procNow($))?.pid;
    if (!pid) return undefined;
    const home = await homeDir($);
    const raw = await $.fs
        .read(`${home}/.claude/sessions/${pid}.json`)
        .catch(() => undefined);
    if (!raw) return undefined;
    try {
        return JSON.parse(raw);
    } catch {
        return undefined;
    }
}

export async function isBgSelf($: EngineInterface) {
    return (await selfEntry($))?.kind === 'bg';
}

export async function sessionName($: EngineInterface) {
    const name = (await selfEntry($))?.name;
    return typeof name === 'string' && name ? name : undefined;
}

// one rule, one reader (FRM-570 rules 8 and 9): x's thread records, `~/.claude/shelf/threads.json`, carry each thread's
// role, lane and ticket by session id, so no reader here parses a name; no file or no record reads as unknown, and a file
// that does not parse (a torn or hand-broken write) reads as the last list that did, so no role drops for one bad read
export type ThreadRecord = {
    sessionId: string;
    display?: string;
    roleName?: string;
    name?: string;
    pid?: number;
    role?: string;
    lane?: string;
    // the lane's plain word, as its thread name shows it: lane mods-lane-9 reads mods
    area?: string;
    // the clio that summoned or dispatched a member, by x's owner label: clio-main or clio-wing-<n>; she hears its idle alarm
    coordinator?: string;
    // the one that dispatched it into its lane, whose session opens the lane's card
    dispatchedBy?: string;
    wing?: number;
    at?: number;
    // when a summon or dispatch last wrote the record; `at` moves at every x sync, so it never dates a dispatch
    dispatchedAt?: number;
    ticket?: string;
};
// the standing role ids x's roles.json names (FRM-579): one place here, so a rename of the fleet's roles is a table edit
export const MAIN_ROLE = 'coordinator';
// the lane coordinator (FRM-368): its own role, never main's seat; quiet comms holds for it and its members' alarms reach it
export const TILDE_ROLE = 'tilde';
// a wing owns its lanes by its role's display, which a rename (a title) leaves alone
export const runnerOf = (t: ThreadRecord) => t.roleName ?? t.display ?? '';
export const WING_ROLE = 'wing';
// the roles x summons, never a clio's, crow's or helga's
const MEMBER_ROLES = ['codie', 'designer', 'sixth-sense'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
export const isMember = (role: string | undefined): role is MemberRole =>
    MEMBER_ROLES.some((r) => r === role);
export const ADVISER_ROLE = 'adviser';
export const MAIN_OWNER = 'clio-main';
// a clio or tilde by the label x writes on a record it dispatched or summoned
export const ownerOf = (t: ThreadRecord | undefined) =>
    t?.role === MAIN_ROLE
        ? MAIN_OWNER
        : t?.role === WING_ROLE
          ? `clio-wing-${t.wing}`
          : t?.role === TILDE_ROLE
            ? TILDE_ROLE
            : '';

// who a thread answers to, by its owner label, the one answer every wind line, dialog, cap line and lane asks (FRM-768):
// the live coordinator its record names, which a takeover moves; one that is gone hands it back to the clio that
// dispatched it, and main is the last to hear. a clio or tilde of her own answers to main
export const coordinatorOf = (
    t: ThreadRecord | undefined,
    isLive: (label: string) => boolean,
) =>
    (t && !ownerOf(t) ? [t.coordinator, t.dispatchedBy] : []).find(
        (label) => label && isLive(label),
    ) ?? MAIN_OWNER;
// the live thread a session's own lines go to; none from main herself
export async function leadOf(
    $: EngineInterface,
    sid: string,
    deaf: readonly string[] = [],
) {
    const threads = await threadRecords($);
    const live = threads.filter(
        (t) =>
            t.pid !== undefined &&
            t.sessionId !== sid &&
            !deaf.includes(t.sessionId ?? ''),
    );
    const label = coordinatorOf(
        threads.find((t) => t.sessionId === sid),
        (owner) => live.some((t) => ownerOf(t) === owner),
    );
    return live.find((t) => ownerOf(t) === label);
}
// one line to that thread; one that is gone keeps its pid in the record for a while and takes nothing, so the next one up
// hears it. answers why no one did, else undefined
export async function tellLead($: EngineInterface, sid: string, text: string) {
    const deaf: string[] = [];
    let why = 'no live coordinator';
    for (;;) {
        const to = (await leadOf($, sid, deaf))?.sessionId;
        if (!to) return why;
        const sent = await $.session
            .send({ text, to: { sessionId: to } })
            .catch((err: unknown) => ({
                isDelivered: false as const,
                reason: errorText(err),
            }));
        if (sent.isDelivered) return undefined;
        why = sent.reason ?? 'not delivered';
        deaf.push(to);
    }
}

// a power read (a lane's owner, the glide door, a coordinator's message) reads the record x wrote, never a name; x alone
// writes the store and x-mod-guard refuses every session's write to it
export async function selfRecord($: EngineInterface) {
    const sid = await currentId($);
    return sid
        ? (await threadRecords($)).find((t) => t.sessionId === sid)
        : undefined;
}
// HOME never moves in a process: read once a load, since the 4 s poll asked it ~18 times a tick (FRM-703 H8)
let home: string | undefined;
export async function homeDir($: EngineInterface) {
    home ??= await $.env.get('HOME');
    return home;
}
const THREADS_KEPT = 'threads-kept';
export function threadRecords($: EngineInterface): Promise<ThreadRecord[]> {
    return tickRead(THREADS_KEPT, () => readThreadRecords($));
}
async function readThreadRecords($: EngineInterface): Promise<ThreadRecord[]> {
    const raw = await $.fs
        .read(`${await homeDir($)}/.claude/shelf/threads.json`)
        .catch(() => undefined);
    if (raw === undefined) return [];
    try {
        const { threads } = JSON.parse(raw) as { threads?: unknown };
        if (!Array.isArray(threads)) throw new Error('no threads list');
        // a board render reads this often: the store is written only when the list moved
        if (
            JSON.stringify(await $.store.get(THREADS_KEPT)) !==
            JSON.stringify(threads)
        )
            await $.store.set(THREADS_KEPT, threads);
        return threads as ThreadRecord[];
    } catch {
        const kept = await $.store.get(THREADS_KEPT);
        return Array.isArray(kept) ? (kept as ThreadRecord[]) : [];
    }
}

// x rewrites the store from cc's registry; run from home so the shim runs main's x; a failed run keeps the last file
export async function refreshThreads($: EngineInterface) {
    await $.process
        .run(['x', 'thread', 'list', '--json'], {
            cwd: await homeDir($),
            timeoutMs: 4000,
        })
        .catch(() => undefined);
    tickForget(THREADS_KEPT);
}

// twin proc-of — a copy lives in x-mod-holds; the twins lint keeps them equal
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

// `succ:<old id>` → the id a /clear continued under, so a lane linked by a session id follows it (todo 21: a clear left
// the l14 card on the codie's old id, its asks gone from the card); dropped a week after it was written
export const SUCC = 'succ:';

// the id a session continues under after its /clears, followed a few hops; the id itself when it never cleared
export async function successorOf($: EngineInterface, sid: string) {
    let id = sid;
    for (let hop = 0; hop < 5; hop++) {
        const next = (
            (await $.store.get(SUCC + id).catch(() => undefined)) as
                | { sid?: string }
                | undefined
        )?.sid;
        if (!next || next === id) break;
        id = next;
    }
    return id;
}

// a /clear's successor link goes a week after it was written
export async function pruneSuccessors($: EngineInterface, now: number) {
    for (const key of await $.store.keys()) {
        if (!key.startsWith(SUCC)) continue;
        const v = (await $.store.get(key)) as { at?: number } | undefined;
        if (now - (v?.at ?? 0) >= KEPT_MS) await $.store.delete(key);
    }
}

export function resetIdentity() {
    home = undefined;
    resetObject(state, loaded());
}
