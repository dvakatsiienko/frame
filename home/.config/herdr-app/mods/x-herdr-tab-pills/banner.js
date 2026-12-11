// the top bar's own pictures: the itrout banner at its start, the window buttons drawn over it, and a faint line trout
// at its far end that the tabs may cover; day or night follows the theme's lightness
import { div, image } from 'gpui-kit';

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

/** the line trout behind the bar's far end @param {Record<string, string>} t */
export function lineTrout(t) {
    return div()
        .absolute()
        .top('3px')
        .right('27px')
        .w('62px')
        .h('44px')
        .opacity(0.42)
        .child(
            image(`${DIR}/line-trout${isDark(t) ? '-night' : ''}.svg`)
                .w('62px')
                .h('44px'),
        );
}
