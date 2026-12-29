// a cold thread wears snow: still crystals behind the words of its antenna row and its tab card (FRM-806, dima: «go snow/snowflakes settled crystals»)
import { div, image } from 'gpui-kit';

import { isDark } from './tint.js';

// drawn at 2x for the card's real size, its round corner cut into the picture
const PICTURES = {
  tab:  { height: 36, mod: 'x-herdr-tab-pills', width: 150 },
  tile: { height: 79, mod: 'x-herdr-antenna', width: 314 },
};

/**
 * the snow, the first thing drawn in a card, so every word lies over it. it hangs from the lower right corner: a narrower
 * card cuts its thin left end, a lower one its empty top
 * @param {Record<string, any>} t @param {keyof typeof PICTURES} part
 */
export function coldSnow(t, part) {
  const { height, mod, width } = PICTURES[ part ];
  const isNight = isDark(t);

  return div()
    .absolute()
    .top(0)
    .left(0)
    .size_full()
    .overflow_hidden()
    .child(
      image(`mods/${ mod }/snow-${ part }-${ isNight ? 'night' : 'day' }.png`)
        .absolute()
        .right(0)
        .bottom(0)
        .w(width)
        .h(height)
        .opacity(isNight ? 0.9 : 0.95),
    );
}
