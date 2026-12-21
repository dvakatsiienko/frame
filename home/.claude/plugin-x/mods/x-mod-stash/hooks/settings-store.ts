import type { EngineInterface } from 'claude-code';

import { emoji } from './emoji-names.ts';
import { PLAN_MAX } from './orbit.ts';
import { PACE_SETTINGS, windPairRefusal } from './pace.ts';
import { isBgSelf } from './session-identity.ts';
import { tickForget, tickRead } from './tick-reads.ts';
import { resetObject } from './util.ts';

// the 🎛️ settings: every switch, knob and part in one table each, their store keys, and the one reader and writer of each;
// a leaf: it imports no feature, so any module reads a switch; herdr's rows reach it through herdr-settings.ts

// the board's colour MVP: one fleet-wide 🎛️ switch, off by default (FRM-329)
const COLOUR = 'board-colour';
// the row's ctx meter as a ring (C) or the % with a thin bar under it (B): dima keeps both, a 🎛️ switch picks (10-13 17:00)
const CTX_RING_KEY = 'ctx-ring';
// the 🎛️ «bars breathe all the time»: the bars breathe idle too, while dima refines the look (2026-10-11 12:20); off by default
const BREATH_PREVIEW = 'breath-preview';
// the 🎛️ knobs (FRM-391 slice 06), fleet-wide in stash's store like the switches: a missing key is the default
const BREATHE = 'breathe';
const BREATH_SPEED = 'breath-speed';
const PHASE_LINES = 'phase-lines';
// x-mod-guard reads this key from stash's store file: true drops its rewrite, hint and delegate notes, never a refusal
const GUARD_SILENT = 'guard-silent';
// quiet comms on or off, one switch for 🎛️ and `/quiet` alike; on by default, `off` is the revert (dima, 16:53)
export const QUIET_ON = 'quiet-comms';
// one switch per push kind, in 🎛️'s quiet card: a kind off holds like an untagged line
export const QUIET_KINDS = [
    {
        cost: "off: a member's question waits for clio's next turn",
        kind: 'ask',
        name: 'quietAsk',
    },
    {
        cost: "off: every [done], a final one too, waits for clio's next turn, never pushed past its wait, and a held [done] is not counted toward her due siesta",
        kind: 'done',
        name: 'quietDone',
    },
    {
        cost: "off: an [escalate] waits for clio's next turn, a stuck member's too",
        kind: 'escalate',
        name: 'quietEscalate',
    },
] as const;
export const SPEED = { max: 5, min: 0.1, of: 0.5 } as const;
const LINES = { isWhole: true, max: 7, min: 5 } as const;
// how long held member pings wait before the hidden idle append, in minutes (dima, 16:53: 10 by default, maybe 15)
const QUIET_WAIT = 'quiet-wait';
const WAIT = { max: 60, min: 1 } as const;
// 💨's quiet grace, in seconds (FRM-751:W4)
const AFK_GRACE = 'afk-grace';
// every 🎛️ knob in one table: its store key and its default; a number knob its range too. a missing or broken value reads
// as the default, and every read and write goes through readSwitch, readNumber, flipKnob and setKnobNumber
export const SWITCHES = {
    always: { key: BREATH_PREVIEW, of: false },
    breathe: { key: BREATHE, of: true },
    colour: { key: COLOUR, of: false },
    quiet: { key: QUIET_ON, of: true },
    quietAsk: { key: 'quiet-ask', of: true },
    quietDone: { key: 'quiet-done', of: true },
    quietEscalate: { key: 'quiet-escalate', of: true },
    ring: { key: CTX_RING_KEY, of: true },
    silent: { key: GUARD_SILENT, of: false },
} as const;
const settingOf = (key: keyof typeof PACE_SETTINGS) => ({
    key,
    of: PACE_SETTINGS[key].of,
    range: { max: PACE_SETTINGS[key].max, min: PACE_SETTINGS[key].min },
});
export const NUMBERS = {
    'afk-grace': { key: AFK_GRACE, of: 30, range: { max: 600, min: 5 } },
    'hot-hours': settingOf('hot-hours'),
    'hot-late': settingOf('hot-late'),
    'hot-minutes': settingOf('hot-minutes'),
    lines: { key: PHASE_LINES, of: PLAN_MAX, range: LINES },
    'pace-burn': settingOf('pace-burn'),
    'pace-over': settingOf('pace-over'),
    'pace-park': settingOf('pace-park'),
    'pace-stop': settingOf('pace-stop'),
    'pace-under': settingOf('pace-under'),
    quietWait: { key: QUIET_WAIT, of: 10, range: WAIT },
    speed: { key: BREATH_SPEED, of: SPEED.of, range: SPEED },
    'wind-at': settingOf('wind-at'),
    'wind-notice': settingOf('wind-notice'),
} as const;
export type SwitchName = keyof typeof SWITCHES;
export type NumberName = keyof typeof NUMBERS;
// the 🎛️ settings (FRM-391 slice 05): one show/hide switch per part, in the store every session reads and the poll
// re-reads, so a flip reaches every band within one poll; a missing key is shown
export const SHOWN = 'shown';
// the parts dima approved (o2, 2026-10-11 13:15), grouped by where they draw; a mod's own parts, so a new one joins here
export const PARTS = [
    { group: 'stash · band', key: 'stash.pace', label: '🔋 🪫 pace gap' },
    {
        group: 'stash · band',
        key: 'stash.reset',
        label: '⏳ time to the 5h reset',
    },
    { group: 'stash · band', key: 'stash.wait', label: '🔭 wait line' },
    {
        group: 'stash · band',
        key: 'stash.hot',
        get label() {
            return `${emoji('keep-hot')} keep-hot`;
        },
    },
    { group: 'stash · band', key: 'stash.waker', label: '⏰ waker' },
    {
        group: 'stash · band',
        key: 'stash.pace-watch',
        label: '🔋 pace watch: all sessions',
    },
    {
        group: 'stash · band',
        key: 'stash.afk',
        get label() {
            return `${emoji('afk')} afk`;
        },
    },
    { group: 'stash · band', key: 'stash.board', label: '🚦 board button' },
    {
        group: 'stash · band',
        key: 'stash.5h',
        get label() {
            return `${emoji('usage-5h')} 5h bar (desktop)`;
        },
    },
    { group: 'stash · band', key: 'stash.ctx', label: '🧠 ctx bar (desktop)' },
    { group: 'stash · board', key: 'stash.orbit', label: '🪐 orbit asks' },
    {
        group: 'stash · board',
        key: 'stash.joins',
        get label() {
            return `${emoji('pitcher-pitch')} herdr joins`;
        },
    },
    {
        group: 'stash · board',
        key: 'stash.reactions',
        label: '🫟 reactions: react and unreact',
    },
    {
        group: 'stash · board',
        key: 'stash.rounds',
        label: "a lane's round count and its stop line",
    },
    { group: 'stash · board', key: 'stash.phases', label: '🌔 phases' },
    { group: 'stash · board', key: 'stash.glide', label: '🛼 glide' },
    {
        group: 'stash · board',
        key: 'stash.seat',
        label: '🪑 a seat switch: its line mid-turn, the thread renamed',
    },
    {
        group: 'stash · board',
        key: 'stash.speak',
        label: '🔊 ⏯️ ⏹️ speak buttons',
    },
    {
        group: 'stash · board',
        key: 'stash.rowmeta',
        label: 'session rows: model, effort and wait',
    },
    {
        group: 'stash · board',
        key: 'stash.boot',
        label: '🥾 boot keeps going after a spawn',
    },
    {
        group: 'stash · board',
        key: 'stash.second-wind',
        get label() {
            return `${emoji('second-wind')} second wind`;
        },
    },
    {
        group: 'stash · band',
        key: 'stash.second-wind-auto',
        label: '🍃 second wind auto',
    },
    {
        group: 'stash · replies',
        key: 'stash.bullets',
        label: '·-lists drawn as bullets',
    },
    {
        group: 'stash · replies',
        key: 'stash.boldwords',
        label: 'fleet words bold with their badge',
    },
    {
        group: 'stash · replies',
        key: 'stash.circled',
        label: '①②③ drawn as numbered lines',
    },
    {
        group: 'stash · replies',
        key: 'stash.tickets',
        label: 'bare ticket ids drawn as links',
    },
    {
        group: 'stash · replies',
        key: 'stash.waitaside',
        label: "a 🔭 line's (aside) dropped",
    },
    {
        group: 'stash · replies',
        key: 'stash.cost',
        label: '💵 cost questions read model-cards.md',
    },
    {
        group: 'stash · board',
        key: 'stash.events',
        label: '📊 turn log: one row per turn, for x fleet stats',
    },
] as const;
export type PartKey = (typeof PARTS)[number]['key'];
export type IsPartOn = (key: PartKey) => boolean;
// the 🎛️ part switches as this session last read them, and whether its 🎛️ pane is open; one owner, read through
// `settings`, changed through the functions below
const loaded = (): {
    isSettingsOpen: boolean;
    shown: Record<string, boolean>;
} => ({ isSettingsOpen: false, shown: {} });
const state = loaded();
export const settings: Readonly<typeof state> = state;

