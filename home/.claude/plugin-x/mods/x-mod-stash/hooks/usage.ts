import type { EngineInterface, EventOf } from 'claude-code';

import type { StashMeter } from '../types/stash.d.ts';
import { thresholdOf } from './look.ts';
import { currentId, homeDir, identity, procNow } from './session-identity.ts';
import { errorText, writeWhole } from './util.ts';
import { isSameWindow } from './waker.ts';

// the 5h usage mirror every fleet reader takes, this session's context fill, and the band's meter: the one writer of
// cc-usage-window.json, store `context:`, store `week-read:` and `$.state` meter

export const CONTEXT = 'context:';
// the band's meters, written on every session.measure
const METER = { key: 'meter', plugin: 'x-mod-stash' } as const;
// the fill the band and every board draw, undefined drawing none
export async function drawFill($: EngineInterface, fill: number | undefined) {
    const sid = await currentId($);
    if (sid)
        await (fill === undefined
            ? $.store.delete(CONTEXT + sid)
            : $.store.set(CONTEXT + sid, fill));
    const was = (await $.state.get(METER)).value;
    if (was) await $.state.set(METER, { ...was, context: fill });
}

// estimated locally from what the window holds now, no request
export async function drawFillAfterCompact($: EngineInterface) {
    const usage = await $.session
        .usage({ breakdown: 'summary' })
        .catch(() => undefined);
    const tokens = usage?.context.breakdown?.totalTokens;
    const window = usage?.context.window;
    await drawFill(
        $,
        tokens && window ? Math.round((tokens / window) * 100) : undefined,
    );
}
// the usage file every session shares, undefined until a turn wrote one; a file that will not parse is no reading
// (the hunt's B1-10)
export async function usageFile($: EngineInterface) {
    const raw = await $.fs
        .read(`${await homeDir($)}/.claude/shelf/cc-usage-window.json`)
        .catch(() => undefined);
    try {
        return raw ? (JSON.parse(raw) as UsageFile) : undefined;
    } catch {
        return undefined;
    }
}

