// the top tabs' status tile (the program's icon with its state dot): his «general › tab status» row in x-herdr-settings
// (the band's 🎛️ or ⌘⇧,, FRM-664:W6); the window writes the one settings file, the pills read it from here

import { settingRowsIn } from './settings-file.js';

export const TAB_STATUS_ROW = 'tabs.status';

/** @typedef {'visible' | 'hidden'} TabStatus */

/**
 * his choice from the settings file's text: anything but a stored «hidden» shows the tile, as before the setting
 * @param {string | null} text @returns {TabStatus}
 */
export function tabStatusIn(text) {
  return settingRowsIn(text)?.[ TAB_STATUS_ROW ] === 'hidden'
    ? 'hidden'
    : 'visible';
}

export const TAB_LOOK_ROW = 'tabs.look';

/** @typedef {'pills' | 'cards'} TabLook */

/**
 * his «tabs» look: the cards, unless he stored the older wide «pills»
 * @param {string | null} text @returns {TabLook}
 */
export function tabLookIn(text) {
  return settingRowsIn(text)?.[ TAB_LOOK_ROW ] === 'pills' ? 'pills' : 'cards';
}

export const BANNER_ROW = 'tabs.banner';

/** @typedef {'blender' | 'today'} Banner */

/**
 * his «logo»: Blender's harbour while nothing is stored; a value no choice offers shows today's drawing (FRM-807)
 * @param {string | null} text @returns {Banner}
 */
export function bannerIn(text) {
  const stored = settingRowsIn(text)?.[ BANNER_ROW ] ?? 'blender';

  return stored === 'blender' ? 'blender' : 'today';
}

export const TAB_EMOJI_ROW = 'tabs.emoji';

/** @typedef {'drawn' | 'larger'} TabEmoji */

/**
 * his «tab emoji» size: the boards' own, unless he stored «larger», the one herdr draws at the name's size (dima,
 * 15 Dec: «let's have tabs as designer drawn»)
 * @param {string | null} text @returns {TabEmoji}
 */
export function tabEmojiIn(text) {
  return settingRowsIn(text)?.[ TAB_EMOJI_ROW ] === 'larger' ? 'larger' : 'drawn';
}

export const TAB_SIZE_ROW = 'tabs.size';

/** @typedef {'hug' | 'wide' | 'fill'} TabSize */

/**
 * a card's width at each size: its least, and its most while closed (FRM-753:W3); «fill» has no most: the cards share
 * the whole strip, all shrinking alike when threads outgrow it (his o3 pick, 17 Dec)
 */
export const CARD_WIDTHS = /** @type {const} */ ({
  fill: { max: /** @type {number | null} */ (null), min: 0 },
  hug:  { max: 260, min: 0 },
  wide: { max: 260, min: 180 },
});

/**
 * his «tab size» for the cards: as drawn, hugging the name, unless he stored a wider one
 * @param {string | null} text @returns {TabSize}
 */
export function tabSizeIn(text) {
  const size = settingRowsIn(text)?.[ TAB_SIZE_ROW ];

  return size === 'wide' || size === 'fill' ? size : 'hug';
}
