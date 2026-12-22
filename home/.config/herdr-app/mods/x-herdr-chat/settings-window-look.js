// the settings window's own scale, its boards' ink and a group's heading, the same on every page
import { div } from 'gpui-kit';

import { isDark, tint } from './tint.js';
import { SIZE } from './ui-type.js';

// the panels' own scale: both words of the head alike, a group's heading a step over its rows, so the two never mix up
export const TEXT = {
    body: SIZE.secondary,
    head: SIZE.heading,
    heading: SIZE.main,
    label: SIZE.small,
};

// the boards' hairlines and grounds are an ink at an alpha: T9's the theme's ink, T22's white, a step softer
/** @type {Map<string, string>} */
const DARK_ALPHA = new Map([
    ['09', '08'],
    ['12', '0f'],
    ['1f', '17'],
    ['29', '24'],
    ['2e', '2e'],
    ['4d', '4d'],
]);
/** a board's ink at its alpha @param {any} t @param {string} alpha two hex digits, the light board's */
export const ink = (t, alpha) =>
    isDark(t)
        ? tint('#ffffff', DARK_ALPHA.get(alpha) ?? alpha)
        : tint(t.foreground, alpha);

/** a heading over a group of rows, 22 under the head and 26 between groups @param {any} t @param {string} text @param {boolean} [isFirst] */
export const heading = (t, text, isFirst = false) =>
    div()
        .pt(isFirst ? 22 : 26)
        .pb(2)
        .text_size(TEXT.heading)
        .line_height('19px')
        .font_semibold()
        .text_color(t.foreground)
        .child(text);