export async function paceMeterOf($: EngineInterface) {
    const file = await usageFile($);
    const five = file?.rate_limits?.five_hour;
    if (
        typeof five?.used_percentage !== 'number' ||
        typeof five.resets_at !== 'number' ||
        typeof file?.written_at !== 'number'
    )
        return undefined;
    return {
        isRefused: five.refused_at !== undefined,
        now: await $.clock.now(),
        resetsAt: five.resets_at * 1000,
        used: five.used_percentage,
        writtenAt: (five.read_at ?? file.written_at) * 1000,
    };
}
// when this session last asked and was answered: the figures every measure carries are that response's. the ask, never the
// answer's end, so a long answer is not dated past a peer's newer one
let respondedAt: number | undefined;
// when this session last asked and got no response: at a full window that is the cap's refusal
let refusedAt: number | undefined;
export function noteStep(at: number, isAnswered: boolean) {
    // a subagent's steps overlap the main loop's: the latest ask stands
    if (isAnswered) respondedAt = Math.max(respondedAt ?? 0, at);
    else refusedAt = Math.max(refusedAt ?? 0, at);
}
// two readings of one window name its reset within this
const RESET_SLACK_S = 60;
// the rate-limit mirror every fleet reader takes (clio's boot, the designer), in sline's old shape: seconds; this mod is
// its one writer. each window carries `read_at`, and an older reading never replaces a newer one, whichever session measures
// last; `written_at` is the newest of them; a window a response left out keeps its value until its reset passes, then reads
// `null`. a time ahead of now is a broken clock's, so it holds nothing back. a window a request was refused in at 100 %
// carries `refused_at` and reads spent, whatever a peer is answered later, until its reset. returns the 5h window
export async function saveUsage(
    $: EngineInterface,
    limits: { kind: string; percentUsed: number; resetsAt?: string }[],
    asked: { answered?: number; refused?: number },
) {
    const file = await usageFile($).catch(() => undefined);
    const weekRead = (await $.store.get(WEEK_READ)) as WeekRead | undefined;
    const secondsOf = (ms: number | undefined) =>
        ms === undefined ? undefined : Math.round(ms / 1000);
    const at = secondsOf(asked.answered);
    const refused = secondsOf(asked.refused);
    const now = Math.round((await $.clock.now()) / 1000);
    const past = (t: unknown) => (typeof t === 'number' && t <= now ? t : 0);
    const readOf = (was: UsageWindow | undefined) =>
        past(was?.read_at ?? file?.written_at);
    const window = (kind: 'five_hour' | 'seven_day') => {
        const w = limits.find((l) => l.kind === kind);
        const was = file?.rate_limits?.[kind];
        const resets = w?.resetsAt
            ? Math.round(Date.parse(w.resetsAt) / 1000)
            : null;
        const isOver = resets !== null && resets <= now;
        // a later reset is a newer window's
        const isSame =
            typeof was?.resets_at === 'number' &&
            was.resets_at > now &&
            (resets === null || resets <= was.resets_at + RESET_SLACK_S);
        if (
            w &&
            refused !== undefined &&
            w.percentUsed >= 100 &&
            resets !== null &&
            !isOver &&
            !(isSame && resets < Number(was?.resets_at) - RESET_SLACK_S)
        )
            return {
                read_at: Math.max(refused, readOf(was)),
                refused_at: refused,
                resets_at: resets,
                used_percentage: w.percentUsed,
            };
        const isOlder = at === undefined || (Boolean(was) && readOf(was) > at);
        // the response's weekly figure trails the usage endpoint's by up to a point (FRM-720): one within that point of
        // the endpoint's reading leaves it standing
        if (
            kind === 'seven_day' &&
            w &&
            isSame &&
            typeof weekRead?.used === 'number' &&
            weekRead.resets === was?.resets_at &&
            weekRead.used === was?.used_percentage &&
            w.percentUsed <= weekRead.used &&
            w.percentUsed >= weekRead.used - 1
        )
            return { ...was, read_at: readOf(was) };
        if (w && !isOver && !isOlder)
            return {
                read_at: at,
                resets_at: resets,
                used_percentage: w.percentUsed,
                ...(isSame && was?.refused_at !== undefined
                    ? {
                          refused_at: was.refused_at,
                          resets_at: was.resets_at,
                          used_percentage: was.used_percentage,
                      }
                    : {}),
            };
        // a window with no reset of its own ends only when a response leaves it out
        const isKept =
            typeof was?.resets_at === 'number'
                ? was.resets_at > now
                : w && isOlder;
        return isKept ? { ...was, read_at: readOf(was) } : null;
    };
    const five_hour = window('five_hour');
    const seven_day = window('seven_day');
    // a failed request at no full window says nothing
    if (
        at === undefined &&
        ![five_hour, seven_day].some((w) => w?.refused_at === refused)
    )
        return file?.rate_limits?.five_hour;
    const next = JSON.stringify({
        rate_limits: { five_hour, seven_day },
        written_at: Math.max(at ?? refused ?? 0, past(file?.written_at)),
    });
    // an older reading writes nothing, so it never puts back what a peer replaced meanwhile
    if (next === JSON.stringify(file)) return five_hour;
    // whole or not at all: every session reads this file on its poll (the hunt's A1-9)
    await writeWhole(
        $,
        identity.proc?.pid ?? 0,
        `${await homeDir($)}/.claude/shelf/cc-usage-window.json`,
        next,
    );
    return five_hour;
}

// a thread's transcript names the 5h limit as met, whatever figure its last answer carried: the window reads spent until its
// reset, as a refusal at 100 % does
export async function markRefused($: EngineInterface, resetsAt: number) {
    const file = await usageFile($);
    const was = file?.rate_limits?.five_hour;
    const isSame =
        typeof was?.resets_at === 'number' &&
        isSameWindow(was.resets_at * 1000, resetsAt);
    // an old row's window never replaces a newer one
    const isOlder =
        typeof was?.resets_at === 'number' && was.resets_at * 1000 > resetsAt;
    if (isSame ? was.refused_at !== undefined : isOlder) return;
    const now = Math.round((await $.clock.now()) / 1000);
    await writeWhole(
        $,
        identity.proc?.pid ?? 0,
        `${await homeDir($)}/.claude/shelf/cc-usage-window.json`,
        JSON.stringify({
            rate_limits: {
                five_hour: {
                    read_at: now,
                    refused_at: now,
                    resets_at: isSame
                        ? was.resets_at
                        : Math.round(resetsAt / 1000),
                    used_percentage: 100,
                },
                seven_day: file?.rate_limits?.seven_day ?? null,
            },
            written_at: now,
        }),
    );
}

