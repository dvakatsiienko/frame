// a theme colour made see-through, and whether a theme is dark: the colour helpers our mods share

/** @typedef {`#${string}`} Color */

/** @param {Color} color a 6-digit hex theme colour @param {string} alpha two hex digits @returns {Color} */
export const tint = (color, alpha) => `#${color.slice(1, 7)}${alpha}`;

/** @param {Record<string, string>} t @returns {boolean} */
export function isDark(t) {
    const hex = (t.background ?? '#ffffff').slice(1, 7);
    const [r = 255, g = 255, b = 255] = [0, 2, 4].map((i) =>
        Number.parseInt(hex.slice(i, i + 2), 16),
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}
