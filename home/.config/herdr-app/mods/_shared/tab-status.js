// the top tabs' status tile (the program's icon with its state dot): his «general › tab status» row in x-herdr-settings
// (the band's 🎛️ or ⌘⇧,, FRM-664:W6); the window writes the one settings file, the pills read it from here

// x-herdr-settings' file (x-herdr-chat settings-store.js), under the home folder
export const SETTINGS_DIR = '.claude/shelf/herdr-settings';
export const SETTINGS_FILE = `${SETTINGS_DIR}/settings.json`;
export const TAB_STATUS_ROW = 'tabs.status';

/** @typedef {'visible' | 'hidden'} TabStatus */

/**
 * his choice from the settings file's text: anything but a stored «hidden» shows the tile, as before the setting
 * @param {string | null} text @returns {TabStatus}
 */
export function tabStatusIn(text) {
    try {
        return JSON.parse(text ?? '')?.rows?.[TAB_STATUS_ROW] === 'hidden'
            ? 'hidden'
            : 'visible';
    } catch {
        return 'visible';
    }
}

export const TAB_LOOK_ROW = 'tabs.look';

/** @typedef {'pills' | 'cards'} TabLook */

/**
 * his «tabs» look: the cards, unless he stored the older wide «pills»
 * @param {string | null} text @returns {TabLook}
 */
export function tabLookIn(text) {
    try {
        return JSON.parse(text ?? '')?.rows?.[TAB_LOOK_ROW] === 'pills'
            ? 'pills'
            : 'cards';
    } catch {
        return 'cards';
    }
}

export const TAB_EMOJI_ROW = 'tabs.emoji';

/** @typedef {'drawn' | 'larger'} TabEmoji */

/**
 * his «tab emoji» size: the boards' own, unless he stored «larger», the one herdr draws at the name's size (dima,
 * 15 Dec: «let's have tabs as designer drawn»)
 * @param {string | null} text @returns {TabEmoji}
 */
export function tabEmojiIn(text) {
    try {
        return JSON.parse(text ?? '')?.rows?.[TAB_EMOJI_ROW] === 'larger'
            ? 'larger'
            : 'drawn';
    } catch {
        return 'drawn';
    }
}

// a name's leading emoji, a joined one whole, and the space after it
const LEAD_EMOJI =
    /^(\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)\s*/u;

/** a tab's name split at its leading emoji; null when it has none @param {string} label @returns {{ emoji: string, words: string } | null} */
export function leadEmoji(label) {
    const lead = LEAD_EMOJI.exec(label);
    return lead?.[1]
        ? { emoji: lead[1], words: label.slice(lead[0].length) }
        : null;
}

/**
 * the next change to the settings folder: a folder not made yet, or a watch herdr refuses, waits instead, so the read
 * loop asks again later and never stops for the mod's life
 * @param {() => Promise<unknown>} watch @param {() => Promise<unknown>} wait
 */
export const nextChange = (watch, wait) => watch().catch(() => wait());

export const TAB_SIZE_ROW = 'tabs.size';

/** @typedef {'hug' | 'wide' | 'fill'} TabSize */

/**
 * a card's width at each size: its least, and its most while closed (FRM-753:W3); «fill» has no most: the cards share
 * the whole strip, all shrinking alike when threads outgrow it (his o3 pick, 17 Dec)
 */
export const CARD_WIDTHS = /** @type {const} */ ({
    fill: { max: /** @type {number | null} */ (null), min: 0 },
    hug: { max: 260, min: 0 },
    wide: { max: 260, min: 180 },
});

/**
 * his «tab size» for the cards: as drawn, hugging the name, unless he stored a wider one
 * @param {string | null} text @returns {TabSize}
 */
export function tabSizeIn(text) {
    try {
        const size = JSON.parse(text ?? '')?.rows?.[TAB_SIZE_ROW];
        return size === 'wide' || size === 'fill' ? size : 'hug';
    } catch {
        return 'hug';
    }
}