// the usage endpoint's weekly reading, the number the desktop app's usage page draws (FRM-720's research):
// cc's own `get_usage` control request, read with this mac's cc login, never a
// token of the desktop app's. one session of the fleet asks at a time: every 3 min, and 20 s after a response moved the
// week, so spend outside cc (a desktop chat) reaches the shelf within 3 min and a poll tick
const WEEK_READ = 'week-read:';
const WEEK_READ_MS = 3 * 60_000;
const WEEK_MOVED_MS = 20_000;
const WEEK_ASK = `${JSON.stringify({ request: { skip_behaviors: true, subtype: 'get_usage' }, request_id: 'week', type: 'control_request' })}\n`;
// when a response last moved this session's weekly figure, and the figure it moved to
let weekMovedAt: number | undefined;
let weekSeen: number | undefined;
export async function readWeek($: EngineInterface) {
    const now = await $.clock.now();
    const was = (await $.store.get(WEEK_READ)) as WeekRead | undefined;
    const isDue =
        !was ||
        now - was.at >= WEEK_READ_MS ||
        (weekMovedAt !== undefined &&
            weekMovedAt > was.at &&
            now - was.at >= WEEK_MOVED_MS);
    if (!isDue) return;
    // claimed before the ask, so a peer's later poll skips it; two polls in the same instant may both ask, and write
    // the same number
    await $.store.set(WEEK_READ, { ...was, at: now });
    // a desktop-born session's PATH may lack the cli; safe mode loads none of the mods, so the child never reads again
    const home = await homeDir($);
    const cli = (await $.fs
        .exists(`${home}/.local/bin/claude`)
        .catch(() => false))
        ? `${home}/.local/bin/claude`
        : 'claude';
    const run = await $.process.run(
        [
            cli,
            '-p',
            '--safe-mode',
            '--strict-mcp-config',
            '--no-session-persistence',
            '--input-format',
            'stream-json',
            '--output-format',
            'stream-json',
            '--verbose',
        ],
        // it answers in about 1 s; the poll waits on it
        { stdin: WEEK_ASK, timeoutMs: 5000 },
    );
    const week = weekOf(run.stdout);
    // off a plan, or no answer: the responses' figures stand
    if (!week) return;
    await $.store.set(WEEK_READ, { at: now, ...week });
    await saveWeek($, week, Math.round(now / 1000));
}

// the endpoint's weekly window in the answer to WEEK_ASK: its `utilization`, the whole number the usage page draws
export function weekOf(stdout: string) {
    for (const line of stdout.split('\n')) {
        if (!line.includes('"week"')) continue;
        try {
            const answer = JSON.parse(line) as {
                response?: {
                    request_id?: string;
                    response?: {
                        rate_limits?: {
                            seven_day?: {
                                resets_at?: unknown;
                                utilization?: unknown;
                            } | null;
                        } | null;
                    };
                };
            };
            if (answer.response?.request_id !== 'week') continue;
            const week = answer.response.response?.rate_limits?.seven_day;
            const resets =
                typeof week?.resets_at === 'string'
                    ? Math.round(Date.parse(week.resets_at) / 1000)
                    : Number.NaN;
            return typeof week?.utilization === 'number' &&
                Number.isFinite(resets)
                ? { resets, used: week.utilization }
                : undefined;
        } catch {}
    }
    return undefined;
}

// the endpoint's reading into the usage file's weekly window; a window a refusal marked spent keeps it until its reset
async function saveWeek(
    $: EngineInterface,
    week: { resets: number; used: number },
    at: number,
) {
    const file = await usageFile($);
    const was = file?.rate_limits?.seven_day;
    // a refused window stays spent; a peer's response read after the ask with a figure as high stands
    if (
        (was?.refused_at !== undefined &&
            typeof was.resets_at === 'number' &&
            Math.abs(was.resets_at - week.resets) <= RESET_SLACK_S) ||
        (typeof was?.read_at === 'number' &&
            was.read_at > at &&
            Number(was.used_percentage) >= week.used)
    )
        return;
    const written = typeof file?.written_at === 'number' ? file.written_at : 0;
    await writeWhole(
        $,
        identity.proc?.pid ?? 0,
        `${await homeDir($)}/.claude/shelf/cc-usage-window.json`,
        JSON.stringify({
            rate_limits: {
                five_hour: file?.rate_limits?.five_hour ?? null,
                seven_day: {
                    read_at: at,
                    resets_at: week.resets,
                    used_percentage: week.used,
                },
            },
            written_at: Math.max(at, written),
        }),
    );
}

