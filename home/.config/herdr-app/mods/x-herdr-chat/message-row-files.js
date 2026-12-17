// a message's pictures and files as rows draw them (a square per picture, a chip per file, a file row) and the dim line
// under a bubble with its time, its state and its reactions
import { h_flex, v_flex } from 'gpui-base';
import { div, image, svg } from 'gpui-kit';

import { fileName } from './attach.js';
import { messageDetails } from './details.js';
import { isSentRow, isUnsendRow } from './files.js';
import { REACT_PRESS } from './his-reactions.js';
import { ICONS } from './icons.js';
import { noteDots, numberedNotes } from './note-dots.js';
import { toneOf } from './note-states.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {Pick<import('./message-row.js').MessageRowsDeps, 'column' | 'hisReactionsOn' | 'notesOn' | 'reactionsOn' | 'sent'>} MessageRowFilesDeps */

// a picture his message sent or a reply names, a square under the words
const SENT_THUMB = 96;
// the add-a-reaction button's square on a dim line, as tall as the line
const REACT_ICON = 22;
/**
 * a reaction as T7 draws it: the emoji at 14 px in a 22 px chip, radius 6; under a reply on an ink tint, under his own
 * message on none
 * @param {Theme} t @param {string} emoji @param {boolean} isGround
 */
const chip = (t, emoji, isGround) =>
    div()
        .h(22)
        .min_w(22)
        .px(3)
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .when(isGround, (el) =>
            el.bg(
                /** @type {import('gpui-kit').Color} */ (`${t.foreground}17`),
            ),
        )
        .text_size(14)
        .child(emoji);

/**
 * his message on the right, the line under it as wide as the message
 * @param {import('gpui-kit').Element | import('gpui-kit').Entity | null} message
 * @param {import('gpui-kit').Element | import('gpui-kit').Entity | null} line
 */
export const hisColumn = (message, line) =>
    v_flex()
        .w_full()
        .items_end()
        .child(
            v_flex()
                .max_w_full()
                .items_end()
                // T7: the line 3 px under his message
                .gap(3)
                .children([message, line].filter((el) => el !== null)),
        );

