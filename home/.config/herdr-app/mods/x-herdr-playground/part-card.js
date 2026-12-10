// one part as the playground shows it: its name, what it does in plain words, then the part itself, live
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { SIZE } from './look.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').Element} Element */
/** @typedef {{ name: string, what: string, live: Element[], isWide?: boolean }} Part */

/** @param {Theme} t @param {Part} part */
export const partCard = (t, { isWide = false, live, name, what }) =>
    v_flex()
        .w(isWide ? 776 : 380)
        .max_w_full()
        .p(16)
        .gap(12)
        .rounded(6)
        .border_1()
        .border_color(t.border)
        .child(
            v_flex()
                .gap(2)
                .child(div().text_size(SIZE.main).font_semibold().child(name))
                .child(
                    div()
                        .text_size(SIZE.secondary)
                        .text_color(t.muted)
                        .child(what),
                ),
        )
        .child(h_flex().flex_wrap().items_center().gap(12).children(live));

/** a part's state in words, under or beside it @param {Theme} t @param {string} words */
export const stateWords = (t, words) =>
    div().text_size(SIZE.secondary).text_color(t.muted).child(words);
