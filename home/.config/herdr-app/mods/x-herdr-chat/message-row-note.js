// a note of his as a row draws it, under its message
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { EMOJI_13 } from './message-row-tool.js';
import { toneColor } from './note-marks.js';
import { PITCH } from './pitcher.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */

// a note card's state as T7 says it: the bell's emoji for where it stands, and its strip's colour
/** @param {import('./note-states.js').NoteTone} tone @param {Theme} t @returns {import('gpui-kit').Color} */
const noteStripColor = (tone, t) => {
  const theme = /** @type {Record<string, any>} */ (t);

  return (
    {
      catch: theme.done,
      pitch: theme.note_waits,
      ready: theme.note_parked,
    }[ tone ] ?? toneColor(tone, t)
  );
};

/**
 * a note of his under its message, a card as T7 draws it: an ink 4.5 % ground, a 3 px strip in its state's colour,
 * its number, its words whole at 13 px, its state's emoji and word at the right; the list's item click opens it
 * @param {Row} row @param {Theme} t
 * @param {{ isUnder: boolean, pad: number, strip: import('gpui-kit').Color }} reply `isUnder`: it follows a reply's strip; `pad`: the row's own padding
 */
export const noteRow = (row, t, { isUnder, pad, strip }) => {
  const tone = row.note?.tone ?? 'catch';
  const { emoji, word } = PITCH[ row.note?.pitch ?? 'catch' ];
  const ink = /** @type {import('gpui-kit').Color} */ (`${ t.foreground }0b`);
  const isMine = Boolean(row.note?.isMine);
  // T7: under a reply's strip the cards stand at its words' left edge, the strip running on beside them
  const isUnderStrip = !isMine && isUnder;
  const card = h_flex()
    .w_full()
    // T7: the first card 5 px under its reply's foot, the next ones 5 apart (round 4 read 5.5 at 6.5 here); a row's
    // own padding and its 2 px find edges stand between
    .mt(row.note?.isFirst ? 6 - pad - 4 : 5 - 4)
    .when(isMine, (el) => el.justify_end())
    .child(
      h_flex()
        .max_w(672)
        .flex_1()
        .min_w(0)
        .gap(8)
        .items_start()
        // T7's 3 px strip clipped by the card's round corners: a left border follows the curve, where a
        // painted strip under a clip stays square; the 14 px in counts it
        .border_l_3()
        .border_color(noteStripColor(tone, t))
        .pl(11)
        .pr(10)
        .py(6)
        .rounded(8)
        .bg(ink)
        .cursor_pointer()
        .hover((st) => st.bg(t.hover))
        .text_size(13)
        .line_height('20px')
        .text_color(t.muted)
        .child(
          div()
            .flex_none()
            .font_semibold()
            .text_color(t.foreground)
            .child(String(row.note?.number ?? '')),
        )
        // a grade says so by its thumb (FRM-630)
        .when(Boolean(row.note?.mark), (el) =>
          el.child(
            div()
              .flex_none()
              .text_size(EMOJI_13)
              .child(row.note?.mark ?? ''),
          ),
        )
        .child(div().flex_1().min_w(0).child(row.text))
        // T7: the emoji's 12 px glyph, which herdr draws at text size 10 (11 drew 13), 6 px before the word
        .child(
          h_flex()
            .flex_none()
            .gap(6)
            .items_center()
            .whitespace_nowrap()
            .font_semibold()
            .text_color(t.foreground)
            .child(div().text_size(10).child(emoji))
            .child(word),
        ),
    );

  return isUnderStrip ? underStrip(row, card, strip) : card;
};

/**
 * the ↩️ under a note's card while the note waits in Claude Code's queue, at the card's right edge
 * @param {Row} row @param {import('gpui-kit').Element} line the ↩️ and its time
 * @param {{ isUnder: boolean, strip: import('gpui-kit').Color }} reply
 */
export const noteTakeBackRow = (row, line, { isUnder, strip }) => {
  if (row.note?.isMine) return line;
  const under = div().w_full().max_w(672).child(line);

  return isUnder ? underStrip(row, under, strip) : under;
};

/**
 * a row under a reply's words, the reply's strip running on beside it
 * @param {Row} row @param {import('gpui-kit').Element} child @param {import('gpui-kit').Color} strip
 */
const underStrip = (row, child, strip) =>
  // the strip from the row's top edge, where the reply's or the card above's ends, to 3 px above the last card's
  // foot, as T7's column ends it; a flex box, so the card's margin stays inside it and never moves the strip
  v_flex()
    .relative()
    .w_full()
    .pl(17)
    .child(
      div()
        .absolute()
        .left('0px')
        .top('-2px')
        .bottom(row.note?.isLast ? '3px' : '-2px')
        .w(3)
        .when(Boolean(row.note?.isLast), (el) => el.rounded_b(3))
        .bg(strip),
    )
    .child(child);
