// the one settings store: `~/.claude/shelf/herdr-settings/settings.json`, `{v, rows: {key: value}}`, shared by name
// with the old chat until it goes. each chat writes every value of its rows, defaults included, so any other reader
// (x-mod-stash) takes values only and keeps no defaults of its own
import { isOneEmoji } from './orbit-cards.js';
import { settingRows } from './settings-model.js';

export const SETTINGS_DIR = '.claude/shelf/herdr-settings';
export const SETTINGS_FILE = `${SETTINGS_DIR}/settings.json`;
const VERSION = 1;

/** @typedef {import('./settings-model.js').Row} Row */

/** a stored value when it fits its row's control, else the row's default @param {Row} row @param {unknown} value */
export function rowValue(row, value) {
    const c = row.control;
    if (c.kind === 'toggle')
        return typeof value === 'boolean' ? value : row.default;
    if (c.kind === 'text') return typeof value === 'string' ? value : '';
    if (c.kind === 'word')
        return typeof value === 'string' && value.trim() ? value : row.default;
    if (c.kind === 'emoji') return isOneEmoji(value) ? value : row.default;
    if (c.kind === 'choice')
        return c.options.some((o) => o.value === value) ? value : row.default;
    if (c.kind === 'number')
        return Number.isInteger(value) &&
            Number(value) >= c.min &&
            Number(value) <= c.max
            ? value
            : row.default;
    if (c.kind === 'stepper' && c.holds)
        return typeof value === 'number' &&
            value >= c.holds.min &&
            value <= c.holds.max
            ? value
            : row.default;
    if (c.kind === 'stepper')
        return typeof value === 'number' &&
            value >= c.min &&
            value <= c.max &&
            (value - c.min) % c.step === 0
            ? value
            : row.default;
    const open = c.options.filter((o) => !o.isLocked).map((o) => o.value);
    return Array.isArray(value) && value.every((v) => open.includes(v))
        ? value
        : row.default;
}

/** @param {Row[]} rows @param {Record<string, unknown>} stored @returns {Record<string, unknown>} */
export const resolvedRows = (rows, stored) =>
    Object.fromEntries(rows.map((r) => [r.key, rowValue(r, stored[r.key])]));

/** every row's value from the file's text: a missing or unfit one reads as its default @param {string | null} text */
export const settingsOf = (text) => resolvedRows(settingRows, storedRows(text));

/** @param {string | null} text @returns {Record<string, unknown>} */
export function storedRows(text) {
    try {
        const file = JSON.parse(text ?? '');
        const rows = file?.rows;
        return rows && typeof rows === 'object' && !Array.isArray(rows)
            ? rows
            : {};
    } catch {
        return {};
    }
}

/** the file's next text: what is stored, a change over it, each value checked against its row; a change that does
 * not fit its row is dropped and the stored value stays; a stored value that does not fit reads as the default
 * @param {Row[]} rows @param {string | null} text @param {Record<string, unknown>} [change] */
export function settingsText(rows, text, change = {}) {
    // the saved file is read first: a row it holds stays, a key no row names stays, only a missing row is filled
    const stored = storedRows(text);
    const next = { ...stored, ...resolvedRows(rows, stored) };
    for (const r of rows)
        if (r.key in change && rowValue(r, change[r.key]) === change[r.key])
            next[r.key] = change[r.key];
    return `${JSON.stringify({ rows: next, v: VERSION }, null, 2)}\n`;
}

const NOTICE = 'stash.wind.notice';
const MUST = 'stash.wind.must';

/** the values with the second wind lines as they fire: cc's 🎛️ edits them too, so a row can hold an older pair than the
 * one x-mod-stash applies. a store with no number leaves the row's own
 * @param {Record<string, unknown>} values @param {string | null} store the second-wind store's text */
export function withWindInForce(values, store) {
    /** @type {Record<string, unknown>} */
    let applied = {};
    try {
        applied = JSON.parse(store ?? '')?.applied ?? {};
    } catch {}
    const next = { ...values };
    if (typeof applied['wind-notice'] === 'number')
        next[NOTICE] = applied['wind-notice'];
    if (typeof applied['wind-at'] === 'number') next[MUST] = applied['wind-at'];
    return next;
}

/** the second wind lines of shown or stored values @param {Record<string, unknown>} values */
export const windPairOf = (values) => ({
    must: Number(values[MUST]),
    notice: Number(values[NOTICE]),
});

/** the pair as a change to the rows; null when a row cannot hold its number @param {{ must: number, notice: number }} pair */
export function windRowsOf({ must, notice }) {
    /** @type {Record<string, unknown>} */
    const change = { [MUST]: must, [NOTICE]: notice };
    return settingRows.every(
        (r) =>
            !(r.key in change) || rowValue(r, change[r.key]) === change[r.key],
    )
        ? change
        : null;
}

/** the changes still waiting, without a line whose row was set back to the pair in force
 * @param {Record<string, unknown>} pending @param {Record<string, unknown>} stored */
export const withoutLostLines = (pending, stored) =>
    Object.fromEntries(
        Object.entries(pending).filter(
            ([key, value]) =>
                (key !== NOTICE && key !== MUST) || stored[key] === value,
        ),
    );

/** what a one-line box shows after its row moved elsewhere, null to leave it: an old value left in it would be written back
 * at his next Tab, and words he is typing stay his
 * @param {unknown} was @param {unknown} now @param {string} text @param {boolean} isHeld @returns {string | null} */