export async function refreshShown($: EngineInterface) {
    state.shown = shownOf(await shownRead($));
}

// every reader of the parts goes through here, so a poll tick asks the store once
function shownRead($: EngineInterface) {
    return tickRead(SHOWN, () => $.store.get(SHOWN).catch(() => undefined));
}

export function setSettingsOpen(isOpen: boolean) {
    state.isSettingsOpen = isOpen;
}

// herdr's settings rows (`~/.claude/shelf/herdr-settings/settings.json`, `{ rows, v }`), written by herdr alone: the one
// reader, called at each poll, so an edit there counts at the next read
export async function herdrRows($: EngineInterface, home: string) {
    const raw = await $.fs
        .read(`${home}/.claude/shelf/herdr-settings/settings.json`)
        .catch(() => undefined);
    try {
        const { rows } = JSON.parse(raw ?? '') as { rows?: unknown };
        return rows && typeof rows === 'object'
            ? (rows as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
}
export async function herdrRow($: EngineInterface, home: string, key: string) {
    return (await herdrRows($, home))[key];
}

// the store's switches, any non-boolean dropped: a broken value never hides a part
// the assumed section left with its list (FRM-708): a switch still stored for it drops at the next write
const RETIRED_PART = 'stash.assumed';
export function shownOf(v: unknown): Record<string, boolean> {
    if (!v || typeof v !== 'object') return {};
    return Object.fromEntries(
        Object.entries(v).filter(
            ([key, on]) => typeof on === 'boolean' && key !== RETIRED_PART,
        ),
    );
}

// a part hidden in 🎛️ settings is off for the model too (dima, 10-12); read fresh, since another session may have
// flipped it since this one's poll: fresh as of the running tick's first read, when a tick runs
export async function partsShown($: EngineInterface): Promise<IsPartOn> {
    const now = shownOf(await shownRead($));
    return (key) => now[key] !== false;
}

// the parts whose notes this session's own turns carry: a --bg session draws no board, so 🌔 phases is off in it (FRM-540)
export async function turnParts($: EngineInterface): Promise<IsPartOn> {
    const isOn = await partsShown($);
    const isPhasesOff =
        isOn('stash.phases') && (await isBgSelf($).catch(() => false));
    return (key) => !(isPhasesOff && key === 'stash.phases') && isOn(key);
}

// re-read before the write: another session may have flipped a part since this one's poll
export async function flipPart(
    $: EngineInterface,
    key: string,
    redraw: () => Promise<void>,
) {
    const now = shownOf(await $.store.get(SHOWN).catch(() => undefined));
    state.shown = { ...now, [key]: now[key] === false };
    await $.store.set(SHOWN, state.shown);
    tickForget(SHOWN);
    await redraw();
}

// a 🎛️ number knob's value: a whole or decimal number inside its range, else undefined — a half-typed «0.» or an out of
// range «8» on the way to nothing is never applied
function numberOf(
    v: unknown,
    range: { min: number; max: number; isWhole?: boolean },
) {
    const text =
        typeof v === 'number'
            ? String(v)
            : typeof v === 'string'
              ? v.trim()
              : '';
    if (!(range.isWhole ? /^\d+$/ : /^\d+(\.\d+)?$/).test(text))
        return undefined;
    const n = Number(text);
    return n >= range.min && n <= range.max ? n : undefined;
}

export async function readSwitch($: EngineInterface, name: SwitchName) {
    const v = await $.store.get(SWITCHES[name].key).catch(() => undefined);
    return typeof v === 'boolean' ? v : SWITCHES[name].of;
}

// x-mod-guard reads the 🎛️ «guard verdicts» knob from this session's $.state, one key, never this mod's whole store file
// (FRM-703 H10); a press mirrors it at once, the poll within a tick of a change made elsewhere
const GUARD_SILENT_STATE = {
    key: 'guard-silent',
    plugin: 'x-mod-stash',
} as const;
export async function mirrorGuardSilent($: EngineInterface) {
    const isSilent = await readSwitch($, 'silent');
    if ((await $.state.get(GUARD_SILENT_STATE)).value !== isSilent)
        await $.state.set(GUARD_SILENT_STATE, isSilent);
}

export async function readNumber($: EngineInterface, name: NumberName) {
    const { key, of, range } = NUMBERS[name];
    return numberOf(await $.store.get(key).catch(() => undefined), range) ?? of;
}

// the only code that writes a switch's key (the hunt's A2-13)
export async function writeSwitch(
    $: EngineInterface,
    name: SwitchName,
    isOn: boolean,
) {
    await $.store.set(SWITCHES[name].key, isOn);
    if (name === 'silent') await mirrorGuardSilent($);
}

// the one door for every switch: a 🎛️ press and its slash command alike; the board's colour rides the view, so it
// republishes at once instead of at the next poll
export async function flipKnob(
    $: EngineInterface,
    name: SwitchName,
    redraw: () => Promise<void>,
) {
    const isOn = !(await readSwitch($, name));
    await writeSwitch($, name, isOn);
    if (name === 'colour' || name === 'ring') await redraw();
    $.ui.invalidate('ui.render');
    return isOn;
}

// a wind number the notice-below-wind rule refused, by knob, with the rule's reason: drawn under its field until a value
// saves (FRM-583:W37 «it should show»)
export const knobRefusals = new Map<string, string>();
// a keystroke saves at once when it makes a valid value, and is never applied when it does not (exit 6)
export async function setKnobNumber(
    $: EngineInterface,
    name: NumberName,
    text: string,
) {
    const n = numberOf(text, NUMBERS[name].range);
    if (n === undefined) return;
    // the notice stays below the wind line, the rule mods:set holds too
    const lines = {
        'wind-at': await readNumber($, 'wind-at'),
        'wind-notice': await readNumber($, 'wind-notice'),
    };
    const refusal = windPairRefusal(lines, name, n);
    // a saved wind number settles the pair: the other field's reason quoted the old pair
    if (refusal) knobRefusals.set(name, refusal);
    else if (name in lines)
        for (const key of Object.keys(lines)) knobRefusals.delete(key);
    else knobRefusals.delete(name);
    if (!refusal) await $.store.set(NUMBERS[name].key, n);
    $.ui.invalidate('ui.render');
}

// a part switch herdr's row changed, written as a 🎛️ flip would
export async function setPartShown(
    $: EngineInterface,
    part: string,
    isOn: boolean,
) {
    const now = shownOf(await shownRead($));
    await $.store.set(SHOWN, { ...now, [part]: isOn });
    tickForget(SHOWN);
}
// a number knob's value read from outside 🎛️, inside its range or undefined
export function knobNumberOf(name: NumberName, v: unknown) {
    return numberOf(v, NUMBERS[name].range);
}
export async function saveKnobNumber(
    $: EngineInterface,
    name: NumberName,
    n: number,
) {
    await $.store.set(NUMBERS[name].key, n);
}

export function resetSettings() {
    resetObject(state, loaded());
    knobRefusals.clear();
}
export async function quietKindsOff($: EngineInterface) {
    const off: string[] = [];
    for (const { kind, name } of QUIET_KINDS)
        if (!(await readSwitch($, name))) off.push(kind);
    return off;
}
