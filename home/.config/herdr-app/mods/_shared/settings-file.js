// his settings file, `{v, rows: {key: value}}`: where it lies, its rows, and the one write of it. x-herdr-settings and
// antenna write it, every other mod and x-mod-stash read it

/** both under the home folder */
export const SETTINGS_DIR = '.claude/shelf/herdr-settings';
export const SETTINGS_FILE = `${SETTINGS_DIR}/settings.json`;

/** what he is told of a file `isSettingsBroken` names */
export const SETTINGS_BROKEN = `your settings file is broken, so nothing was written over it: fix ~/${SETTINGS_FILE}`;

/** @param {unknown} value */
const isObject = (value) =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** his rows from the file's text; null: none stored, or unreadable @param {string | null} text @returns {Record<string, unknown> | null} */
export function settingRowsIn(text) {
    try {
        const rows = JSON.parse(text ?? '')?.rows;
        return isObject(rows) ? rows : null;
    } catch {
        return null;
    }
}

/** the file holds words no reader can take rows from, his by hand or cut short; a missing or blank one holds nothing @param {string | null} text */
export function isSettingsBroken(text) {
    if (!text?.trim()) return false;
    try {
        const file = JSON.parse(text);
        return !isObject(file) || ('rows' in file && !isObject(file.rows));
    } catch {
        return true;
    }
}

/** the last write asked for, done or failed @type {Promise<unknown>} */
let lastSave = Promise.resolve();

/**
 * the one write, after every one asked for before it, so the value he pressed last is the one kept: `edit` over the file as it is now, read again once when it changed meanwhile. a broken file still holds
 * his rows, so it is never written over: the throw says so in his words
 * @param {Pick<typeof import('herdr'), 'exec' | 'home' | 'readTextFile' | 'writeTextFile'>} herdr
 * @param {(text: string | null) => string} edit
 * @returns {Promise<string>} the file's text after the write
 */
export function saveSettingsFile(herdr, edit) {
    const saved = lastSave.then(() => save(herdr, edit));
    lastSave = saved.catch(() => {});
    return saved;
}

/** @type {typeof saveSettingsFile} */
async function save(herdr, edit) {
    const made = await herdr.exec('mkdir', [
        '-p',
        `${herdr.home()}/${SETTINGS_DIR}`,
    ]);
    if (made.code !== 0) throw new Error(made.stderr.trim() || 'mkdir failed');
    const path = `${herdr.home()}/${SETTINGS_FILE}`;
    for (let tries = 2; ; tries--) {
        const text = await herdr.readTextFile(path);
        if (isSettingsBroken(text)) throw new Error(SETTINGS_BROKEN);
        const next = edit(text);
        try {
            if (next !== text) await herdr.writeTextFile(path, next, text);
            return next;
        } catch (err) {
            if (tries <= 1) throw err;
        }
    }
}
