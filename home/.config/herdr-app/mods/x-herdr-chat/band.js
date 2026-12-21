// the thread's band in the quill, as pure steps: the facts orbit publishes to herdr's shared state, one thread's
// share of them, and whether they are too old to show as live

import { PENDING_MS } from './band-press.js';
import { emoji } from './emoji.js';
import { fivePace } from './five-hour.js';
import { THREADS_STALE_MS } from './thread-facts.js';

/** @typedef {{ context: number | null, wait: string | null, week: number | null, isStale: boolean }} Band */

/**
 * @param {unknown} value what `shared(THREADS_KEY)` holds
 * @param {number | null | undefined} pid the chat's thread
 * @param {number} now
 * @returns {Band}
 */
export function bandOf(value, pid, now) {
    const deck =
        /** @type {{ at?: unknown, threads?: Record<string, any> } | null} */ (
            value
        );
    const thread = pid == null ? null : deck?.threads?.[String(pid)];
    if (!thread || typeof deck?.at !== 'number')
        return { context: null, isStale: false, wait: null, week: null };
    const num = (/** @type {unknown} */ n) =>
        typeof n === 'number' ? n : null;
    return {
        context: num(thread.context),
        isStale: now - deck.at > THREADS_STALE_MS,
        wait:
            typeof thread.wait === 'string' && thread.wait ? thread.wait : null,
        week: num(thread.week),
    };
}

/**
 * the bar's status for the chat's thread: working or idle from its state file as the deck publishes it, so a thread
 * that only waits shows no spinner; herdr's status for a block, and while no file names the thread
 * @param {unknown} value what `shared(THREADS_KEY)` holds @param {number | null | undefined} pid
 * @param {string} herdrStatus the thread's status in herdr's `agents()` @param {number} now
 * @returns {string} a deck that stopped publishing leaves herdr's status, never a frozen spinner
 */
export function bandStatus(value, pid, herdrStatus, now) {
    if (herdrStatus === 'blocked') return herdrStatus;
    const deck =
        /** @type {{ at?: unknown, threads?: Record<string, any> } | null} */ (
            value
        );
    if (typeof deck?.at !== 'number' || now - deck.at > THREADS_STALE_MS)
        return herdrStatus;
    const state = pid == null ? undefined : deck.threads?.[String(pid)]?.state;
    if (state === 'working') return 'working';
    return state === 'waiting' || state === 'idle' ? 'idle' : herdrStatus;
}

/**
 * no turn runs: the deck's idle, or herdr's own «done» or «idle» where no fresh deck names the thread, so a hot grade
 * wakes it rather than waiting in a row no turn takes (FRM-722) @param {string} status what `bandStatus` read
 */
export const isIdleStatus = (status) => status === 'idle' || status === 'done';

// the state card's line over the quill (PK-384): what the turn does, or, idle, the wait row it replaced
/** @param {{ isWorking: boolean, isBlocked?: boolean, isStuck?: boolean, msg?: string | null, wait?: string | null }} at @returns {string} */
export function stateLine({ isWorking, isBlocked, isStuck, msg, wait }) {
    if (isBlocked) return 'waiting on you';
    if (isStuck)
        return "still working: esc only stops Claude's own turn, not a background task (like /code-review). stop that in the terminal.";
    if (isWorking) return msg || 'working…';
    // a wait leads with 🔭, as every wait line does (dima, 15 Dec)
    if (!wait) return 'idle';
    return wait.startsWith('🔭') ? wait : `🔭 ${wait}`;
}

// what the status in the text box's bottom bar draws beside its line (FRM-610): a spinner or an idle ring, the turn
// clock, and Stop, which a stuck turn hides since Esc cannot stop a background task
/** @param {{ status: string, isStuck: boolean, hasTurnAt: boolean }} at */
export function stateParts({ status, isStuck, hasTurnAt }) {
    const isWorking = status === 'working';
    return {
        hasClock: isWorking && hasTurnAt,
        hasStop: isWorking && !isStuck,
        mark: isWorking ? 'spinner' : 'ring',
    };
}

/** a running turn's length in whole minutes: «<1 min», «4 min», «1 h 05 min» @param {number} ms */
export const turnClock = (ms) => {
    const m = Math.max(0, Math.floor(ms / 60000));
    if (m < 1) return '<1 min';
    return m < 60
        ? `${m} min`
        : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
};

// the number beside a meter: the week rounds up as the desktop app's usage page does (FRM-720), the context to nearest
/** @param {string} name @param {number | null} pct */
export const meterNumber = (name, pct) =>
    pct == null
        ? '—'
        : `${name === 'week' ? Math.ceil(pct) : Math.round(pct)}%`;

