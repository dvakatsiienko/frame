// the fleet's last hours as the band draws them, pure: the list file's rows read off `x fleet stats --json`, grouped and
// worded; one row added to stats.json draws with no code edit (FRM-705, dima: «make it easy to change»)

/** @typedef {{ field: string, label: string, unit: 'count' | 'length' | 'duration', group?: string }} StatRow */
/** @typedef {{ id: string, lead?: string, join?: string }} StatGroup */
/** @typedef {{ hours: number, gapSeconds?: number, rows: StatRow[], groups?: StatGroup[] }} StatList `gapSeconds` the least time between two runs of x */
/** @typedef {{ key: string, text: string }} BandPart */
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

/** seconds as he reads a wait: «32 h 40 m», «14 m», «<1 m» @param {number} s */
export function durationText(s) {
    const minutes = Math.floor(s / 60);
    if (minutes < 1) return '<1 m';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h ? `${h} h ${m} m` : `${m} m`;
}

/** a row's value as drawn, or null when the answer lacks it @param {unknown} raw @param {StatRow['unit']} unit */
export function valueText(raw, unit) {
    if (unit === 'length')
        return Array.isArray(raw) ? String(raw.length) : null;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
    return unit === 'duration' ? durationText(raw) : String(raw);
}

/**
 * the band's parts in the list's order: a group draws where its first row stands, its rows side by side; a row with no
 * group, or one the answer lacks, draws alone or not at all
 * @param {StatList} list @param {unknown} data `x fleet stats --json`'s `data`
 * @returns {BandPart[]}
 */
export function bandParts(list, data) {
    const groups = new Map((list.groups ?? []).map((g) => [g.id, g]));
    /** @type {Map<string, string[]>} */
    const texts = new Map();
    for (const [i, row] of list.rows.entries()) {
        const value = valueText(fieldAt(data, row.field), row.unit);
        if (value === null) continue;
        const key = row.group ?? `row-${i}`;
        texts.set(key, [...(texts.get(key) ?? []), `${value} ${row.label}`]);
    }
    return [...texts].map(([key, words]) => {
        const group = groups.get(key);
        const text = words.join(group?.join ?? ' ');
        return {
            key,
            text: group?.lead ? `${group.lead} ${text}` : text,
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
