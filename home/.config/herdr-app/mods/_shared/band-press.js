// a band press, written by the quill's band and by antenna's 🔥 through the deck: the press file only herdr writes,
// which x-mod-stash reads at its 4 s poll (FRM-568)

export const PRESS_DIR = '.claude/shelf/band-presses';
export const PRESS_FILE = `${PRESS_DIR}/band.jsonl`;
const DAY_MS = 24 * 60 * 60 * 1000;
// the stash answers a press in the poll that reads it, a slow one some 30 s late: past this none runs, and the button
// takes its state back
export const PENDING_MS = 60 * 1000;

/** @typedef {'wind' | 'auto' | 'hot' | 'afk' | 'override'} PressKey */

/** the buttons that act on one thread, their press naming it @param {unknown} button */
export const isThreadPress = (button) =>
    button === 'wind' || button === 'auto' || button === 'hot';
/** `by`: who pressed AFK, his hand or the Mac's idle clock (FRM-767) @typedef {{ at: number, button: PressKey, on: boolean, by?: 'clock' | 'hand', sid?: string, hours?: number | null }} PressLine */

/**
 * one press: wind, 🍃 and hot name the thread they act on, AFK is fleet-wide; `on` is the state it sets, never
 * a flip; a hot press from a thread's menu carries its own cool-off in hours, null for its seat's default
 * @param {PressKey} button
 * @param {boolean} on
 * @param {string | null} sid
 * @param {number} now
 * @param {number | null} [hours]
 * @returns {PressLine}
 */
export function pressLine(button, on, sid, now, hours) {
    if (button === 'afk') return { at: now, button, by: 'hand', on };
    if (!isThreadPress(button)) return { at: now, button, on };
    const line = { at: now, button, on, sid: /** @type {string} */ (sid) };
    return button === 'hot' && hours !== undefined ? { ...line, hours } : line;
}

/** AFK turned by the Mac's idle clock, never by his hand (FRM-767) @param {boolean} on @param {number} now @returns {PressLine} */
export const clockPressLine = (on, now) => ({
    at: now,
    button: 'afk',
    by: 'clock',
    on,
});

/**
 * the press file after one more press: lines older than a day go (herdr alone trims it), a broken line too
 * @param {string | null} text
 * @param {PressLine} line
 * @param {number} now
 */
export function withBandPress(text, line, now) {
    const kept = (text ?? '').split('\n').filter((l) => {
        try {
            return JSON.parse(l).at > now - DAY_MS;
        } catch {
            return false;
        }
    });
    return [...kept, JSON.stringify(line)].map((l) => `${l}\n`).join('');
}
