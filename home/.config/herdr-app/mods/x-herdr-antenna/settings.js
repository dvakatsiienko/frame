// antenna's knobs (FRM-618 slice A), in the popup's order: kept in the one settings file beside every other row, so a
// write here keeps the rows it does not name, and a value that does not fit its knob is never written

import { emoji } from './emoji-names.js';

/**
 * @typedef {{ key: string, label: string, default: boolean | string, choices?: { value: string, label: string }[] }} Knob
 */

/** @type {Knob[]} */
export const ANTENNA_KNOBS = [
    { default: true, key: 'antenna.groupBySpace', label: 'group by space' },
    { default: true, key: 'antenna.showTabs', label: 'show tabs' },
    {
        default: true,
        key: 'antenna.syncTabOrder',
        label: 'sync order with tabs',
    },
    { default: true, key: 'antenna.details.idle', label: 'idle time' },
    {
        choices: [
            { label: 'whole', value: 'whole' },
            { label: 'mini', value: 'mini' },
            { label: 'auto', value: 'auto' },
        ],
        default: 'whole',
        key: 'antenna.rows',
        label: 'rows',
    },
    { default: true, key: 'antenna.details.wait', label: 'wait line' },
    {
        default: true,
        key: 'antenna.details.hot',
        get label() {
            return `keep hot ${emoji('keep-hot')}`;
        },
    },
];

/** @param {Knob} knob @param {unknown} value */
const fits = (knob, value) =>
    knob.choices
        ? knob.choices.some((c) => c.value === value)
        : typeof value === 'boolean';

/** @param {string | null} text @returns {Record<string, unknown>} */
function storedRows(text) {
    try {
        const rows = JSON.parse(text ?? '')?.rows;
        return rows && typeof rows === 'object' && !Array.isArray(rows)
            ? rows
            : {};
    } catch {
        return {};
    }
}

/** every knob's value from the file's text, a missing or unfit one at its default @param {string | null} text */
export function antennaSettings(text) {
    const stored = storedRows(text);
    return Object.fromEntries(
        ANTENNA_KNOBS.map((k) => [
            k.key,
            fits(k, stored[k.key]) ? stored[k.key] : k.default,
        ]),
    );
}

/** the file's next text: the rows stored, each fitting change over them @param {string | null} text
 * @param {Record<string, unknown>} change */
export function antennaSettingsText(text, change) {
    const rows = { ...storedRows(text) };
    for (const k of ANTENNA_KNOBS)
        if (k.key in change && fits(k, change[k.key]))
            rows[k.key] = change[k.key];
    return `${JSON.stringify({ rows, v: 1 }, null, 2)}\n`;
}