// an idle band stays live: every session shares one 5h window, so the usage file any busy session writes carries its
// latest reading, and the minute moves the time left; written only when one of the two changed
export async function freshMeter($: EngineInterface) {
    const was = (await $.state.get(METER)).value ?? {};
    const window = (await usageFile($))?.rate_limits?.five_hour;
    const fiveHour =
        typeof window?.used_percentage === 'number'
            ? {
                  resetsAt:
                      typeof window.resets_at === 'number'
                          ? window.resets_at * 1000
                          : undefined,
                  used: window.used_percentage,
              }
            : was.fiveHour;
    const next = {
        ...was,
        fiveHour,
        minute: Math.floor((await $.clock.now()) / 60_000),
    };
    if (JSON.stringify(next) !== JSON.stringify(was))
        await $.state.set(METER, next);
}

// the engine's own compaction point as a % of the window, whatever set it: the project's override, or cc's default
async function compactAtOf($: EngineInterface, window: number) {
    // the override as cc resolves it for this session: the settings merged for its project (clio's 70 sits in
    // ~/frame/_clio/.claude/settings.json), then the process env; the engine's breakdown reports its default either way
    const merged = await $.settings.read().catch(() => undefined);
    const set =
        (typeof merged?.env === 'object' && merged.env
            ? (merged.env as Record<string, unknown>)
                  .CLAUDE_AUTOCOMPACT_PCT_OVERRIDE
            : undefined) ??
        (await $.env.get('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'));
    const override = Number(set);
    if (set !== undefined && Number.isInteger(override) && override > 0)
        return override;
    const usage = await $.session
        .usage({ breakdown: 'summary' })
        .catch(() => undefined);
    const tokens = usage?.context.breakdown?.autoCompactThreshold;
    return tokens && window ? Math.round((tokens / window) * 100) : undefined;
}

// a typed compaction point: a whole 10–99 goes into the launch dir's .claude settings `env`, keeping every
// other key; anything else, or a file that is not json, leaves the file alone and says why in one line
// typing saves each valid value as it lands; a half-typed one («8» on the way to «85») is skipped quietly, and only
// Enter names a refusal (dima, 23:31)
export async function setCompactAt(
    $: EngineInterface,
    text: string,
    isTyping = false,
) {
    const was = (await $.state.get(METER)).value ?? {};
    const keep = async (note?: string) =>
        $.state
            .set(METER, { ...((await $.state.get(METER)).value ?? {}), note })
            .catch(() => undefined);
    const typed = thresholdOf(text);
    if ('refusal' in typed) {
        // a refused text takes back the saves typing made on the way to it: «10» on the way to «100»
        const t = text.trim();
        while (
            compactTrail.length > 1 &&
            t.startsWith(String(compactTrail.at(-1)))
        )
            compactTrail.pop();
        const back = compactTrail.at(-1);
        if (back !== undefined && back !== was.compactAt)
            await setCompactAt($, String(back), true);
        if (isTyping) return;
        compactTrail = [];
        return keep(typed.refusal);
    }
    if (!compactTrail.length && was.compactAt !== undefined)
        compactTrail.push(was.compactAt);
    compactTrail = isTyping ? [...compactTrail, typed.value] : [];
    // the launch dir cc keeps in the registry is the project its settings resolve from; session.start's cwd can be a
    // later one (clio's read ~/frame while it launched in ~/frame/_clio, 2026-10-09)
    const launchPid = (await procNow($))?.pid;
    const launched = launchPid
        ? await $.fs
              .read(`${await homeDir($)}/.claude/sessions/${launchPid}.json`)
              .then((raw) => {
                  const { cwd } = JSON.parse(raw) as { cwd?: unknown };
                  return typeof cwd === 'string' && cwd ? cwd : undefined;
              })
              .catch(() => undefined)
        : undefined;
    const dir = launched ?? identity.projectDir;
    if (!dir) return keep('no project dir for this session');
    // a repo top's own settings.local.json outranks every subdir's, its shared settings.json does not (probed
    // 2026-10-10): the top writes the shared file, so a subdir session (clio in ~/frame/_clio) keeps its own value
    const root = (await $.session.repo().catch(() => undefined))?.root;
    const path = `${dir}/.claude/${dir === root ? 'settings.json' : 'settings.local.json'}`;
    let settings: Record<string, unknown> = {};
    if (await $.fs.exists(path)) {
        try {
            const parsed: unknown = JSON.parse(await $.fs.read(path));
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
                return keep(`${path} is not a json object, left as it is`);
            settings = parsed as Record<string, unknown>;
        } catch {
            return keep(`${path} is not json, left as it is`);
        }
    }
    const env =
        settings.env && typeof settings.env === 'object'
            ? (settings.env as Record<string, unknown>)
            : {};
    try {
        await writeWhole(
            $,
            identity.proc?.pid ?? 0,
            path,
            `${JSON.stringify({ ...settings, env: { ...env, CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: String(typed.value) } }, null, 2)}\n`,
        );
    } catch (err) {
        return keep(`${path} was not written: ${errorText(err)}`);
    }
    await $.state
        .set(METER, { ...was, compactAt: typed.value, note: undefined })
        .catch(() => undefined);
}
// the compaction field's typing run: the value before it, then each value typing saved; Enter ends the run
let compactTrail: number[] = [];

