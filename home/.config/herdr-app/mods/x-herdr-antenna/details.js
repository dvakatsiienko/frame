// a row's details (FRM-618 slice A): its time as waiting or idle (slice D, from the state file), its context fill and its wait line, each
// drawn only while its knob is on and its fact was read; a fact never read draws nothing, never a zero

/** @param {number} ms */
export function duration(ms) {
    const m = Math.floor(ms / 60000);
    if (m < 1) return '<1m';
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

/** @typedef {{ state: 'working' | 'waiting' | 'idle', since: number }} Activity */

/**
 * a row's dot and time, from the thread's state file (FRM-618 slice D): working breathes with no time, waiting and idle
 * say since when; a thread with no live file draws idle; herdr's own status speaks only for a permission prompt
 * @param {string} status herdr's status for the terminal
 * @param {Activity | null} activity the deck's fact, read from the state file
 * @param {number} now
 * @returns {{ dot: 'working' | 'waiting' | 'idle' | 'blocked', time: string | null }}
 */
export function activityShown(status, activity, now) {
    if (status === 'blocked') return { dot: 'blocked', time: null };
    const state = activity?.state ?? 'idle';
    return {
        dot: state,
        time:
            state === 'working' || !activity
                ? null
                : `${state} ${duration(now - activity.since)}`,
    };
}

/** @typedef {{ activity: Activity | null, context: number | null, effort: string | null, hotHours: number | null, isHotOwn: boolean, isHot: boolean, model: string | null, sid: string | null, wait: string | null }} Facts */

/**
 * a thread's facts as the deck publishes them, each kept only in the shape a row draws; null when it publishes none
 * @param {any} published @returns {Facts | null}
 */
export function rowFacts(published) {
    if (!published) return null;
    const {
        context,
        effort,
        hotHours,
        isHot,
        isHotOwn,
        model,
        sid,
        since,
        state,
        wait,
    } = published;
    return {
        activity:
            ['working', 'waiting', 'idle'].includes(state) &&
            typeof since === 'number'
                ? { since, state }
                : null,
        context: typeof context === 'number' ? context : null,
        effort: typeof effort === 'string' ? effort : null,
        hotHours: typeof hotHours === 'number' ? hotHours : null,
        isHot: isHot === true,
        isHotOwn: isHotOwn === true,
        model: typeof model === 'string' ? model : null,
        sid: typeof sid === 'string' ? sid : null,
        wait: typeof wait === 'string' ? wait : null,
    };
}

/**
 * @param {Record<string, unknown>} settings antenna's knobs
 * @param {Pick<Facts, 'wait'> | null} facts
 * @param {string | null} time
 * @returns {{ idle: string | null, wait: string | null }}
 */
export function rowDetails(settings, facts, time) {
    const wait = facts?.wait ?? null;
    return {
        idle: (settings['antenna.details.idle'] && time) || null,
        wait:
            (settings['antenna.details.wait'] && wait && waitShown(wait)) ||
            null,
    };
}

/**
 * a wait line's runs, its `**bold**` marks read: antenna draws them as plain text, never a selectable text view
 * @param {string} wait @returns {{ isBold: boolean, text: string }[]}
 */
export function waitRuns(wait) {
    // a wait leads with 🔭, as idle leads with 🌘 (dima, 15 Dec)
    return (wait.startsWith('🔭') ? wait : `🔭 ${wait}`)
        .split(/\*\*(.+?)\*\*/)
        .map((text, i) => ({ isBold: i % 2 === 1, text }))
        .filter((run) => run.text);
}

/**
 * a wait on a background command shows its first words, cut at the first «=» or «/», never the raw command; a cut that
 * leaves almost nothing reads as a background task; a «/» counts only as a path's start; a wait naming a member (`**…**`) passes whole
 * @param {string} wait @returns {string}
 */
export function waitShown(wait) {
    // a path starts at a line's start, after a space or after `~`, so «2/3» and «CI/CD» stay words
    const cut = wait.search(/=|(?<=^|\s|~)\//);
    if (wait.includes('**') || cut < 0) return wait;
    const kept = wait.slice(0, cut).trimEnd();
    const words = kept.replace(/^waiting on\s*/i, '');
    return words.length < 3 ? 'waiting on a background task' : kept;
}
