// crow's newest tip as one line of the bar, on the next bit of the wave; a press opens its card (crow-card.js)

import { h_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { home, readTextFile } from 'herdr';

import { CROW_CARD_CLOSED, crowCardSpec } from './crow-card.js';
import { createCrowTip } from './crow-tip.js';
import { drawnSize } from './drawn-size.js';
import { onFolderChange } from './folder-change.js';
import { createPopupToggle } from './popup-toggle.js';
import { readReducedMotion } from './reduced-motion.js';
import { CROW_TIPS_FILE } from './shelf-paths.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./status-types.js').Context} Context */
/** @typedef {import('./status-types.js').AsyncContext} AsyncContext */
/** @typedef {import('./status-types.js').Theme} Theme */

const FILE = `${ home() }/${ CROW_TIPS_FILE }`;
const FOLDER = FILE.slice(0, FILE.lastIndexOf('/'));
const MINUTE_MS = 60_000;
const FADE_MS = 400;
// herdr animates only a change after a drawn frame
const FRAME_MS = 16;
const PAD = 6;
// its sides, the crow and its gap, then 30 letters at the widest measured, 6.61 px each
const ROOM_MIN = 2 * PAD + 34 + 8 + 30 * 6.61;

/** in the empty corner between her beak and the wave, so the words stand where they stood once it goes. itrout's own accent is its
 * ink, no more to be seen than the crow, so it takes the violet of what waits @param {Theme} t */
const unopenedDot = (t) =>
  div()
    .id('crow-tip-unopened')
    .absolute()
    .left(30)
    .top(7)
    .size(6)
    .rounded_full()
    .bg(t.note_waits ?? t.accent);

export function createCrowLine() {
  const card = createPopupToggle(CROW_CARD_CLOSED);
  /** @type {ReturnType<typeof createCrowTip> | null} */
  let crow = null;
  let hasRoom = false;
  let isFaded = false;
  let isStill = false;
  /** what the bar shows, so a read or a minute that changes nothing draws nothing */
  let drawn = '';

  /** @param {Context | AsyncContext} cx */
  function redrawIfChanged(cx) {
    const at = crow?.standing();
    const next = at ? `${ at.tip.id }|${ at.tip.line }|${ at.isNew }` : '';
    if (next === drawn) return;
    drawn = next;
    if (hasRoom) cx.notify();
  }

  /** @param {AsyncContext} cx @param {boolean} isFirst */
  async function readFile(cx, isFirst) {
    // one that does not read as text is a broken one
    const text = await readTextFile(FILE).catch(() => '');
    const before = crow?.standing()?.tip.id;
    crow?.read(text);
    const at = crow?.standing();
    const isArriving = at?.isNew && at.tip.id !== before && !isFirst;
    isFaded ||= Boolean(isArriving);
    redrawIfChanged(cx);
    if (!isArriving) return;
    isStill = await readReducedMotion();
    cx.timer.after(FRAME_MS, (cx) => {
      isFaded = false;
      cx.notify();
    });
  }

  /** @param {Theme} t @param {NonNullable<ReturnType<ReturnType<typeof createCrowTip>['standing']>>} at */
  const line = (t, { isNew, tip }) =>
    h_flex()
      // each tip an element of its own: a new one starts unseen, never as the old one fading out
      .id(`crow-tip-${ tip.id }`)
      .min_w(0)
      .gap(8)
      .px(PAD)
      .py(2)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip("crow's tip · open")
      .opacity(isFaded ? 0 : 1)
      .when(!isStill, (el) => el.transition('opacity', FADE_MS))
      .text_color(isNew ? t.foreground : t.dim)
      .on_mouse_down('left', (e, cx) =>
        card.press(() => {
          // as they stand now: the line may have been drawn before an older tip came
          const tips = crow?.standing()?.tips ?? [];
          crow?.opened();
          redrawIfChanged(cx);

          // the bounds' own type loses its x and y in our check
          const at = /** @type {import('gpui-kit').Point} */ (
            /** @type {unknown} */ (e.bounds ?? e.position)
          );

          return crowCardSpec(tips, at);
        }),
      )
      .child(
        div()
          .relative()
          .flex_none()
          .w(34)
          .h(20)
          .child(
            svg('mods/x-herdr-status/crow.svg')
              .w(34)
              .h(20)
              .text_color(isNew ? t.foreground : t.dim)
              .opacity(isNew ? 1 : 0.45),
          )
          .when(isNew, (el) => el.child(unopenedDot(t))),
      )
      .child(
        div()
          .min_w(0)
          .overflow_hidden()
          .whitespace_nowrap()
          .text_ellipsis()
          .text_size(SIZE.secondary)
          .child(tip.line),
      );

  return {
    /** the bar's free stretch, as wide with a tip as without @param {Theme} t */
    draw(t) {
      const at = hasRoom ? crow?.standing() : null;

      return h_flex()
        .id('crow-stretch')
        .flex_1()
        .min_w(0)
        .overflow_hidden()
        .on_size_change((size, cx) => {
          const fits = drawnSize(size.width) >= ROOM_MIN;
          if (fits === hasRoom) return;
          hasRoom = fits;
          if (drawn) cx.notify();
        })
        .when(Boolean(at), (el) =>
          el.child(line(t, /** @type {NonNullable<typeof at>} */ (at))),
        );
    },
    /** @param {Context} cx */
    start(cx) {
      // what `init` itself starts may run under another mod's store
      cx.timer.after(0, (cx) => {
        crow = createCrowTip({
          log:   (words) => console.error(words),
          now:   Date.now,
          store: localStorage,
        });
        let isFirst = true;
        onFolderChange(cx, FOLDER, async (cx) => {
          await readFile(cx, isFirst);
          isFirst = false;
        });
        // it reads no file, and an idle bar still drops yesterday's tip: so it does not rest with the threads
        cx.timer.every(MINUTE_MS, (cx) => {
          redrawIfChanged(cx);
        });
      });
    },
  };
}