/** @typedef {{ name: string, pct: number | null, isOver?: boolean, pace?: number | null }} MeterRow `pace`: ⛽'s share of the window gone */

/**
 * the band's meters top to bottom: the 5h window (his W4: «on top as the third bar»), then context, then the week; its
 * pace number rides the status bar (his 14:28 shot)
 * @param {{ context: number | null, week: number | null }} meters @param {import('./five-hour.js').FiveHour | null} five
 * @returns {MeterRow[]}
 */
export function meterRows(meters, five) {
    /** @type {MeterRow[]} */
    const rows = [];
    if (five)
        rows.push({
            isOver: fivePace(five).isOver,
            name: '5h',
            pace: five.pace,
            pct: five.pct,
        });
    rows.push({ name: 'ctx', pct: meters.context });
    rows.push({ name: 'week', pct: meters.week });
    return rows;
}

/**
 * the account's week from the usage file the statusline writes, for a view with no thread to read it from: 0 once its
 * window reset, null when the file holds none
 * @param {any} file the parsed usage file @param {number} now
 */
export function weekOf(file, now) {
    const week = file?.rate_limits?.seven_day;
    if (typeof week?.used_percentage !== 'number') return null;
    return typeof week.resets_at === 'number' && week.resets_at * 1000 <= now
        ? 0
        : week.used_percentage;
}

/** @typedef {{ from: number, to: number, hue: 'mint' | 'lilac' | 'amber' | 'coral' | 'sea' }} MeterPart a stretch of a meter's fill, in % */

/**
 * a meter's fill, left to right, as T8 draws it: ⛽ mint, all coral once the spend runs past the pace; 🧠 lilac to the
 * second wind's heads-up line, amber to its must line, coral past it; 🫙 sea, whatever it holds
 * @param {MeterRow} row @param {import('./wind-lines.js').Wind} wind @returns {MeterPart[]}
 */
export function meterParts(row, wind) {
    const share = Math.max(0, Math.min(row.pct ?? 0, 100));
    if (share === 0) return [];
    if (row.name === '5h')
        return [{ from: 0, hue: row.isOver ? 'coral' : 'mint', to: share }];
    if (row.name !== 'ctx') return [{ from: 0, hue: 'sea', to: share }];
    /** @type {MeterPart[]} */
    const parts = [{ from: 0, hue: 'lilac', to: Math.min(share, wind.notice) }];
    if (share > wind.notice)
        parts.push({
            from: wind.notice,
            hue: 'amber',
            to: Math.min(share, wind.must),
        });
    if (share > wind.must)
        parts.push({ from: wind.must, hue: 'coral', to: share });
    return parts;
}

/** @typedef {{ at: number, shift: number, ink: string }} MeterMark a mark at `at` %, moved `shift` px, its ink's alpha as two hex digits */

/**
 * a meter's marks: ⛽ a fifth of the window each, 🧠 the second wind's two lines, 🫙 none. T8 lays each later 🧠
 * stretch a pixel over the one before, so its line sits a pixel further left, on that seam
 * @param {MeterRow} row @param {import('./wind-lines.js').Wind} wind @returns {MeterMark[]}
 */
export function meterMarks(row, wind) {
    if (row.name === '5h')
        return [20, 40, 60, 80].map((at) => ({ at, ink: '6b', shift: 0 }));
    if (row.name !== 'ctx' || row.pct == null) return [];
    return [
        { at: wind.notice, ink: '9e', shift: -1 },
        { at: wind.must, ink: '9e', shift: -2 },
    ];
}

/**
 * the number turns red past its limit: ⛽ over the pace, 🧠 past the second wind's must line, 🫙 past his row
 * @param {MeterRow} row @param {import('./wind-lines.js').Wind} wind @param {number} weekWarn
 */
export function isMeterOver(row, wind, weekWarn) {
    if (row.pct == null) return false;
    if (row.name === '5h') return row.isOver === true;
    return row.name === 'ctx' ? row.pct >= wind.must : row.pct >= weekWarn;
}

// the row shows the number; the tooltip names what the bar measures (his 17:18 shot: «remove % in tool tip»)
/** @type {Record<string, string>} */
const METER_WHAT = {
    '5h': 'usage: 5-hour window',
    ctx: 'thread context',
    week: 'usage: weekly',
};
/** @param {string} name @param {number | null} pct */
export const meterTip = (name, pct) =>
    pct == null
        ? `${METER_WHAT[name] ?? name}: not read yet`
        : (METER_WHAT[name] ?? name);