/** @param {MessageRowFilesDeps} deps */
export function createMessageRowFiles(deps) {
    /**
     * the pictures and files a message carries: a square per picture, a chip per file; his on the right, a reply's on
     * the left. in a list row no press handler, one there blanks the whole list (herdr-app#894); its body hands one in
     * @param {Row} row @param {Theme} t
     * @param {import('./message-body.js').Pressing} [pressing]
     */
    function sentFiles(row, t, pressing = (el) => el) {
        return h_flex()
            .gap(6)
            .flex_wrap()
            .when(isSentRow(row.id), (el) => el.justify_end())
            .max_w(deps.column())
            .cursor_pointer()
            .children(
                row.pictures.map((picture) => {
                    const rel = deps.sent.relOf(picture);
                    const square = div()
                        .size(SENT_THUMB)
                        .flex_none()
                        .flex()
                        .items_center()
                        .justify_center()
                        .rounded(8)
                        .overflow_hidden()
                        .bg(t.raised)
                        .border(1)
                        .border_color(t.border)
                        .text_color(t.dim)
                        .child(rel ? image(rel).size_full() : ICONS.picture);
                    return pressing(square, picture.id);
                }),
            )
            .children(
                row.files.map((path) =>
                    div()
                        .px(8)
                        .py(3)
                        .rounded(6)
                        .border(1)
                        .border_color(t.border)
                        .text_size(12)
                        .text_color(t.muted)
                        .child(`📎 ${fileName(path)}`),
                ),
            );
    }

    /**
     * the dim line under a bubble, one state and its own time (FRM-594): always drawn, a tooltip in a list row never
     * showed for him (herdr-app#598)
     * @param {Row} row @param {Theme} t
     * @param {import('./message-body.js').Pressing | null} [pressing] given, the line draws the react icon he presses
     */
    function detailsLine(row, t, pressing = null) {
        const details = messageDetails(row, Date.now());
        const mark = details?.mark;
        const reactions = deps.reactionsOn(row);
        const his = deps.hisReactionsOn(row);
        const isReply = row.kind !== 'mine' && !isSentRow(row.id);
        // the mark leads its time, «✓✓ 19:53» (dima, 2026-12-08 20:04)
        const state = [
            ...(mark
                ? [
                      // T7: a taken message's double check in the taken green, a sent one's check in grey, 15 px in 18
                      h_flex()
                          .w(18)
                          .justify_center()
                          .text_color(mark === '✓✓' ? t.done : t.dim)
                          .child(
                              svg(
                                  mark === '✓✓'
                                      ? ICONS.checkTaken
                                      : ICONS.checkSent,
                              ).size(15),
                          ),
                  ]
                : []),
            ...(details ? [details.when] : []),
        ];
        const given = [
            // the agent's reactions on this message (FRM-582 A), at the line's own size: one landing never moves the rows
            // below
            ...reactions.map((emoji, i) =>
                chip(t, emoji, isReply).id(`reaction-${row.id}-${i}`),
            ),
            // his own reactions (FRM-582 B): the same chip, T7 draws no difference
            ...his.map((emoji) => chip(t, emoji, isReply)),
        ];
        // the react icon's room on every line, so the measured copy, which draws none, keeps the same height
        const react = pressing
            ? pressing(
                  div()
                      .id(`react-${row.id}`)
                      .size(REACT_ICON)
                      .flex()
                      .items_center()
                      .justify_center()
                      .rounded(6)
                      .cursor_pointer()
                      .text_color(t.muted)
                      .hover((st) => st.bg(t.hover))
                      .child(svg(ICONS.react).size(15)),
                  REACT_PRESS,
              )
            : div().size(REACT_ICON);
        const dots = noteDots(t, row.id, deps.notesOn(row), pressing);
        const line = h_flex()
            .h(22)
            .px(4)
            .gap(4)
            .items_center()
            .text_size(12)
            .text_color(t.dim);
        // a waiting message has no reactions yet, and its ↩️ stands beside its time
        if (isUnsendRow(row.id)) return line.children(state);
        // under a reply T7 draws the time, the button, then the reactions: one landing goes at the end, nothing moves
        if (isReply) return line.children([...dots, ...state, react, ...given]);
        // under his own message the line sits at the right as T7 draws it, reactions, the icon, then the state: a reaction
        // comes and goes on the left, so the state at the right edge stands still (FRM-723:W22, W53)
        return line
            .justify_end()
            .pr(0)
            .children([...dots, ...given, react, ...state]);
    }

    /** a bubble's dim line drawn in a view of its own, the one place a press is heard (herdr-app#894) @param {Row} row */
    const hasLine = (row) =>
        row.kind === 'reply' ||
        (row.kind === 'mine' &&
            Boolean(row.text) &&
            !row.isWaiting &&
            !row.pictures.length &&
            !row.files.length);
    /** what a dim line draws from: while it stays the same, so does the line @param {Row} row @param {Theme} t */
    const lineLook = (row, t) =>
        JSON.stringify([
            t.accent,
            t.muted,
            t.border,
            messageDetails(row, Date.now()),
            deps.reactionsOn(row),
            deps.hisReactionsOn(row),
            numberedNotes(deps.notesOn(row)).map(({ note }) => [
                note.id,
                toneOf(note),
            ]),
        ]);

    /**
     * a file a reply names, its own row under the reply (FRM-587): the list's item click opens it. no press or hover
     * handler in here, one inside a list row blanks the whole list (herdr-app#894)
     * @param {Row} row @param {Theme} t @param {import('gpui-kit').Entity | null} [body] the view that draws its squares
     */
    function fileRow(row, t, body = null) {
        // a message still in Claude Code's queue: its × takes it back to the quill (FRM-563 b+c)
        if (isUnsendRow(row.id))
            return h_flex()
                .w_full()
                .justify_end()
                .items_center()
                .gap(2)
                .child(
                    // ↩️, his pick (20:40): a hover cannot recolour a glyph in herdr, so the emoji keeps its own colours and the hover
                    // shows as a soft disc behind it
                    div()
                        .size(18)
                        .flex()
                        .items_center()
                        .justify_center()
                        .rounded_full()
                        .text_size(13)
                        .text_color(t.muted)
                        .cursor_pointer()
                        .hover((st) => st.bg(t.border))
                        .child('↩️'),
                )
                .child(detailsLine(row, t));
        if (isSentRow(row.id))
            return hisColumn(
                body ?? sentFiles(row, t),
                row.isWaiting ? null : detailsLine(row, t),
            );
        if (row.pictures.length)
            return body ? div().child(body) : sentFiles(row, t);
        return h_flex()
            .gap(6)
            .items_center()
            .self_start()
            .px(8)
            .py(3)
            .rounded(6)
            .border(1)
            .border_color(t.border)
            .cursor_pointer()
            .text_size(12)
            .text_color(t.muted)
            .child(ICONS.file)
            .child(div().truncate().child(row.text));
    }

    /**
     * a click on a message's or a reply's pictures: the pictures it opens, whole, the one pressed shown, the first when the
     * press was beside them; ← → reach the rest
     * @param {readonly Row[]} rows @param {string} key @param {string | null} pressed a picture's id @returns {{ files: string[], at: number } | null}
     */
    function picturesAt(rows, key, pressed) {
        const row = rows.find(
            (r) => r.id === key.replace(/#(?:above|below)$/, ''),
        );
        // his words select on a click; only the squares' own row opens the viewer
        if (row?.kind !== 'file') return null;
        const pictures = row.pictures.filter((p) => deps.sent.pathOf(p));
        const at = pressed ? pictures.findIndex((p) => p.id === pressed) : 0;
        // the picture pressed opens, or nothing: never a sibling in its place
        return pictures[at]
            ? { at, files: pictures.flatMap((p) => deps.sent.pathOf(p) ?? []) }
            : null;
    }

    return {
        detailsLine,
        fileRow,
        hasLine,
        lineLook,
        picturesAt,
        sentFiles,
    };
}
