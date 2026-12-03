// 🔒 dima's tick opening a pass past another session's hold, and the line its holder reads once

import type { EngineInterface } from 'claude-code';

import { realPath, short } from './paths.ts';

// `pass:<sid>:<path>`: dima's tick let this session write a file another holds, until its next commit or its turn's end
export const PASS = 'pass:';

// `passed:<holder sid>:<asking sid>:<path>`: the line the holder reads at its next prompt, written by the asking session
export const PASSED = 'passed:';

// `spent:<sid>`: the ticks this session already opened a pass on, `<ask id>@<tick time>:<path>`
export const SPENT = 'spent:';

const TICK_MS = 2 * 60 * 60 * 1000;

// dima's ticks, x-mod-stash's record that only his press writes
const STASH_TICKS = { key: 'ticks', plugin: 'x-mod-stash' } as const;

const passKey = (sid: string, path: string) => `${PASS}${sid}:${path}`;

// dima's tick on an ask quoting this file in one backtick span, live 2 h and not yet spent here, opens a pass: this
// session writes the file past the hold until its next commit or its turn's end, and the holder hears of it once
export async function passOn(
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

export async function dropPasses($: EngineInterface, sid: string) {
    for (const key of await $.store.keys())
        if (key.startsWith(`${PASS}${sid}:`)) await $.store.delete(key);
}

// the one line a holder reads when dima let another session write a file it holds
export async function passedNotes($: EngineInterface) {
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