// T11's ledge under the quill: 48 px tall, its top 10 px under the quill, 12 px in from each side of it
export const LEDGE = { height: 48, inset: 12, under: 10 };
// the band and the quill stand this far in from the column, one width: the quill sits under the meters, never past
// them (dima, 15 Dec 13:45; T8 drew the band 16 px narrower than the quill)
export const DOCK_INSET = 16;

// the operator override's store, the one x-mod-guard, the stash and `x` read
export const OVERRIDE_STORE = '.local/state/x/operator-override.json';

/** @typedef {{ isOn: boolean, since?: string }} Override */
/** @typedef {{ key: string, emoji: string, word: string, isOn: boolean, isLive: boolean, isPending: boolean, tip: string, isNear?: boolean }} BandButton `isNear`: the 🐦‍🔥's glow, its thread past the wind's heads-up */

/**
 * the prs grant as `x` reads it: on when someone stands behind it and its until, if any, is still ahead
 * @param {unknown} store the parsed override store
 * @param {number} now
 * @returns {Override}
 */
export function overrideOf(store, now) {
    const prs = /** @type {any} */ (store)?.prs;
    if (!prs || typeof prs.by !== 'string' || !prs.by) return { isOn: false };
    if (prs.until && !(Date.parse(prs.until) > now)) return { isOn: false };
    return { isOn: true, since: prs.at };
}

// x-mod-stash writes each thread's drawn state to `<STATE_DIR>/<sid>.json` and the fleet-wide afk and waker to
// `fleet.json` beside them; the band writes its presses to PRESS_FILE, which only it may write (the guard's
// `press-write` rule) and the stash reads at its 4 s poll (FRM-568)
export const STATE_DIR = '.claude/shelf/herdr-state';

/** @typedef {import('./band-press.js').PressKey} PressKey */
/** @typedef {{ hot: { since: number } | null, wind: string | null, context?: number | null }} ThreadState `context`: how full, in %, as the stash last wrote it */
/** @typedef {{ at: number, on: boolean, isTyped?: boolean }} Press `isTyped`: his first letter asked AFK off, no button did */
/** @typedef {Partial<Record<PressKey, Press>>} Pending */
/** `from`: since when AFK is in effect, its grace over, as the stash reckons it @typedef {{ afk: { at: number | null, on: boolean, from?: number | null }, waker: { at: number | null, on: boolean } }} FleetState */

/** @param {number | null | undefined} ms */
const clock = (ms) =>
    typeof ms === 'number' ? new Date(ms).toTimeString().slice(0, 5) : null;

// the cc band's emoji per wind state (x-mod-stash `WIND_EMOJI`, register.tsx), so both bands draw one lifecycle; no
// wind draws the bird
/** @type {Record<string, string>} */
const WIND_EMOJI = {
    asked: '🥚',
    cancelled: '↩️',
    refreshing: '🌀',
    refused: '🛑',
    writing: '✍️',
};
/** @type {Record<string, string>} */
const WIND_SAY = {
    asked: 'asked',
    cancelled: 'cancelled',
    refreshing: 'compacting',
    refused: 'refused',
    writing: 'writing its handoff',
};

/**
 * the band's states once the shown thread is another one: the fleet's facts stay, the old thread's go, so no button
 * shows or presses a thread that is no longer on screen
 * @template {{ thread: unknown, presses: unknown }} S
 * @param {S} states
 * @param {boolean} isShown the states were read for the thread shown now
 * @returns {S}
 */
export const statesShown = (states, isShown) =>
    isShown ? states : { ...states, presses: {}, thread: null };

// the auto second wind's heads-up line as x-mod-stash applies it (`applied.wind-notice`, his «stash.wind.notice» row)
export const WIND_STORE = '.claude/shelf/second-wind.json';

/** the heads-up line, in % context, from the store's text; none when it holds no number @param {string | null} text */
export function windNoticeOf(text) {
    try {
        const at = JSON.parse(text ?? '')?.applied?.['wind-notice'];
        return typeof at === 'number' ? at : null;
    } catch {
        return null;
    }
}

// a wind on its way: its own emoji shows it, so no glow
const WIND_RUNNING = new Set(['asked', 'writing', 'refreshing']);

// x-mod-stash's door for a session's 🍃 key, run in frame: `bun --silent mods:set second-wind-auto <sid> [on|off]`
export const AUTO_WIND_DOOR = ['--silent', 'mods:set', 'second-wind-auto'];

/**
 * the door's answer for one session, `<sid> on|off`; anything else reads unknown
 * @param {string} stdout
 * @param {string} sid
 * @returns {boolean | null}
 */
