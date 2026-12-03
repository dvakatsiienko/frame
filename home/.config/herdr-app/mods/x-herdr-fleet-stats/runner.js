// when the band asks `x fleet stats` again: on a poke (a file change, the minute's poll), at most once in `gapMs`, a poke
// inside the gap running at its end; never while the block is hidden, so a shown block catches up at the minute's poll;
// a failed read keeps the last numbers and logs once until a read works again

/** @typedef {import('./fleet-stats.js').StatsRead} StatsRead */

/**
 * @param {{ read: () => Promise<StatsRead>, isShown: () => boolean, after: (ms: number, run: () => void) => void,
 *   now: () => number, onData: (data: unknown) => void, log: (reason: string) => void, gapMs?: number }} deps
 */
export function createStatsRunner({
    after,
    gapMs = 30_000,
    isShown,
    log,
    now,
    onData,
    read,
}) {
    let lastAt = Number.NEGATIVE_INFINITY;
    let isWaiting = false;
    let hasLogged = false;

    async function fire() {
        isWaiting = false;
        if (!isShown()) return;
        lastAt = now();
        const got = await read();
        if (got.ok) {
            hasLogged = false;
            onData(got.data);
        } else if (!hasLogged) {
            hasLogged = true;
            log(got.reason);
        }
    }

    function poke() {
        if (isWaiting) return;
        isWaiting = true;
        after(Math.max(0, lastAt + gapMs - now()), () => void fire());
    }

    return { poke };
}
