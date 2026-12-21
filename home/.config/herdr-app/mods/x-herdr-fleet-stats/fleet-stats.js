// the fleet's last hours as the band draws them, pure: the list file's rows read off `x fleet stats --json`, grouped and
// worded; one row added to stats.json draws with no code edit (FRM-705, dima: «make it easy to change»)

import { emoji } from './emoji-names.js';

/** @typedef {{ field?: string, fields?: string[], emoji?: string, lead?: string, label?: string, tip?: string, unit: 'count' | 'length' | 'duration', group?: string }} StatRow */
/** @typedef {{ id: string, lead?: string, join?: string, tip?: string }} StatGroup */
/** @typedef {{ hours: number, gapSeconds?: number, rows: StatRow[], groups?: StatGroup[] }} StatList `gapSeconds` the least time between two runs of x */
/** @typedef {{ lead: string, value: string }} BandPiece one number as drawn: its emoji, then its words */
/** @typedef {{ key: string, pieces: BandPiece[], isDotted: boolean, text: string, tip: string }} BandPart `isDotted` a dim • between its pieces; `text` the pieces as read; `tip` its hover, empty with none */
/** @typedef {{ ok: true, data: unknown } | { ok: false, reason: string }} StatsRead */

/** a value at a dotted path, or undefined @param {unknown} data @param {string} path */
export function fieldAt(data, path) {
    /** @type {unknown} */
    let at = data;
    for (const key of path.split('.')) {
        if (at === null || typeof at !== 'object') return undefined;
        at = /** @type {Record<string, unknown>} */ (at)[key];
    }
    return at;
}

/** seconds as he reads a wait, the way the ⛽ pill reads its reset: «32h 40m», «14m», «<1m» @param {number} s */
export function durationText(s) {
    const minutes = Math.floor(s / 60);
    if (minutes < 1) return '<1m';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
}

/** a row's value as drawn, or null when the answer lacks it @param {unknown} raw @param {StatRow['unit']} unit */
export function valueText(raw, unit) {
    if (unit === 'length')
        return Array.isArray(raw) ? String(raw.length) : null;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
    return unit === 'duration' ? durationText(raw) : String(raw);
}

/**
 * a row's raw value: its field, or its fields summed (a list by its size, the sum a list of that length); null when the
 * answer lacks any one
 * @param {unknown} data @param {StatRow} row
 */
function rawOf(data, row) {
    if (!row.fields) return fieldAt(data, row.field ?? '');
    const found = row.fields
        .map((f) => fieldAt(data, f))
        .filter((v) =>
            row.unit === 'length' ? Array.isArray(v) : typeof v === 'number',
        );
    // a sum short of one of its fields would read as the whole: drawn only when every field answered
    if (found.length < row.fields.length) return null;
    const total = found.reduce(
        /** @param {number} sum @param {unknown} v */
        (sum, v) => sum + (Array.isArray(v) ? v.length : Number(v)),
        0,
    );
    return row.unit === 'length' ? Array.from({ length: total }) : total;
}

/**
 * the band's parts, a group each in the groups' order, its rows side by side; a row with no group draws alone after
 * them, and one the answer lacks draws not at all, never a 0 it did not read
 * @param {StatList} list @param {unknown} data `x fleet stats --json`'s `data`
 * @returns {BandPart[]}
 */
export function bandParts(list, data) {
    const groups = new Map((list.groups ?? []).map((g) => [g.id, g]));
    const order = [...groups.keys()];
    /** @type {Map<string, BandPiece[]>} */
    const pieces = new Map();
    /** @type {Map<string, string[]>} */
    const tips = new Map();
    for (const [i, row] of list.rows.entries()) {
        const value = valueText(rawOf(data, row), row.unit);
        if (value === null) continue;
        const key = row.group ?? `row-${i}`;
        const words = [value, row.label].filter(Boolean).join(' ');
        const lead = row.emoji ? emoji(row.emoji) : (row.lead ?? '');
        pieces.set(key, [...(pieces.get(key) ?? []), { lead, value: words }]);
        if (row.tip)
            tips.set(key, [
                ...(tips.get(key) ?? []),
                [lead, row.tip.replace('{v}', value)].filter(Boolean).join(' '),
            ]);
    }
    const rank = (/** @type {string} */ key) =>
        groups.has(key) ? order.indexOf(key) : order.length;
    return [...pieces]
        .sort(([a], [b]) => rank(a) - rank(b))
        .map(([key, own]) => {
            const group = groups.get(key);
            // a group's emoji leads its first number, one with none of its own
            const drawn = own.map((p, i) =>
                i === 0 && !p.lead && group?.lead
                    ? { ...p, lead: group.lead }
                    : p,
            );
            const isDotted = group?.join?.trim() === '•';
            const lines = tips.get(key) ?? [];
            return {
                isDotted,
                key,
                pieces: drawn,
                text: drawn
                    .map((p) => `${p.lead}${p.value}`)
                    .join(isDotted ? ' • ' : ' '),
                // the area's name heads the lines, as the hover reads them (herdr's tooltip takes plain text: no bold)
                tip: lines.length
                    ? [group?.tip, ...lines].filter(Boolean).join('\n')
                    : '',
            };
        });
}

/**
 * the words his «leave out of parked» row names, read off the settings file's text; a missing or empty row is crow, the
 * one thread that waits by design (dima's o2, 3 Dec)
 * @param {string | null} settingsText `~/.claude/shelf/herdr-settings/settings.json`
 */
export function skipWords(settingsText) {
    let raw = '';
    try {
        const value = JSON.parse(settingsText ?? '')?.rows?.['fleetStats.skip'];
        if (typeof value === 'string') raw = value;
    } catch {}
    const words = raw
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean);
    return words.length ? words : ['crow'];
}

/**
 * one `x fleet stats` run's answer, read: its data, or why there is none
 * @param {{ code: number, stdout: string } | null} result
 * @returns {StatsRead}
 */
export function statsOf(result) {
    if (!result) return { ok: false, reason: 'x did not run' };
    if (result.code !== 0)
        return { ok: false, reason: `x exited ${result.code}` };
    try {
        const answer = JSON.parse(result.stdout);
        if (answer?.ok && answer.data?.fleet)
            return { data: answer.data, ok: true };
        return { ok: false, reason: 'x answered with no fleet' };
    } catch {
        return { ok: false, reason: 'x answered no json' };
    }
}