export function autoWindOf(stdout, sid) {
    for (const line of stdout.split('\n')) {
        if (line === `${sid} on`) return true;
        if (line === `${sid} off`) return false;
    }
    return null;
}

/**
 * a session's 🍃: with `on` it writes through the door first, and what comes back is always the door's own read.
 * a failed write rejects; after a write, a failed read-back is unknown (null), since the key did change
 * @param {(args: string[]) => Promise<string>} door runs the door with these arguments, resolves with its stdout
 * @param {string} sid
 * @param {boolean} [on]
 * @returns {Promise<boolean | null>}
 */
export async function autoWind(door, sid, on) {
    if (on === undefined) return autoWindOf(await door([sid]), sid);
    await door([sid, on ? 'on' : 'off']);
    try {
        return autoWindOf(await door([sid]), sid);
    } catch {
        // the key did change: unknown, and the band's next read asks again
        return null;
    }
}

/** @typedef {{ at: number, flips: number, on: boolean | null, sid: string }} AutoWind */

/**
 * every thread's 🍃 by session id, after a read of one: a flip of that thread made since the read started wins,
 * since the read asked before it; no other thread's entry moves
 * @param {Map<string, AutoWind>} all
 * @param {string} sid
 * @param {boolean | null} on
 * @param {number} flipsAtStart
 * @param {number} at
 * @returns {Map<string, AutoWind>}
 */
export function autoWindAfterRead(all, sid, on, flipsAtStart, at) {
    const flips = all.get(sid)?.flips ?? 0;
    if (flips !== flipsAtStart) return all;
    return new Map(all).set(sid, { at, flips, on, sid });
}

/**
 * every thread's 🍃 after a flip of one landed: only that thread's entry changes, whichever thread is shown by now
 * @param {Map<string, AutoWind>} all
 * @param {string} sid
 * @param {boolean | null} on what the door read back
 * @param {number} at
 * @returns {Map<string, AutoWind>}
 */
export const autoWindFlipped = (all, sid, on, at) =>
    new Map(all).set(sid, {
        at,
        flips: (all.get(sid)?.flips ?? 0) + 1,
        on,
        sid,
    });

/**
 * the row right of «wait», in his order (his crop, 20:59; board last, 21:02): only a button whose press herdr can prove
 * is live; each draws as its emoji alone, its tooltip its name and no press explanation (dima, 23:08). wind, hot, waker
 * and AFK read on from what the stash wrote; a press it has not answered yet shows the state it asked for
 * 🍃 reads its key through the stash's own door (`autoWind`), so it stays greyed until that door answered
 * the 🐦‍🔥 glows once its thread is past the auto wind's heads-up with its 🍃 on, until a wind runs (FRM-620:W47)
 * @param {{ isDeckShown: boolean, override: Override, thread?: ThreadState | null, fleet?: FleetState | null, pending?: Pending, autoWind?: boolean | null, hasAutoWind?: boolean, windNotice?: number | null }} state
 * @returns {BandButton[]}
 */
export function bandButtons({
    isDeckShown,
    override,
    thread = null,
    fleet = null,
    pending = {},
    autoWind = null,
    hasAutoWind = true,
    windNotice = null,
}) {
    const asked = pending.wind;
    const wind = asked ? (asked.on ? 'asked' : null) : (thread?.wind ?? null);
    const context = thread?.context;
    const isNear =
        hasAutoWind &&
        autoWind === true &&
        typeof context === 'number' &&
        typeof windNotice === 'number' &&
        context >= windNotice &&
        !WIND_RUNNING.has(wind ?? '');
    const hotSince = clock(thread?.hot?.since);
    /** @type {Record<PressKey, { isLive: boolean, isOn: boolean, tip: string }>} */
    const four = {
        afk: {
            isLive: Boolean(fleet),
            isOn: fleet?.afk?.on === true,
            tip: 'afk',
        },
        hot: {
            isLive: Boolean(thread),
            isOn: Boolean(thread?.hot),
            tip:
                thread?.hot && hotSince
                    ? `keep hot: on since ${hotSince}`
                    : 'keep hot',
        },
        // his operator override for prs: the store x-mod-guard writes, flipped by his press through the stash (o95)
        override: {
            isLive: true,
            isOn: override.isOn,
            tip: 'operator override',
        },
        waker: {
            isLive: Boolean(fleet),
            isOn: fleet?.waker?.on === true,
            tip: 'waker',
        },
        wind: {
            isLive: Boolean(thread),
            isOn: wind === 'asked' || wind === 'writing',
            tip:
                wind && WIND_SAY[wind]
                    ? `second wind: ${WIND_SAY[wind]}`
                    : 'second wind',
        },
    };
    /** @param {PressKey} key @param {string} emoji @param {string} word */
    const pressable = (key, emoji, word) => {
        const b = four[key];
        const press = pending[key];
        return {
            emoji,
            isLive: b.isLive,
            isOn: press ? press.on : b.isOn,
            isPending: Boolean(press),
            key,
            tip: press && key === 'hot' ? 'keep hot' : b.tip,
            word,
        };
    };
    return (
        [
            {
                ...pressable(
                    'wind',
                    (wind && WIND_EMOJI[wind]) ?? emoji('second-wind'),
                    'wind',
                ),
                isNear,
            },
            {
                emoji: '🍃',
                isLive: Boolean(thread) && autoWind !== null,
                isOn: autoWind === true,
                key: 'auto',
                tip: 'second wind auto',
                word: 'second wind auto',
            },
            pressable('hot', emoji('keep-hot'), 'hot'),
            pressable('waker', '⏰', 'waker'),
            pressable('afk', '💨', 'AFK'),
            pressable('override', '🔓', 'override'),
            {
                emoji: '🎛️',
                isLive: true,
                key: 'settings',
                tip: 'settings',
                word: 'settings',
            },
            {
                emoji: '🚦',
                isLive: true,
                isOn: isDeckShown,
                key: 'board',
                tip: 'deck',
                word: 'deck',
            },
        ]
            // with auto second wind off for the fleet no thread's 🍃 does anything, so it leaves the band, as on the cc band
            .filter((b) => hasAutoWind || b.key !== 'auto')
            .map((b) => ({
                isOn: false,
                isPending: false,
                ...b,
            }))
    );
}

