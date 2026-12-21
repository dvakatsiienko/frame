// the 5h ladder's numbers and words, one place: pure, no `$`. acting on a line is clio's (`clio:shift` § the 5h ladder)

import { emoji } from './emoji-names.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const FIVE_HOUR_MS = 5 * HOUR;
// a new window's resume wave never reads as over pace
const FRESH_PACE = 10;
const STALE_MS = 10 * MIN;
// the same window, whatever the api's seconds do to its reset time
const SAME_WINDOW_MS = 10 * MIN;

// every number a 🎛️ row shows and `pnpm mods:set` writes, read at each poll; the store key is the name
export const WAKER_SETTINGS = {
    // a thread whose every turn for this long was a keep-hot ping cools (FRM-729:W14); a clio seat defaults to 24
    'hot-hours': {
        get label() {
            return `${emoji('keep-hot')} stop after, hours of pings only`;
        },
        max: 168,
        min: 1,
        of: 5,
    },
    'hot-late': {
        get label() {
            return `${emoji('keep-hot')} last ping, min before the reset`;
        },
        max: 60,
        min: 0,
        of: 45,
    },
    'hot-minutes': {
        get label() {
            return `${emoji('keep-hot')} ping every, min`;
        },
        max: 59,
        min: 1,
        of: 50,
    },
    'waker-burn': { label: '🔋 burn at, min left', max: 120, min: 0, of: 55 },
    'waker-over': { label: '🔋 park at, % over pace', max: 100, min: 1, of: 5 },
    'waker-park': { label: '🔋 park at, % used', max: 100, min: 1, of: 90 },
    'waker-stop': { label: '🔋 alarm at, % used', max: 100, min: 1, of: 95 },
    'waker-under': {
        label: '🔋 resume at, % under pace',
        max: 100,
        min: 0,
        of: 2,
    },
    'wind-at': {
        get label() {
            return `${emoji('second-wind')} wind at, % context`;
        },
        max: 90,
        min: 40,
        of: 65,
    },
    'wind-notice': {
        get label() {
            return `${emoji('second-wind')} notice at, % context`;
        },
        max: 90,
        min: 40,
        of: 55,
    },
} as const;

// the second wind's two lines: the notice stays below the wind (FRM-505); a store missing one reads its default
export function windPairRefusal(
    store: Record<string, unknown>,
    key: string,
    n: number,
) {
    if (key !== 'wind-at' && key !== 'wind-notice') return undefined;
    const read = (k: 'wind-at' | 'wind-notice') =>
        typeof store[k] === 'number'
            ? (store[k] as number)
            : WAKER_SETTINGS[k].of;
    const notice = key === 'wind-notice' ? n : read('wind-notice');
    const wind = key === 'wind-at' ? n : read('wind-at');
    return notice < wind
        ? undefined
        : `the notice line (${notice}) must sit below the wind line (${wind})`;
}

export const WAKER_KEYS = Object.keys(
    WAKER_SETTINGS,
) as (keyof typeof WAKER_SETTINGS)[];

const defaults = Object.fromEntries(
    Object.entries(WAKER_SETTINGS).map(([k, v]) => [k, v.of]),
) as WakerNumbers;

// the share of the window already gone, so a used % on pace keeps up exactly
export const paceOf = (resetsAt: number, now: number) =>
    Math.round(
        Math.min(100, Math.max(0, (1 - (resetsAt - now) / FIVE_HOUR_MS) * 100)),
    );

// the rung the meter is on now, highest first, `stored` the one the session last heard; `between` keeps the stored one, undefined
// only a turn writes the meter, and only a turn raises used %: an old file blocks the parks, never the resume, and a park
// it blocks stays `between`
export function wakerRung(
    { now, resetsAt, used, writtenAt }: PaceMeter,
    stored?: string,
    n: WakerNumbers = defaults,
) {
    const left = resetsAt - now;
    if (left <= 0 || writtenAt < resetsAt - FIVE_HOUR_MS) return undefined;
    const pace = paceOf(resetsAt, now);
    const over = used - pace;
    if (used >= n['waker-stop']) return 'stop';
    if (left <= n['waker-burn'] * MIN) return 'burn';
    if (used >= n['waker-park'] || over >= n['waker-over']) {
        if (now - writtenAt > STALE_MS || pace < FRESH_PACE) return 'between';
        return used >= n['waker-park'] ? 'park-used' : 'park-over';
    }
    return isRungParked(stored) && over <= -n['waker-under']
        ? 'resume'
        : 'between';
}

export const isRungParked = (rung: string | undefined) =>
    rung === 'park-over' || rung === 'park-used';

// the reset's own line waits on the rung the window ended on: an alarm (`stop`) or a park
export const isRungHeld = (rung: string | undefined) =>
    rung === 'stop' || isRungParked(rung);

export const isSameWindow = (a: number, b: number) =>
    Math.abs(a - b) < SAME_WINDOW_MS;

const ALARM_AGAIN_MS = 5 * MIN;
// `was`: the rung the session was told. an alarm ends the window's ladder, said once more when the meter still climbs
export function isLineDue(rung: WakerRung, m: PaceMeter, was?: WakerKept) {
    if (rung === 'between') return false;
    if (was?.rung !== 'stop') return rung !== was?.rung;
    return (
        rung === 'stop' &&
        !was.isAgain &&
        was.at !== undefined &&
        was.used !== undefined &&
        m.now - was.at >= ALARM_AGAIN_MS &&
        m.used >= was.used + 1
    );
}

