// a band press, written by the quill's band and by antenna's 🔥 through the deck: the press file only herdr may write
// (the guard's `press-write` rule), which x-mod-stash reads at its 4 s poll (FRM-568)

export const PRESS_DIR = '.claude/shelf/band-presses';
export const PRESS_FILE = `${PRESS_DIR}/band.jsonl`;
const DAY_MS = 24 * 60 * 60 * 1000;
// a press the stash has not answered by then gives the button its state back: a hot press reaches the thread's state
// file at the stash's third 4 s poll, about 16 s at worst
export const PENDING_MS = 20 * 1000;

/** @typedef {'wind' | 'hot' | 'waker' | 'afk' | 'override'} PressKey */
// `afk-typed` is no band button: his first letter in a herdr chat box while 💨 is on (FRM-755)
/** @typedef {PressKey | 'afk-typed'} PressButton */
/** @typedef {{ at: number, button: PressButton, on: boolean, sid?: string, hours?: number | null }} PressLine */

/**
 * one press: wind and hot name the thread they act on, waker and AFK are fleet-wide; `on` is the state it sets, never
 * a flip; a hot press from a thread's menu carries its own cool-off in hours, null for its seat's default
 * @param {PressButton} button
 * @param {boolean} on
 * @param {string | null} sid
 * @param {number} now
 * @param {number | null} [hours]
 * @returns {PressLine}
 */
export function pressLine(button, on, sid, now, hours) {
    if (button !== 'wind' && button !== 'hot') return { at: now, button, on };
    const line = { at: now, button, on, sid: /** @type {string} */ (sid) };
    return button === 'hot' && hours !== undefined ? { ...line, hours } : line;
}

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
