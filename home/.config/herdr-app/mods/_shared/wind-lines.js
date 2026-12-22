// the second wind's two lines in % context, as x-mod-stash applies them: the antenna's rows and the chat's band mark both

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

/** what the stash applies now: the second wind's switches and lines, its other numbers, each thread's 🍃 by session
 * @param {string | null} text the store's text @returns {Record<string, unknown>} */
export function appliedOf(text) {
    try {
        const applied = JSON.parse(text ?? '')?.applied;
        return applied && typeof applied === 'object' ? applied : {};
    } catch {
        return {};
    }
}

/** a thread's 🍃 as the stash reads it, his AFK and a shift counted; null while the store does not hold the thread
 * @param {Record<string, unknown>} applied @param {string | null | undefined} sid @returns {boolean | null} */
export function autoWindOf(applied, sid) {
    const sessions = /** @type {Record<string, any> | undefined} */ (
        applied.sessions
    );
    const auto = sid ? sessions?.[sid]?.auto : undefined;
    return typeof auto === 'boolean' ? auto : null;
}

/** the wind lines as the stash applies them, the default for any missing or unfit one
 * @param {string | null} text the store's text @returns {Wind} */
export function windOf(text) {
    const applied = appliedOf(text);
    const at = (/** @type {string} */ key, /** @type {number} */ fallback) =>
        typeof applied[key] === 'number'
            ? /** @type {number} */ (applied[key])
            : fallback;
    return {
        must: at('wind-at', WIND.must),
        notice: at('wind-notice', WIND.notice),
    };
}
