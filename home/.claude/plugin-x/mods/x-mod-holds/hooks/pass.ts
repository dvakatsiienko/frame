// 🔒 dima's tick opening a pass past another session's hold, and the line its holder reads once

import type { EngineInterface } from 'claude-code';

import { realPath, serial, short } from './paths.ts';

// passes: the files dima's tick let this session write past another's hold, until its next commit or its turn's end, by
// `<sid>:<path>`; spent: the ticks it already opened a pass on, `<sid>:<ask id>@<tick time>:<path>`. both are the session's
// own, so they live in its $.state, never the shared store (the hunt's A5-4); the id in them keeps a /clear's new id apart
const PASSES = { key: 'passes', plugin: 'x-mod-holds' } as const;
const SPENT = { key: 'spent', plugin: 'x-mod-holds' } as const;
// subagents fire these hooks under the session's id, so each read-change-write of the two waits its turn here
const passQueue = serial();

// `passed:<holder sid>:<asking sid>:<path>`: the line the holder reads at its next prompt, written by the asking session,
// the one note that crosses sessions and so stays in the store
export const PASSED = 'passed:';

const TICK_MS = 2 * 60 * 60 * 1000;

// dima's ticks, x-mod-stash's record that only his press writes
const STASH_TICKS = { key: 'ticks', plugin: 'x-mod-stash' } as const;

// an untick or a 🔁 in herdr since a tick's own press, before x-mod-stash read it: x-mod-guard's `isTakenBack`, as a twin
function isTakenBack(presses: string, id: string, at: number) {
    return presses.split('\n').some((line) => {
        try {
            const p = JSON.parse(line) as Record<string, unknown>;
            return (
                p.id === id &&
                typeof p.at === 'number' &&
                p.at >= at &&
                (p.verdict === 'untick' || p.verdict === 'replay')
            );
        } catch {
            return false;
        }
    });
}

// dima's tick on an ask quoting this file in one backtick span, live 2 h and not yet spent here, opens a pass: this
// session writes the file past the hold until its next commit or its turn's end, and the holder hears of it once
export async function passOn(
    $: EngineInterface,
    sid: string,
    path: string,
    holder: string,
    now: number,
) {
    return passQueue(async () => {
        const { value: passes = {} } = await $.state.get(PASSES);
        if (passes[`${sid}:${path}`]) return true;
        const { value: ticks = [] } = await $.state
            .get(STASH_TICKS)
            .catch(() => ({ value: [] }));
        const { value: allSpent = [] } = await $.state.get(SPENT);
        const spent = allSpent
            .filter((s) => s.startsWith(`${sid}:`))
            .map((s) => s.slice(sid.length + 1));
        const home = await $.env.get('HOME').catch(() => undefined);
        const presses = await $.fs
            .read(`${home}/.claude/shelf/orbit-ticks/${sid}.jsonl`)
            .catch(() => '');
        for (const t of [...ticks].reverse()) {
            if (isTakenBack(presses, t.id, t.pressedAt ?? t.at)) continue;
            const use = `${t.id}@${t.at}:${path}`;
            // from his press, never from the record x-mod-stash made of it later, as x-mod-guard counts it
            if (now - (t.pressedAt ?? t.at) > TICK_MS) continue;
            if (t.at > now || spent.includes(use)) continue;
            for (const quoted of t.targets) {
                const target = quoted.trim().replace(/^~(?=\/)/, home ?? '~');
                if (!target.startsWith('/')) continue;
                if ((await realPath($, target)).key !== path) continue;
                const live = spent.filter(
                    (s) =>
                        now - Number(s.split('@')[1]?.split(':')[0]) <= TICK_MS,
                );
                await $.state.set(SPENT, [
                    ...allSpent.filter((s) => !s.startsWith(`${sid}:`)),
                    ...[...live, use].map((s) => `${sid}:${s}`),
                ]);
                await $.state.set(PASSES, {
                    ...passes,
                    [`${sid}:${path}`]: { at: now, tick: t.id },
                });
                await $.store.set(`${PASSED}${holder}:${sid}:${path}`, {
                    at: now,
                    by: sid,
                    file: target,
                });
                return true;
            }
        }
        return false;
    });
}

export async function dropPasses($: EngineInterface, sid: string) {
    return passQueue(async () => {
        const { value: passes = {} } = await $.state.get(PASSES);
        await $.state.set(
            PASSES,
            Object.fromEntries(
                Object.entries(passes).filter(
                    ([k]) => !k.startsWith(`${sid}:`),
                ),
            ),
        );
    });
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
