// the plain parts of the chat's frame, each drawn from what it is handed: the head it has as a popup, the lines that say
// why nothing shows, the note over the quill, the layer that takes a dropped file
import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { closeOverlay } from 'herdr';

import { DOCK_INSET, LEDGE } from './band.js';

/** @typedef {import('./chat-types.js').Theme} Theme */

/** @param {Theme} t @param {string} overlay */
export const overlayHead = (t, overlay) =>
    h_flex()
        .px(12)
        .py(6)
        .justify_between()
        .items_center()
        .border_color(t.border)
        .child(div().text_color(t.muted).child('the new chat'))
        .child(
            div()
                .id('chat-close')
                .px(10)
                .py(3)
                .rounded(6)
                .bg(t.raised)
                .child('close')
                .on_click(() => closeOverlay(overlay)),
        );

/** a read that failed, over the rows still shown @param {Theme} t @param {string} error */
export const errorLine = (t, error) =>
    div()
        .px(12)
        .py(4)
        .text_size(12)
        .text_color(t.muted)
        .bg(t.raised)
        .child(error);

/** what stands in the list's place while it has no row @param {Theme} t @param {string} words */
export const emptyView = (t, words) =>
    div()
        .flex_1()
        .flex()
        .items_center()
        .justify_center()
        .text_color(t.muted)
        .child(words);

/**
 * a line in the quill's column, over the card's own words, however wide the chat is
 * @param {string} note @param {import('gpui-kit').Color} color @param {number} column its width
 */
export const noteLine = (note, color, column) =>
    h_flex()
        .w_full()
        .flex_none()
        .justify_center()
        .px(18)
        .pb(6)
        .child(
            div()
                .w_full()
                .max_w(column)
                .px(DOCK_INSET + LEDGE.inset)
                .text_size(12)
                .text_color(color)
                .child(note),
        );

/**
 * a file dropped anywhere on the chat joins the quill (FRM-620:W79): over it all, since a drop is a mouse-up and a link or
 * the viewer under the pointer takes one; herdr lets every click through a layer that only takes a drop
 * @param {(paths: string[], cx: any) => void} onFiles
 */
export const dropLayer = (onFiles) =>
    div()
        .absolute()
        .top(0)
        .left(0)
        .size_full()
        .on_drop((e, cx) => onFiles(e?.paths ?? [], cx));
