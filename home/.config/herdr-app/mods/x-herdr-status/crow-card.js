// crow's card over the bar: today's tips whole, the newest on top, each word to be selected and read aloud. it is this
// mod's popup, opened by the line (crow-line.js) with the tips as they stood at the press

import { h_flex, v_flex } from 'gpui-base';
import { Background, div, PathBuilder } from 'gpui-kit';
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
const RADIUS = 12;
const GAP = 8;
// room for the card's shadow, or the popup's edge cuts it square
const SHADOW = 12;
const SIDE = 18;
const TOP = 14;
const FOOT = 15;
const HEAD_GAP = 6;
// the window's edge stays clear of the popup
const EDGE = 4;
// a card with more than it shows: its words fade out over this much, then the bare ground down to its round corner
const FADE = 32;
const FADE_FOOT = RADIUS;
// the scrollbar's own strip, never faded
const BAR = 12;

/** the lines these words take, a word that no longer fits going whole to the next one @param {string} words @param {number} letters letters a line holds */
function linesOf(words, letters) {
  let lines = 1;
  let used = 0;

  for (const word of words.split(' ')) {
    if (used && used + 1 + word.length > letters) {
      lines += 1;
      used = 0;
    }
    used += (used ? 1 : 0) + word.length;
    // one longer than a line breaks inside
    lines += Math.floor(used / letters);
    used %= letters;
  }

  return lines;
}

/** no less than the tips need whole: herdr tells no height before it is drawn @param {Tip[]} tips @param {number} size */
function wholeHeight(tips, size) {
  // the widest measured letter is half the text's size
  const letters = Math.floor((WIDTH - 2 * SIDE) / (size * 0.56));
  const lines = tips
    .flatMap(({ tip }) => tip.split('\n'))
    .reduce((sum, words) => sum + linesOf(words, letters), 0);
  const heads = tips.length * (TOP + SIZE.small * 1.7 + HEAD_GAP + FOOT + 1);

  return Math.ceil(heads + lines * size * 1.7) + 2;
}

/**
 * its popup has no frame and a little more height than the card needs: the card stands at its foot, right over the line,
 * as tall as its words, or as the window over the line when they need more
 * @param {Tip[]} tips @param {{ x: number, y: number }} line the line's place in the window
 * @returns {import('herdr').OverlaySpec}
 */
export function crowCardSpec(tips, line) {
  // a press tells its place in window px, the popup's size is drawn px
  const zoom = Number(settings().zoom) || 1;
  const whole = wholeHeight(tips, readingSize());
  const room = Math.floor((line.y - EDGE) / zoom) - GAP - SHADOW;
  const height = Math.min(whole, room);

  return {
    at: {
      x: line.x - SHADOW * zoom,
      y: line.y - (GAP + SHADOW + height) * zoom,
    },
    frame:  'none',
    height: height + GAP + SHADOW,
    kind:   'popup',
    mod:    'x-herdr-status',
    props:  { crowTips: tips, height, isCut: whole > room },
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

const box = () =>
  PathBuilder.fill()
    .move_to('0%', '0%')
    .line_to('100%', '0%')
    .line_to('100%', '100%')
    .line_to('0%', '100%')
    .close()
    .build();

/**
 * the words fade out at the card's foot where more follows. the last tip ends a fade higher, so at the end this lies on
 * bare ground and is not seen: it needs no scroll place
 * @param {import('./status-types.js').Color} ground `#rrggbb`
 */
const moreFollows = (ground) =>
  v_flex()
    .id('crow-card-more')
    .absolute()
    .left(0)
    .right(BAR)
    .bottom(0)
    .child(
      div()
        .relative()
        .h(FADE)
        .child(
          globalThis.window
            .paint_path(
              box(),
              Background.linear_gradient(
                180,
                /** @type {import('./status-types.js').Color} */ (
                  `${ ground }00`
                ),
                ground,
              ),
            )
            .absolute()
            .top(0)
            .left(0)
            .size_full(),
        ),
    )
    .child(
      div()
        .h(FADE_FOOT)
        .rounded_bl(RADIUS - 1)
        .bg(ground),
    );

/** @param {Theme} t */
export function crowCard(t) {
  const { crowTips, height, isCut, overlay } =
    /** @type {{ crowTips: Tip[], height: number, isCut: boolean, overlay: string }} */ (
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
        .relative()
        .flex_none()
        .w_full()
        .max_h(height)
        // herdr scrolls inside a set height alone: under a greatest one it draws the words whole and only cuts them
        .when(isCut, (el) => el.h(height))
        .overflow_hidden()
        .rounded(RADIUS)
        .border_1()
        .border_color(edge)
        .bg(ground)
        .shadow_md()
        .child(
          // the tips alone scroll: herdr moves a scroll box's own edge and ground with its words
          v_flex()
            .id('crow-card-tips')
            .w_full()
            .when(isCut, (el) => el.h_full().overflow_y_scrollbar())
            .children(
              crowTips.map((tip, i) =>
                v_flex()
                  .flex_none()
                  .px(SIDE)
                  .pt(TOP)
                  .pb(
                    isCut && i === crowTips.length - 1
                      ? FADE + FADE_FOOT
                      : FOOT,
                  )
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
        )
        .when(isCut, (el) => el.child(moreFollows(ground))),
    );
}