export const boxText = (was, now, text, isHeld) =>
    was === now || (isHeld && text !== String(was ?? ''))
        ? null
        : String(now ?? '');

/** a stepper's next number: cc's 🎛️ takes any number, so one between two steps goes to the nearer step that way
 * @param {{ min: number, step: number }} control @param {number} n @param {1 | -1} way */
export const nextStep = ({ min, step }, n, way) =>
    way > 0
        ? min + (Math.floor((n - min) / step) + 1) * step
        : min + (Math.ceil((n - min) / step) - 1) * step;

/** why a change to the second wind lines is not saved: x-mod-stash never takes a notice line at or above the wind
 * line, so the pair is refused here, in words, before it is written
 * @param {Record<string, unknown>} values @param {Record<string, unknown>} change @returns {string | null} */
export function windRefusal(values, change) {
    if (!(NOTICE in change) && !(MUST in change)) return null;
    const next = { ...values, ...change };
    const notice = Number(next[NOTICE]);
    const must = Number(next[MUST]);
    return notice >= must
        ? `🛑 not saved: the notice line (${notice}) must sit below the wind line (${must})`
        : null;
}

/** why a card's emoji is not saved: its row takes one emoji, so a letter or two emoji leave the old one in place
 * @param {Record<string, unknown>} values @param {string} key @param {unknown} value @returns {string | null} */
export function emojiRefusal(values, key, value) {
    const row = settingRows.find((r) => r.key === key);
    if (row?.control.kind !== 'emoji' || isOneEmoji(value)) return null;
    return `🛑 not saved: «${String(value)}» is not one emoji, so the card keeps ${String(rowValue(row, values[key]))}`;
}

/** why a typed number is not saved: letters, a fraction or a number past its ends leave the last good one in place
 * @param {Record<string, unknown>} values @param {string} key @param {unknown} value @returns {string | null} */
export function numberRefusal(values, key, value) {
    const row = settingRows.find((r) => r.key === key);
    if (row?.control.kind !== 'number') return null;
    const { max, min } = row.control;
    if (Number.isInteger(value) && Number(value) >= min && Number(value) <= max)
        return null;
    return `🛑 not saved: a whole number from ${min} to ${max}, so it stays ${String(rowValue(row, values[key]))}`;
}

/** what a number box's text asks for: nothing typed keeps the last good one @param {string} text @param {unknown} was */
export const numberTyped = (text, was) =>
    !text ? was : /^\d+$/.test(text) ? Number(text) : text;

/** one change to a row, judged: what to write (null when refused) and each row's «not saved» line after it; a saved
 * wind line clears the refusal on both lines, since the pair is valid again. `pending` holds the changes already
 * accepted whose write has not been read back yet, so a second press is judged against the first
 * @param {Record<string, unknown>} values @param {Record<string, unknown>} pending @param {Record<string, string>} notes
 * @param {string} key @param {unknown} value
 * @returns {{ notes: Record<string, string>, pending: Record<string, unknown>, write: Record<string, unknown> | null }} */
export function settingChange(values, pending, notes, key, value) {
    const now = { ...values, ...pending };
    const refusal =
        windRefusal(now, { [key]: value }) ??
        emojiRefusal(now, key, value) ??
        numberRefusal(now, key, value);
    const isLine = key === NOTICE || key === MUST;
    const rest = Object.fromEntries(
        Object.entries(notes).filter(
            ([k]) => k !== key && !(isLine && (k === NOTICE || k === MUST)),
        ),
    );
    return refusal
        ? { notes: { ...rest, [key]: refusal }, pending, write: null }
        : {
              notes: rest,
              pending: { ...pending, [key]: value },
              write: { [key]: value },
          };
}

/** the accepted changes still waiting: one leaves once the reloaded values show it
 * @param {Record<string, unknown>} pending @param {Record<string, unknown>} values */
export const settledPending = (pending, values) =>
    Object.fromEntries(
        Object.entries(pending).filter(
            ([key, value]) =>
                JSON.stringify(values[key]) !== JSON.stringify(value),
        ),
    );

/** what a note box shows: its row, else the default x-mod-stash wrote @param {unknown} stored @param {string} fallback */
export const noteShown = (stored, fallback) =>
    typeof stored === 'string' && stored.trim() ? stored : fallback;

/** what a note box saves: an empty row means the mod's default, so the default itself is never copied into a row
 * @param {string} text @param {string} fallback */
export const noteStored = (text, fallback) =>
    !text.trim() || text === fallback ? '' : text;

/** a press of Save or Reset on a note box: what lands in its row, and the text the box takes (null leaves it);
 * nothing at all before the box was filled from its row, or an empty box would be saved over his text
 * @param {string} text @param {string} fallback @param {boolean} isReset @param {boolean} isReady
 * @returns {{ box: string | null, row: string } | null} */
export const noteWrite = (text, fallback, isReset, isReady) =>
    !isReady
        ? null
        : isReset
          ? { box: fallback, row: '' }
          : { box: null, row: noteStored(text, fallback) };

/** a warning, never a block: the words a second wind note must keep for a thread to compact
 * @param {string} text @param {string[]} needs @returns {string | null} */
export function noteHint(text, needs) {
    // a blank box is the default itself, which keeps every word
    if (!text.trim()) return null;
    const gone = needs.filter((word) => !text.includes(word));
    return gone.length
        ? `this note no longer says ${gone.map((w) => `«${w}»`).join(' or ')}: a thread may not compact`
        : null;
}
