// the 5h window from the shelf usage file, read the way x-mod-stash's band reads it (`hooks/band.tsx`), for the chat
// band's 5h bar and the status bar's pace number

const FIVE_HOUR_MS = 5 * 3600 * 1000;
// the shared key x-herdr-status's usage popup sets as it closes, for the ⛽ pill that opens it (x-herdr-fleet-stats)
export const USAGE_CLOSED_AT = 'status.usage-closed-at';

/** @typedef {{ pct: number, pace: number | null, gap: number | null, idle: number | null, resetsIn: number | null }} FiveHour `pace`: the share of the window gone, where ⛽'s jellyfish rides; `idle`: the whole minutes with nobody working that bring the window back to the pace, 0 at or under it */

/**
 * the pace is the share of the window gone (x-mod-stash's `paceOf`), the gap how far used runs ahead of it; a window
 * whose reset passed reads 0, with no pace
 * @param {any} file the parsed `cc-usage-window.json` @param {number} now @returns {FiveHour | null}
 */
export function fiveHourOf(file, now) {
    const w = file?.rate_limits?.five_hour;
    if (!w || typeof w.used_percentage !== 'number') return null;
    const resetsAt =
        typeof w.resets_at === 'number' ? w.resets_at * 1000 : null;
    if (resetsAt !== null && resetsAt <= now)
        return { gap: null, idle: null, pace: null, pct: 0, resetsIn: null };
    const gone =
        resetsAt === null
            ? null
            : Math.min(
                  100,
                  Math.max(0, (1 - (resetsAt - now) / FIVE_HOUR_MS) * 100),
              );
    const pace = gone === null ? null : Math.round(gone);
    const gap = pace === null ? null : Math.round(w.used_percentage - pace);
    return {
        gap,
        idle: gone === null ? null : idleMinutes(w.used_percentage - gone, gap),
        pace,
        pct: w.used_percentage,
        // whole minutes, the unit ⏳ shows: a raw ms count changes every tick and redraws each one
        resetsIn:
            resetsAt === null
                ? null
                : Math.ceil((resetsAt - now) / 60_000) * 60_000,
    };
}

/**
 * a pause spends nothing while the window goes on, so a share over the pace takes that share of the 5 h; the shown gap
 * says which side of the pace it is, so the hover's two lines never disagree
 * @param {number} over never rounded @param {number | null} gap
 */
const idleMinutes = (over, gap) =>
    gap !== null && gap > 0
        ? Math.max(1, Math.round((over / 100) * (FIVE_HOUR_MS / 60_000)))
        : 0;

/** how long a pause brings the pace back, for ⛽'s hover (FRM-767:W2) @param {FiveHour | null} five */
export function idleWords(five) {
    const m = five?.idle ?? null;
    if (m === null) return null;
    if (m === 0) return '⌚ on pace';
    const long = m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
    return `⌚ ${m < 60 ? `${m} min` : long} until on pace`;
}

/**
 * the words beside the window: over the pace -N%, room +N%, its colour alone telling red from green (his 14:36 pick: ⛽
 * marks the window, 🔥 stays keep-hot's), and the time to the
 * reset, rounded up as cc's «resets in 1 min» so it never reads 0m
 * @param {FiveHour | null} five
 * @returns {{ isOver: boolean, pace: string | null, reset: string | null }}
 */
export function fivePace(five) {
    const gap = five?.gap ?? null;
    const m = five?.resetsIn == null ? null : Math.ceil(five.resetsIn / 60_000);
    return {
        isOver: gap !== null && gap > 0,
        pace: gap === null ? null : gap > 0 ? `-${gap}%` : `+${-gap}%`,
        reset:
            m === null
                ? null
                : `${m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`}`,
    };
}
