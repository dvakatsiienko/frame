import type { EngineInterface } from 'claude-code';

// every refusal, tick pass and override pass kept in $.store: one `event:` key each, the newest KEEP, and one
// `day:<yyyy-mm-dd>:<session>` count a session a day

export type GuardEvent = {
    at: number;
    sid: string;
    name?: string;
    command: string;
    // warned: the override let a floor command run
    kind: 'refused' | 'escaped' | 'warned';
    door: string;
    target: string;
    // why it was refused, the line x-mod-stash shows unfolded; an escape names every rule it stepped past
    why: string;
    // the rule that fired; an escape names every rule it stepped past, comma-joined
    rule: string;
};

type Tally = { refused: number; escaped: number; warned?: number };
// rules: the same tally split by the rule that fired
export type DayCount = Tally & { rules?: Record<string, Tally> };

const EVENT = 'event:';
const KEEP = 50;
const DAY = 'day:';
const DAYS = 30;
const SHOWN = 160;

// whole code points, and no half pair left from an older cut: a lone surrogate leaves the store file unreadable to jq
const points = (s: string) =>
    [...s].filter((c) => c.length === 2 || !/[\ud800-\udfff]/.test(c));
const cut = (s: string, n: number) => {
    const all = points(s);
    return all.length > n ? `${all.slice(0, n).join('')}…` : all.join('');
};
// a session's entry in cc's registry: the name ListAgents shows, and `bg` for a background session
export async function registryEntry($: EngineInterface, sid: string) {
    const dir = `${await $.env.get('HOME')}/.claude/sessions`;
    for (const f of await $.fs.list(dir).catch(() => [])) {
        if (!f.name.endsWith('.json')) continue;
        const raw = await $.fs.read(`${dir}/${f.name}`).catch(() => '');
        if (!raw.includes(sid)) continue;
        try {
            const v = JSON.parse(raw) as {
                sessionId?: unknown;
                name?: unknown;
                kind?: unknown;
                pid?: unknown;
            };
            if (v.sessionId === sid)
                return {
                    isBg: v.kind === 'bg',
                    name: typeof v.name === 'string' ? v.name : undefined,
                    pid: typeof v.pid === 'number' ? v.pid : undefined,
                };
        } catch {}
    }
    return undefined;
}

export async function sessionName($: EngineInterface, sid: string) {
    return (await registryEntry($, sid))?.name;
}

// one key per event, so parallel sessions never overwrite each other; the oldest past KEEP are dropped
export async function record(
    $: EngineInterface,
    event: Omit<GuardEvent, 'at' | 'sid' | 'name'>,
) {
    // the band's record only: a failure here never changes the verdict, either way
    try {
        const sid = await $.session.id();
        const at = await $.clock.now();
        // one line on the band, whatever the command's shape
        const line = event.command.replace(/\s+/g, ' ').trim();
        const value: GuardEvent = {
            ...event,
            at,
            command: cut(line, SHOWN),
            name: await sessionName($, sid),
            sid,
        };
        await $.store.set(`${EVENT}${at}:${sid}`, value);
        const keys = await $.store.keys();
        const events = keys.filter((k) => k.startsWith(EVENT));
        for (const old of events.slice(0, Math.max(0, events.length - KEEP)))
            await $.store.delete(old);
        await count($, keys, at, sid, event).catch(() => undefined);
    } catch (err) {
        $.ui.log(`x-mod-guard: the event was not kept: ${err}`);
    }
}

const tally = (was: Tally | undefined, kind: GuardEvent['kind']): Tally => ({
    escaped: (was?.escaped ?? 0) + (kind === 'escaped' ? 1 : 0),
    refused: (was?.refused ?? 0) + (kind === 'refused' ? 1 : 0),
    ...(kind === 'warned' || was?.warned
        ? { warned: (was?.warned ?? 0) + (kind === 'warned' ? 1 : 0) }
        : {}),
});

// the local day, `yyyy-mm-dd`
function day(at: number) {
    const d = new Date(at);
    const two = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

// one `day:<yyyy-mm-dd>:<session>` key per session a day, so a halt counts the whole day past the KEEP kept events; a count past DAYS is dropped
async function count(
    $: EngineInterface,
    keys: string[],
    at: number,
    sid: string,
    { kind, rule }: Pick<GuardEvent, 'kind' | 'rule'>,
) {
    const key = `${DAY}${day(at)}:${sid}`;
    const was = (await $.store.get(key)) as DayCount | undefined;
    const rules = { ...was?.rules };
    for (const r of new Set(rule.split(', '))) rules[r] = tally(rules[r], kind);
    await $.store.set(key, {
        ...tally(was, kind),
        rules,
    } satisfies DayCount);
    const oldest = `${DAY}${day(at - DAYS * 86_400_000)}`;
    for (const old of keys)
        if (
            (old.startsWith(DAY) && old < oldest) ||
            LEFTOVER.some((k) => old === k || old.startsWith(`${k}:`))
        )
            await $.store.delete(old);
}
// keys no code writes any more: the pr hint's old per-session mark, and rules the FRM-581 cut deleted (A4-14)
const LEFTOVER = ['pr-hinted', 'slow', 'linear-milestones', 'origins'];
