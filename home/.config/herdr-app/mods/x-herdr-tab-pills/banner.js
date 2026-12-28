// the top bar's own pictures: the itrout banner at its start, the window buttons drawn over it, and a faint line trout
// at its far end that the tabs may cover; day or night follows the theme's lightness
import { div, image, svg } from 'gpui-kit';

import { isDark } from './tint.js';

const DIR = 'mods/x-herdr-tab-pills';

const BLENDER = {
  day:   'banner-blender-day.png',
  night: 'banner-blender-night.png',
};

/** Blender's two pictures are both there; one alone would change the drawing with the theme @param {string[]} files the mod's own */
export const hasBlender = (files) =>
  Object.values(BLENDER).every((name) => files.includes(name));

/** the banner, 330 × 48, as the bar's first part @param {Record<string, string>} t @param {boolean} isBlender */
export function banner(t, isBlender) {
  const time = isDark(t) ? 'night' : 'day';

  return image(`${ DIR }/${ isBlender ? BLENDER[ time ] : `banner-${ time }.svg` }`)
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
      svg(`${ DIR }/line-trout.svg`)
        .w('62px')
        .h('44px')
        .text_color(t.foreground)
        .opacity(0.28),
    );
}
