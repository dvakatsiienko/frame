// when the band asks `x fleet stats` again: on a poke (a file change, the minute's poll), at most once in `gapMs`, a poke
// inside the gap running at its end; never while the block is hidden, a run missed then going once it draws again;
// a failed read keeps the last numbers and logs once until a read works again

/** @typedef {import('./fleet-stats.js').StatsRead} StatsRead */

/**
 * @param {{ read: () => Promise<StatsRead>, isShown: () => boolean, after: (ms: number, run: () => void) => void,
 *   now: () => number, onData: (data: unknown) => void, log: (reason: string) => void, gapMs?: () => number }} deps
 *   `gapMs` read at each poke, so the list file's value holds once it is read
 */
export function createStatsRunner({
    after,
    gapMs = () => 30_000,
    isShown,
    log,
    now,
    onData,
    read,
}) {
    let lastAt = Number.NEGATIVE_INFINITY;
    let isWaiting = false;
    let hasLogged = false;
    let isMissed = false;
    // a read slower than the gap: the poke it meets waits for it, so an older answer never lands after a newer one
    let isReading = false;
    let isPending = false;

    async function fire() {
        isWaiting = false;
        if (!isShown()) {
            isMissed = true;
            return;
        }
        lastAt = now();
        isReading = true;
        const got = await read();
        isReading = false;
        if (isPending) {
            isPending = false;
            poke();
        }
        if (got.ok) {
            hasLogged = false;
            onData(got.data);
        } else if (!hasLogged) {
            hasLogged = true;
            log(got.reason);
        }
    }

    function poke() {
        if (isReading) {
            isPending = true;
            return;
        }
        if (isWaiting) return;
        isWaiting = true;
        after(Math.max(0, lastAt + gapMs() - now()), () => void fire());
    }

    /** the block drew: a run it missed while hidden goes now, so a covered window's change shows once it is back */
    function shown() {
        if (!isMissed) return;
        isMissed = false;
        poke();
    }

    return { poke, shown };
}
