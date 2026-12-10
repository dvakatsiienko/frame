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

/**
 * the model with the session's own effort beside it, on the name's line: the wait has a line of its own
 * @param {string | null} model @param {string | null} effort
 * @returns {string[] | null}
 */
function modelLines(model, effort) {
    if (!model) return null;
    return [effort ? `${model} · ${effort}` : model];
}

/** @typedef {{ activity: Activity | null, context: number | null, effort: string | null, isHot: boolean, model: string | null, sid: string | null, wait: string | null }} Facts */

/**
 * a thread's facts as the deck publishes them, each kept only in the shape a row draws; null when it publishes none
 * @param {any} published @returns {Facts | null}
 */
export function rowFacts(published) {
    if (!published) return null;
    const { context, effort, isHot, model, sid, since, state, wait } =
        published;
    return {
        activity:
            ['working', 'waiting', 'idle'].includes(state) &&
            typeof since === 'number'
                ? { since, state }
                : null,
        context: typeof context === 'number' ? context : null,
        effort: typeof effort === 'string' ? effort : null,
        isHot: isHot === true,
        model: typeof model === 'string' ? model : null,
        sid: typeof sid === 'string' ? sid : null,
        wait: typeof wait === 'string' ? wait : null,
    };
}

/**
 * @param {Record<string, unknown>} settings antenna's knobs
 * @param {Pick<Facts, 'context' | 'effort' | 'model' | 'wait'> | null} facts
 * @param {string | null} time
 * @returns {{ idle: string | null, context: string | null, model: string[] | null, wait: string | null }}
 */
export function rowDetails(settings, facts, time) {
    const {
        context = null,
        effort = null,
        model = null,
        wait = null,
    } = facts ?? {};
    return {
        context:
            settings['antenna.details.context'] && typeof context === 'number'
                ? `${context}%`
                : null,
        idle: (settings['antenna.details.idle'] && time) || null,
        model: settings['antenna.details.model']
            ? modelLines(model, effort)
            : null,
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
    return wait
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

/** @typedef {{ notice: number, must: number }} Wind the second wind's lines, in % context */

/** the second wind's defaults, while the stash wrote no line of its own */
export const WIND = { must: 65, notice: 55 };

/** the context meter's level: warm where his second wind notices, hot where it must
 * @param {number} percent @param {Wind} [wind] @returns {'calm' | 'warm' | 'hot'} */
export function meterLevel(percent, wind = WIND) {
    if (percent >= wind.must) return 'hot';
    return percent >= wind.notice ? 'warm' : 'calm';
}

// herdr's settings and cc's 🎛️ pane both edit the two lines, the last edit wins: x-mod-stash writes the pair it applies here
export const WIND_STORE = '.claude/shelf/second-wind.json';

/** the wind lines as the stash applies them, the default for any missing or unfit one
 * @param {string | null} text the store's text @returns {Wind} */
export function windOf(text) {
    /** @type {Record<string, unknown>} */
    let applied = {};
    try {
        applied = JSON.parse(text ?? '')?.applied ?? {};
    } catch {}
    const at = (/** @type {string} */ key, /** @type {number} */ fallback) =>
        typeof applied[key] === 'number'
            ? /** @type {number} */ (applied[key])
            : fallback;
    return {
        must: at('wind-at', WIND.must),
        notice: at('wind-notice', WIND.notice),
    };
}
