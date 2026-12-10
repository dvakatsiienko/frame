// a theme colour made see-through: the one colour helper our mods share

/** @typedef {`#${string}`} Color */

/** @param {Color} color a 6-digit hex theme colour @param {string} alpha two hex digits @returns {Color} */
export const tint = (color, alpha) => `#${color.slice(1, 7)}${alpha}`;