// the rows Claude Code writes when a thread meets a limit, off its transcript's last stretch, the newest file of that id:
// `$1` home, `$2` session id
export const LIMIT_ROWS = [
    'f=$(ls -t "$1"/.claude/projects/*/"$2".jsonl 2>/dev/null | head -n 1)',
    '[ -n "$f" ] || exit 0',
    'tail -n 3000 "$f" | grep -e \'"usageLimitNote":\' -e \'"error":"rate_limit"\' | tail -n 20',
].join('\n');
const GRACE = '[Usage limit reached; a short grace allowance remains';

// the reset a thread that met the 5h limit waits for: a refused request names it; the grace note names no quota, so it
// counts for the window it was written in, and only while the weekly limit cannot be the one it means
export function limitResetOf(
    rows: string,
    now: number,
    window?: { isWeeklySpent: boolean; resetsAt: number },
) {
    let reset: number | undefined;
    for (const line of rows.split('\n')) {
        let row: LimitRow | null;
        try {
            row = JSON.parse(line);
        } catch {
            continue;
        }
        const quota = row?.quotaLimits;
        if (
            row?.type === 'assistant' &&
            row.error === 'rate_limit' &&
            quota?.rateLimitType === 'five_hour' &&
            typeof quota.resetsAt === 'number' &&
            quota.resetsAt * 1000 > now
        )
            reset = quota.resetsAt * 1000;
        if (row?.type !== 'user' || !window || window.isWeeklySpent) continue;
        const content = row.message?.content;
        const said = Array.isArray(content) ? content[0]?.text : content;
        const at = Date.parse(String(row.timestamp));
        if (
            typeof said === 'string' &&
            said.startsWith(GRACE) &&
            at > window.resetsAt - FIVE_HOUR_MS &&
            window.resetsAt > now
        )
            reset = window.resetsAt;
    }
    return reset;
}

// whom a park line is about, so nobody is parked twice: main clio everyone but tilde's, any other watcher its own
const membersOf = (isMain: boolean) =>
    isMain ? "everyone but tilde's members" : 'your own members';
const resetTime = (resetsAt: number) =>
    new Date(resetsAt).toTimeString().slice(0, 5);
// a line that only states the window: whom to resume is the reader's call (dima, 21 Dec)
const stateOf = (m: PaceMeter) =>
    `${m.used} % used, resets ${resetTime(m.resetsAt)}`;
// right after a reset the usage file still holds the old window, and nothing names the new one's reset yet
export const wakerNewWindow = (reset: number, m?: PaceMeter) =>
    `🔋 new 5h window: ${m && m.resetsAt > m.now && !isSameWindow(m.resetsAt, reset) ? stateOf(m) : '0 % used'}`;
export const wakerLifted = (m: PaceMeter) =>
    `🔋 dima is back: ${m.used} % of the 5h window used, resets ${resetTime(m.resetsAt)}`;

export const wakerHere = (used: number) =>
    `🔋 ${used} % of the 5h window, dima is here: nobody parks, tell him in one line`;

export function wakerLine(
    rung: Exclude<WakerRung, 'between'>,
    m: PaceMeter,
    isMain: boolean,
) {
    if (rung === 'stop')
        return `🚨 ${m.used} % of the 5h window, dima is AFK: park ${membersOf(isMain)} NOW, no step finished first past a safe commit. what is left keeps them warm until ${resetTime(m.resetsAt)}`;
    if (rung === 'resume') return `🔋 back on pace: ${stateOf(m)}`;
    const over = Math.round(m.used - paceOf(m.resetsAt, m.now));
    const left = Math.max(0, Math.round((m.resetsAt - m.now) / MIN));
    const gap = over
        ? `${Math.abs(over)} % ${over > 0 ? 'over' : 'under'} pace`
        : 'on pace';
    const park = [
        'park',
        `park at a pit stop, ${emoji('keep-hot')} on for all`,
    ] as const;
    const [word, ask] = {
        burn: ['burn', 'unspent usage dies at the reset, spend it'],
        'park-over': park,
        'park-used': park,
    }[rung];
    return `🔋 ${word}: ${m.used} % used, ${gap}, ${Math.floor(left / 60)}h ${left % 60}m left — ${ask}`;
}

/* Types */
type LimitRow = {
    error?: unknown;
    message?: { content?: string | { text?: unknown }[] };
    quotaLimits?: { rateLimitType?: unknown; resetsAt?: unknown };
    timestamp?: unknown;
    type?: unknown;
};
export type PaceMeter = {
    // a request of any thread was refused in this window
    isRefused?: boolean;
    now: number;
    resetsAt: number;
    used: number;
    writtenAt: number;
};
export type WakerKept = {
    at?: number;
    isAgain?: boolean;
    // main clio heard «dima is here» at this alarm
    isHereTold?: boolean;
    // reached, or lifted, while 💨 was off: nobody parks on it
    isMuted?: boolean;
    resetsAt: number;
    rung: WakerRung;
    used?: number;
};
export type WakerRung = NonNullable<ReturnType<typeof wakerRung>>;
export type WakerNumbers = Record<keyof typeof WAKER_SETTINGS, number>;