// a letter's press waits longer than a button's: an idle stash reads the file every 30 s, and the light must not come
// back before that read
const TYPED_WAIT_MS = 35 * 1000;

/** @param {Press} p @param {number} now */
const isWaiting = (p, now) =>
    now - p.at < (p.isTyped ? TYPED_WAIT_MS : PENDING_MS);

/**
 * the stash will end AFK on a letter typed now: inside the grace it keeps it on, so the light stays
 * @param {FleetState | null} fleet @param {number} at
 */
export const isAfkEndedAt = (fleet, at) =>
    fleet?.afk?.on === true &&
    typeof fleet.afk.from === 'number' &&
    at >= fleet.afk.from;

/**
 * the presses still waiting on the stash: the band's own and the press file's, the newest per button, less each one
 * the state already reads and each past its wait, so the deck's press and the band's draw the same
 * @param {Pending} own @param {Pending} fromFile
 * @param {BandButton[]} read the buttons as the state alone reads them
 * @param {number} now
 * @param {FleetState | null} [fleet] a letter's press counts only where it ends AFK
 * @returns {Pending}
 */
export function pressesWaiting(own, fromFile, read, now, fleet = null) {
    /** @type {Pending} */
    const merged = {};
    for (const [key, p] of [fromFile, own].flatMap(Object.entries)) {
        if (p.isTyped && !isAfkEndedAt(fleet, p.at)) continue;
        const k = /** @type {PressKey} */ (key);
        if (!merged[k] || p.at > merged[k].at) merged[k] = p;
    }
    /** @type {Pending} */
    const left = {};
    for (const [key, p] of Object.entries(merged)) {
        const b = read.find((x) => x.key === key);
        if (b && b.isOn !== p.on && isWaiting(p, now))
            left[/** @type {PressKey} */ (key)] = p;
    }
    return left;
}

/**
 * the presses not yet answered, read from the press file itself, so a press on the deck or on any band draws here
 * too: per button the newest line, wind and hot only for this thread
 * @param {string | null} text
 * @param {string | null | undefined} sid
 * @param {number} now
 * @returns {Pending}
 */
export function pendingOf(text, sid, now) {
    /** @type {Pending} */
    const pending = {};
    for (const line of (text ?? '').split('\n')) {
        let p;
        try {
            p = JSON.parse(line);
        } catch {
            continue;
        }
        const isTyped = p?.button === 'afk-typed';
        const key = /** @type {PressKey} */ (isTyped ? 'afk' : p?.button);
        if (!['wind', 'hot', 'waker', 'afk', 'override'].includes(key))
            continue;
        if ((key === 'wind' || key === 'hot') && p.sid !== sid) continue;
        if (typeof p.at !== 'number') continue;
        const press = {
            at: p.at,
            on: p.on === true,
            ...(isTyped ? { isTyped } : {}),
        };
        if (!isWaiting(press, now)) continue;
        if (!pending[key] || p.at > pending[key].at) pending[key] = press;
    }
    return pending;
}
