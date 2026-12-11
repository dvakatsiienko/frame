// the top bar's own pictures: the itrout banner at its start, the window buttons drawn over it, and a faint line trout
// at its far end that the tabs may cover; day or night follows the theme's lightness
import { div, image, svg } from 'gpui-kit';

const DIR = 'mods/x-herdr-tab-pills';

/** @param {Record<string, string>} t @returns {boolean} */
export function isDark(t) {
    const hex = (t.background ?? '#ffffff').slice(1, 7);
    const [r, g, b] = [0, 2, 4].map((i) =>
        Number.parseInt(hex.slice(i, i + 2), 16),
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** the banner, 330 × 48, as the bar's first part @param {Record<string, string>} t */
export function banner(t) {
    return image(`${DIR}/banner-${isDark(t) ? 'night' : 'day'}.svg`)
        .w('330px')
        .h('48px')
        .rounded_l(12)
        .flex_none();
}

/**
 * the line trout behind the bar's far end, a vector in ink at 28 % like the band's trout: T7's 0.24 px hairlines drawn
 * as an image broke into dashes (dima, 11 Dec 15:57: «why its looks ugly?»), so its lines are 1 px at its shown size
 * @param {Record<string, string>} t
 */
export function lineTrout(t) {
    return div()
        .absolute()
        .top('3px')
        .right('27px')
        .w('62px')
        .h('44px')
        .child(
            svg(`${DIR}/line-trout.svg`)
                .w('62px')
                .h('44px')
                .text_color(t.foreground)
                .opacity(0.28),
        );
}
