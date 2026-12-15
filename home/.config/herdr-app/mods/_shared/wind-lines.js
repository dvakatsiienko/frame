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
