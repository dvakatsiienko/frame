// 🔒 `~/.claude/shelf/holds/<sid>.json`: the shape, read, change and prune of a session's holds file, and the move of
// a session's holds out of the store from before FRM-571

import type { EngineInterface } from 'claude-code';

import { PASSED } from './pass.ts';
import { proc } from './paths.ts';

// file is the real path in its own case, for git; landed once the edit went through
// editedAt: the holder's last edit past its first
export type Hold = {
    at: number;
    editedAt?: number;
    file: string;
    top: string;
    landed?: boolean;
};

export type Holder = { pid?: number; start?: string; idleSince: number | null };

// a session's holds and holder in the store, from before FRM-571: read only to move them to its holds file
const HOLD = 'hold:';

const HOLDER = 'holder:';

export const IDLE_MS = 30 * 60 * 1000;

// a session id carries no ':', so the first one after the prefix ends it
function parseHoldKey(key: string) {
    if (!key.startsWith(HOLD)) return null;
    const cut = key.indexOf(':', HOLD.length);
    return cut < 0
        ? null
        : { path: key.slice(cut + 1), sid: key.slice(HOLD.length, cut) };
}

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

// `~/.claude/shelf/holds/<sid>.json`: a session's holder and its holds, their one home; x reads them there.
// a session writes only its own file, so «the earliest claim wins» needs no lock between sessions; subagents fire these
// hooks under the session's id, so every change to its file waits its turn here
const shelfQueue = serial();

type HoldsFile = { holder: Holder | null; holds: Hold[] };

export async function holdsDir($: EngineInterface) {
    return `${await $.env.get('HOME')}/.claude/shelf/holds`;
}

// a file that does not read or parse holds nothing
export async function readHolds(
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
export async function allHolds($: EngineInterface) {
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
export function changeHolds<T>(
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
export async function moveFromStore($: EngineInterface, sid: string) {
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

// the pass keys of the build before A5-4, which kept a session's passes in this store; nothing else prunes them
const LEFTOVER = ['pass:', 'spent:', 'refused:'] as const;
// a session's keys in this store; its holds file is its own to remove, or a start's prune
export async function dropAll($: EngineInterface, sid: string) {
    for (const key of await $.store.keys())
        if (
            parseHoldKey(key)?.sid === sid ||
            [PASSED, ...LEFTOVER].some(
                (p) => key === `${p}${sid}` || key.startsWith(`${p}${sid}:`),
            )
        )
            await $.store.delete(key);
    await $.store.delete(HOLDER + sid);
}