// a measure's half the band and the fleet read: this session's fill, the shared usage file and the band's meter
export async function measureUsage(
    $: EngineInterface,
    e: EventOf['session.measure'],
) {
    const w = e.rateLimits.find((r) => r.kind === 'five_hour');
    const resetsAt = w?.resetsAt ? Date.parse(w.resetsAt) : undefined;
    const week = e.rateLimits.find((r) => r.kind === 'seven_day');
    if (week && week.percentUsed !== weekSeen) {
        if (weekSeen !== undefined) weekMovedAt = await $.clock.now();
        weekSeen = week.percentUsed;
    }
    const sid = await currentId($);
    if (sid && e.context.percent !== undefined)
        await $.store
            .set(CONTEXT + sid, e.context.percent)
            .catch(() => undefined);
    // whatever the engine says moved: it names a window only past a whole point (FRM-679). after a reload the figures have
    // no time until the next response
    const refused =
        refusedAt !== undefined && refusedAt > (respondedAt ?? 0)
            ? refusedAt
            : undefined;
    const saved =
        e.rateLimits.length && (respondedAt ?? refused) !== undefined
            ? await saveUsage($, e.rateLimits, {
                  answered: respondedAt,
                  refused,
              }).catch((err) =>
                  $.ui.log(
                      `x-mod-stash: usage file not written: ${errorText(err)}`,
                  ),
              )
            : undefined;
    const spent = saved?.refused_at === undefined ? undefined : saved;
    const was = (await $.state.get(METER)).value;
    const meter: StashMeter = {
        compactAt: e.changed.includes('context')
            ? ((await compactAtOf($, e.context.window)) ?? was?.compactAt)
            : was?.compactAt,
        context: e.context.percent,
        fiveHour: w
            ? {
                  resetsAt,
                  used: Number(spent?.used_percentage ?? w.percentUsed),
              }
            : was?.fiveHour,
        minute: was?.minute,
        note: was?.note,
    };
    // a write redraws the band, so only a reading that moved is written
    if (JSON.stringify(meter) !== JSON.stringify(was))
        await $.state.set(METER, meter).catch(() => undefined);
}

export async function meterNow($: EngineInterface) {
    return (await $.state.get(METER)).value;
}

export async function forgetContext($: EngineInterface, sid: string) {
    await $.store.delete(CONTEXT + sid);
}

export function resetUsage() {
    respondedAt = undefined;
    refusedAt = undefined;
    compactTrail = [];
    weekMovedAt = undefined;
    weekSeen = undefined;
}

type UsageWindow = {
    read_at?: number;
    refused_at?: number;
    resets_at?: unknown;
    used_percentage?: unknown;
} | null;
type WeekRead = { at: number; resets?: number; used?: number };
type UsageFile = {
    rate_limits?: { five_hour?: UsageWindow; seven_day?: UsageWindow };
    written_at?: unknown;
};
