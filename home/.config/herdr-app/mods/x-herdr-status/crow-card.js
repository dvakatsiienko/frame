// crow's card over the bar: today's tips whole, the newest on top, each word to be selected and read aloud. it is this
// mod's popup, opened by the line (crow-line.js) with the tips as they stood at the press

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { closeOverlay, props, settings, shared } from 'herdr';

import { LOOK_KEY, lookOf } from './chat-look.js';
import { emoji } from './emoji-names.js';
import { clockOf, markdownText } from './look.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./crow-tip.js').Tip} Tip */
/** @typedef {import('./status-types.js').Theme} Theme */

/** the chat's own */
const readingSize = () => lookOf(shared(LOOK_KEY)).size;

/** the shared key the card writes as it closes */
export const CROW_CARD_CLOSED = 'x-herdr.crow-tip-closed';

const WIDTH = 500;
const HEIGHT_MAX = 392;
const GAP = 8;
// room for the card's shadow, or the popup's edge cuts it square
const SHADOW = 12;
const SIDE = 18;
const TOP = 14;
const FOOT = 15;
const HEAD_GAP = 6;

/** no less than the card needs: herdr tells no height before it is drawn @param {Tip[]} tips @param {number} size */
function roomFor(tips, size) {
  // letters a line holds, with the words that wrap early; the widest measured letter is half the text's size
  const letters = (WIDTH - 2 * SIDE) / (size * 0.56);
  const lines = tips
    .flatMap(({ tip }) => tip.split('\n'))
    .reduce(
      (sum, words) => sum + Math.max(1, Math.ceil(words.length / letters)),
      0,
    );
  const heads = tips.length * (TOP + SIZE.small * 1.7 + HEAD_GAP + FOOT + 1);

  return Math.min(HEIGHT_MAX, Math.ceil(heads + lines * size * 1.7) + 2);
}

/**
 * its popup has no frame and a little more height than the card needs: the card stands at its foot, right over the line,
 * as tall as its words
 * @param {Tip[]} tips @param {{ x: number, y: number }} line the line's place in the window
 * @returns {import('herdr').OverlaySpec}
 */
export function crowCardSpec(tips, line) {
  const height = roomFor(tips, readingSize());
  // a press tells its place in window px, the popup's size is drawn px
  const zoom = Number(settings().zoom) || 1;

  return {
    at: {
      x: line.x - SHADOW * zoom,
      y: Math.max(4, line.y - (GAP + SHADOW + height) * zoom),
    },
    frame:  'none',
    height: height + GAP + SHADOW,
    kind:   'popup',
    mod:    'x-herdr-status',
    props:  { crowTips: tips, height },
    width:  WIDTH + 2 * SHADOW,
  };
}

/** her words are plain: no sign in them reads as markdown, and a line of a list stays a line @param {string} words */
const plain = (words) =>
  words.replace(/[!-/:-@[-`{-~]/g, '\\$&').replace(/(?<!\n)\n(?!\n)/g, '\\\n');

/** @param {Tip} tip @param {boolean} isNewest its first sentence stands bold */
export const tipMarkdown = ({ line, tip }, isNewest) =>
  isNewest && tip.startsWith(line)
    ? `**${ plain(line) }**${ plain(tip.slice(line.length)) }`
    : plain(tip);

/** @param {string} thread */
const emojiOf = (thread) =>
  thread.startsWith('clio wing')
    ? '🪽'
    : thread.startsWith('clio')
      ? emoji('badge-clio')
      : '🪼';

/** @param {Theme} t */
export function crowCard(t) {
  const { crowTips, height, overlay } =
    /** @type {{ crowTips: Tip[], height: number, overlay: string }} */ (
      props()
    );
  const ground = t.band_ground ?? t.popover;
  const edge = t.band_edge ?? t.border;

  // herdr gives a frameless popup's view no height of its own
  return v_flex()
    .h(height + GAP + SHADOW)
    .pt(SHADOW)
    .px(SHADOW)
    .pb(GAP)
    .child(
      div()
        .id('crow-card-above')
        .flex_1()
        .on_mouse_down('left', () => closeOverlay(overlay)),
    )
    .child(
      v_flex()
        .id('crow-card')
        .w_full()
        .max_h(HEIGHT_MAX)
        .overflow_y_scrollbar()
        .rounded(12)
        .border_1()
        .border_color(edge)
        .bg(ground)
        .shadow_md()
        .children(
          crowTips.map((tip, i) =>
            v_flex()
              .flex_none()
              .px(SIDE)
              .pt(TOP)
              .pb(FOOT)
              .gap(HEAD_GAP)
              .when(i > 0, (el) => el.border_t_1().border_color(edge))
              .child(
                h_flex()
                  .gap(5)
                  .items_center()
                  .text_size(SIZE.small)
                  .text_color(t.dim)
                  .child(div().flex_none().w(18).child(emojiOf(tip.thread)))
                  .child(
                    div()
                      .flex_1()
                      .font_semibold()
                      .when(i === 0, (el) => el.text_color(t.foreground))
                      .child(tip.thread),
                  )
                  .child(clockOf(new Date(tip.at), 2)),
              )
              .child(
                markdownText(
                  `crow-tip-${ tip.id }`,
                  tipMarkdown(tip, i === 0),
                  i === 0 ? t.foreground : t.dim,
                  readingSize(),
                ),
              ),
          ),
        ),
    );
}
