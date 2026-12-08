// one message row as the chat draws it: his bubble, a reply with its fold, a run of tool calls, a file; and the rows
// the list shows of the model's, with which replies he opened and which tool calls are open
import { TextView, h_flex, v_flex } from 'gpui-base';
import { div, image, svg } from 'gpui-kit';
import { home } from 'herdr';

import { fileName } from './attach.js';
import { messageDetails } from './details.js';
import { blockSource, drawnBlocks, replyBlocks } from './drawn.js';
import { fileAt, isSentRow, isUnsendRow, withFileRows } from './files.js';
import { replyFold } from './fold.js';
import { REACT_PRESS } from './his-reactions.js';
import { ICONS } from './icons.js';
import { linkNotes } from './note-links.js';
import { noteMarks, toneColor } from './note-marks.js';
import { noteIdOf, noteRows } from './note-rows.js';
import { clockOf, firstWords } from './relay.js';
import { sideNoteRow, sideNotesByRow } from './side-notes.js';
import { SIDE_FOLD, createSideKeys, sideFace, sideFrame } from './side-row.js';
import { tint } from './tint.js';
import {
    createToolFolds,
    isCallRow,
    isCardRow,
    withCallRows,
} from './tool-folds.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */

// the share of the room a bubble may take
const BUBBLE_SHARE = 0.8;
// the room above and below each row, per spacing
const ROW_PAD = { normal: 6, roomy: 10, tight: 3 };
// a picture his message sent or a reply names, a square under the words
const SENT_THUMB = 96;
// the react icon's square on a dim line, no taller than the line's 12 px text
const REACT_ICON = 16;
// herdr's markdown puts 9.6 px between paragraphs at any size and 0.24 of the font size between list items: at 13, 14
// and 15 the cut-off parts start every line on the very pixel one text view drew (probe shots of 1 Dec, FRM-723); a
// code block keeps its 8
const PARAGRAPH_GAP = 9.6;
const ITEM_EM = 0.24;
const BLOCK_GAP = 8;

/** the room above a block @param {import('./blocks.js').Block} block @param {number} size the chat's font size */
const gapOf = (block, size) => {
    if (block.kind !== 'text' || !block.gap) return BLOCK_GAP;
    return block.gap === 'item' ? size * ITEM_EM : PARAGRAPH_GAP;
};
// about how wide a character of a reply is, in px: the fold counts a bubble's lines from its width
const CHAR_PX = 7.5;
// how strong find paints a match, and the one it stepped to
const HIT_ALPHA = '4d';
// a note's words in its state's hue, told apart at a glance: parked red, ready amber, joined green (dima, 30 Nov,
// FRM-725:W3 W4). one quiet alpha for all three: the words are a link in the theme's accent over the mark, and a
// stronger mark reads it worse (his pick 16:54: «quiet marks for all three states»)
const NOTE_ALPHA = '2e';
const STEPPED_ALPHA = 'b3';

/**
 * @typedef {object} MessageRowsDeps
 * @property {() => number} column the readable column's width
 * @property {() => number} room the width a row may take: the list's, at most the column
 * @property {(row: Row) => readonly import('./note-states.js').Note[]} notesOn his notes on a row
 * @property {(row: Row) => readonly string[]} reactionsOn the agent's reactions on a message of his, oldest first
 * @property {(row: Row) => readonly string[]} hisReactionsOn his own reactions on a bubble, in the order he gave them
 * @property {(row: Row) => { quote: string, text: string, isJoined: boolean } | null} noteOf the note a message of his is, by
 *   its records
 * @property {() => ReturnType<typeof import('./find.js').createFind>} find the chat's search, which marks the rows and the words it matched
 * @property {() => import('./look.js').Look} look
 * @property {() => boolean} isShowMore his «Show more» switch (FRM-607)
 * @property {(id: string) => readonly number[]} heldIn the text views of a message that hold words he selected
 * @property {ReturnType<typeof import('./sent-pictures.js').createSentPictures>} sent
 * @property {() => readonly import('./side-notes.js').SideNote[]} sideNotes cc's «You should know» notes in the thread
 */

// a press on an open relay's head, the one place that folds it: a press in its words selects them
export const RELAY_FOLD = 'relay-fold';

/** @param {MessageRowsDeps} deps */
export function createMessageRows(deps) {
    // a reply's file rows, made once per reply version (files.js)
    /** @type {Map<string, { version: number, files: Row[] }>} */
    const fileRows = new Map();
    /** the waiting messages his × took back, gone from the list at the press (each id a one-off serial) @type {Set<string>} */
    const takenBack = new Set();
    // which tool-call folds and calls are open (PK-432)
    const toolFolds = createToolFolds();
    /** the long replies he opened with Show more, by row id @type {Set<string>} */
    const openReplies = new Set();
    /** the «You should know» notes he opened, by row id @type {Set<string>} */
    const openSides = new Set();
    // the notes near the view, each a stop in the Tab ring
    const sideKeys = createSideKeys();
    /** the relays he opened, by their key: a peer's `msg_id` or the call's id, so one stays open as pages load again
     * @type {Set<string>} */
    const openRelays = new Set();
    /** each text view's markdown as last drawn, `<row id>#<block>`, kept while words stand selected in it @type {Map<string, { source: string, linked: ReturnType<typeof linkNotes> }>} */
    const drawnLinks = new Map();
    /** the rows of the turn he reads now, which never fold @type {Set<string>} */
    let currentTurn = new Set();

    /**
     * @param {Row} row
     * @param {Theme} t
     * @param {string} pre what tells this copy's rich text from the measured copy's
     * @param {boolean} [isShown] the copy on screen: the hidden measured copy takes no part in a selection, or its
     *   words, laid over the shown ones, flicker into his selection as he scrolls (dima, 13:51)
     * @param {import('gpui-kit').Entity | null} [body] the view that draws its text views (message-body.js)
     * @param {import('gpui-kit').Entity | null} [line] the view that draws its dim line with the react icon (message-body.js)
     */
    function row(row, t, pre, isShown = true, body = null, line = null) {
        if (row.kind === 'start')
            return h_flex()
                .w_full()
                .justify_center()
                .py(10)
                .text_xs()
                .text_color(t.muted)
                .child('Start of thread');
        const { hits, isOpen } = deps.find().state;
        const base = row.id.replace(/#.*$/, '');
        const hit = !isOpen
            ? null
            : deps.find().current() === row.id
              ? 'current'
              : hits.some((h) => h.id === row.id || h.id === base)
                ? 'match'
                : null;
        const column = (/** @type {import('gpui-kit').Element} */ el) =>
            h_flex()
                .w_full()
                .justify_center()
                .child(
                    div()
                        .w_full()
                        .max_w(deps.column() + 36)
                        .px(18)
                        .py(ROW_PAD[deps.look().space] ?? ROW_PAD.normal)
                        .rounded(10)
                        .border(2)
                        .border_color(tint(t.background, '00'))
                        // find marks every row it matched, the one shown in his accent (dima, 17:34)
                        .when(hit === 'match', (e) =>
                            e.bg(tint(t.accent, '1f')),
                        )
                        .when(hit === 'current', (e) =>
                            e.bg(tint(t.accent, '38')).border_color(t.accent),
                        )
                        .child(el),
                );
        if (row.kind === 'file') return column(fileRow(row, t, body));
        if (row.kind === 'note') return column(noteRow(row, t));
        if (row.kind === 'side')
            return column(sideRow(row, t, pre, isShown, body));
        if (row.kind === 'relay')
            return column(relayRow(row, t, pre, isShown, body));
        if (row.kind === 'tool') return column(toolRow(row, t, pre, isShown));
        const most = Math.max(240, Math.floor(deps.room() * BUBBLE_SHARE));
        const fold = foldOf(row);
        const words = body ?? texts(row, t, pre, isShown);
        if (row.kind === 'mine')
            return column(
                v_flex()
                    .w_full()
                    .items_end()
                    .gap(2)
                    .when(Boolean(row.text) || row.isWaiting, (el) =>
                        el.child(
                            div()
                                .max_w(most)
                                .px(12)
                                .py(8)
                                .rounded(12)
                                // a waiting message is a dashed outline of his bubble until a turn takes it (FRM-563:W9, W10;
                                // his pick, 20:41)
                                .bg(
                                    row.isWaiting
                                        ? t.background
                                        : tint(t.accent, '33'),
                                )
                                .border(1)
                                .when(row.isWaiting, (el) => el.border_dashed())
                                .border_color(
                                    tint(t.accent, row.isWaiting ? '99' : '4d'),
                                )
                                .when(row.isWaiting, (el) => el.opacity(0.75))
                                .child(words),
                        ),
                    )
                    // a waiting message's time line is drawn by its × row, the × beside the time (his 20:24 steer)
                    .when(
                        !row.isWaiting &&
                            !row.pictures.length &&
                            !row.files.length,
                        (el) => el.child(line ?? detailsLine(row, t)),
                    ),
            );
        return column(
            v_flex()
                .w_full()
                .items_start()
                .gap(2)
                .child(
                    v_flex()
                        .max_w(most)
                        .px(12)
                        .py(8)
                        .gap(8)
                        .rounded(12)
                        .bg(t.raised)
                        .child(words)
                        // the line he clicks to open it: the list's item click does, herdr-app#894 keeps a press
                        // handler out of a row
                        .when(Boolean(fold), (el) =>
                            el.child(
                                div()
                                    .text_size(12)
                                    .text_color(t.accent)
                                    .cursor_pointer()
                                    .child(
                                        `▾ Show more · ${fold?.hidden ?? 0} more lines`,
                                    ),
                            ),
                        ),
                )
                .child(line ?? detailsLine(row, t)),
        );
    }

    /**
     * a message's text views, under one another
     * @param {Row} row @param {Theme} t @param {string} pre @param {boolean} [isShown]
     * @param {import('./message-body.js').Reporting} [reporting]
     */
    function texts(row, t, pre, isShown = true, reporting = (view) => view) {
        const id = stampOf(row, pre);
        /** @param {number} block @param {string} source */
        const viewAt = (block, source) =>
            reporting(
                textView(row, t, {
                    block,
                    id: row.kind === 'mine' ? id : `${id}-${block}`,
                    isShown,
                    source,
                }),
                block,
                source,
                isShown ? linkedOf(row, block, source).back : (range) => range,
            );
        if (row.kind === 'side' || row.kind === 'relay')
            return viewAt(0, row.text);
        if (row.kind === 'mine')
            return v_flex()
                .gap(8)
                .when(Boolean(row.quote), (el) =>
                    el.child(
                        div()
                            .text_size(12)
                            .text_color(t.muted)
                            .truncate()
                            .child(`on "${row.quote}"`),
                    ),
                )
                .child(viewAt(0, drawnBlocks(row)[0] ?? ''));
        const { size } = deps.look();
        return v_flex().children(
            (foldOf(row)?.shown ?? replyBlocks(row)).map((block, i) => {
                const view = viewAt(i, blockSource(block));
                // a paragraph or list item cut off its prose keeps the room herdr's markdown gave it inside one view
                const gap = i === 0 ? 0 : gapOf(block, size);
                return block.kind === 'text'
                    ? div().mt(gap).child(view)
                    : div()
                          .mt(gap)
                          .px(10)
                          .py(8)
                          .rounded(8)
                          .bg(t.background)
                          .border(1)
                          .border_color(t.border)
                          .child(view);
            }),
        );
    }

    /** how many text views a message draws @param {Row} row */
    const textsCount = (row) =>
        row.kind === 'reply'
            ? (foldOf(row)?.shown ?? replyBlocks(row)).length
            : 1;

    /**
     * a message of his that is a note sent as its own draws its words, its quote a dim line over them; one that joined a
     * turn is drawn by its note row alone (dima's o1, 26 Nov 15:20)
     * @param {Row} row @returns {Row[]}
     */
    function asNote(row) {
        if (row.kind !== 'mine') return [row];
        const note = deps.noteOf(row);
        if (note?.isJoined) return [];
        return note
            ? [{ ...row, look: 'note', quote: note.quote, text: note.text }]
            : [row];
    }

    /**
     * a relay as he left it: folded, or open with its own version so it is measured and drawn apart
     * @param {Row} row @returns {Row}
     */
    const asRelay = (row) => {
        if (!row.relay) return row;
        const isOpen = openRelays.has(row.relay.key);
        return {
            ...row,
            look: isOpen ? undefined : 'fold',
            version: row.version * 2 + (isOpen ? 1 : 0),
        };
    };

    /**
     * what a row's body draws (message-body.js)
     * @param {Row} row @param {Theme} t @param {string} pre @param {import('./message-body.js').Handlers} handlers
     */
    const drawBody = (row, t, pre, { keyed, pressing, reporting }) =>
        row.kind === 'file'
            ? sentFiles(row, t, pressing)
            : row.kind === 'relay'
              ? relayOpen(row, t, pre, true, pressing, reporting)
              : row.kind === 'side'
                ? sideFace(
                      row,
                      t,
                      row.look === 'fold'
                          ? null
                          : texts(row, t, pre, true, reporting),
                      (head) => keyed(pressing(head, SIDE_FOLD)),
                      Boolean(sideKeys.of(row.id)?.is_focused()),
                  )
                : texts(row, t, pre, true, reporting);

    /** what a row's body draws from: while it stays the same, so does what it draws @param {Row} row @param {Theme} t @param {string} pre */
    function bodyLook(row, t, pre) {
        const find = deps.find();
        const isHit = find.state.hits.some((h) => h.id === row.id);
        return [
            stampOf(row, pre),
            // a message of his that turns into a note draws other words at the same version
            row.look ?? '',
            // a note's head takes its keys once its focus handle is made
            sideKeys.of(row.id)
                ? `keyed${sideKeys.of(row.id)?.is_focused() ? '+' : ''}`
                : '',
            foldOf(row)?.hidden ?? '',
            isHit ? find.state.q : '',
            JSON.stringify(marksOf(row)),
            deps.heldIn(row.id).join(','),
            find.current() === row.id ? find.currentHit()?.n : '',
            ...row.pictures.map((p) => deps.sent.relOf(p) ?? ''),
            t.accent,
            t.ansi2,
            t.ansi4,
            t.ansi5,
            t.background,
            t.blocked,
            t.border,
            t.dim,
            t.muted,
            t.raised,
            t.working,
        ].join('|');
    }

    /** the words of his notes on a row @param {Row} row */
    function marksOf(row) {
        const notes = deps.notesOn(row);
        return notes.length ? noteMarks(notes, drawnBlocks(row)) : [];
    }

    /**
     * the marks one text view draws: a folded reply draws its first lines and a closing fence of its own, so a mark past
     * what it shares with the whole shows once it is open
     * @param {Row} row @param {number} block @param {string} source what the text view draws
     */
    function marksIn(row, block, source) {
        const whole = drawnBlocks(row)[block] ?? '';
        let shared = 0;
        while (shared < source.length && source[shared] === whole[shared])
            shared += 1;
        return marksOf(row).filter((m) => m.block === block && m.end <= shared);
    }

    /** a text view's markdown with his notes' words as links that open them (FRM-585 B5) @param {Row} row @param {number} block @param {string} source */
    function linkedOf(row, block, source) {
        const key = `${row.id}#${block}`;
        const drawn = drawnLinks.get(key);
        // words selected in it keep its markdown as last drawn, links and all: herdr reads a rewritten one as a new
        // text and lets them go; the links come after his next press (FRM-585:W77, the 🔎's round 1 P1)
        if (deps.heldIn(row.id).includes(block))
            return drawn?.source === source
                ? drawn.linked
                : {
                      at: (/** @type {number} */ n) => n,
                      back: (/** @type {{ start: number, end: number }} */ r) =>
                          r,
                      source,
                  };
        // in the order he made them, so of two on the same words the newer is the link
        const made = deps.notesOn(row).map((n) => n.id);
        const marks = marksIn(row, block, source).sort(
            (a, b) => made.indexOf(a.id) - made.indexOf(b.id),
        );
        const linked = linkNotes(source, marks);
        drawnLinks.set(key, { linked, source });
        return linked;
    }

    /**
     * one text view of a row, the words of his notes and find's matches painted behind its own: the stepped match last, so
     * it paints over. a mark moves no line, so the measured copy has none
     * @param {Row} row @param {Theme} t
     * @param {{ block?: number, id: string, isShown: boolean, source: string }} at `block` its place in the row
     */
    function textView(row, t, { block = 0, id, isShown, source }) {
        // the measured copy draws no link: a link's markup takes no room
        if (!isShown) return TextView.markdown(id, source).selectable(false);
        const linked = linkedOf(row, block, source);
        const plain = TextView.markdown(id, linked.source).selectable(true);
        const view = marksIn(row, block, source).reduce(
            (el, { end, start, tone }) =>
                el.highlight_range(
                    linked.at(start),
                    linked.at(end),
                    tint(toneColor(tone, t), NOTE_ALPHA),
                ),
            plain,
        );
        const find = deps.find();
        if (!find.state.hits.some((h) => h.id === row.id)) return view;
        const stepped = find.current() === row.id ? find.currentHit()?.n : null;
        return find
            .rangesOf(row)
            .filter((m) => m.block === block)
            .sort((a, b) => Number(a.n === stepped) - Number(b.n === stepped))
            .reduce(
                (el, { end, n, start }) =>
                    el.highlight_range(
                        linked.at(start),
                        linked.at(end),
                        tint(
                            t.accent,
                            n === stepped ? STEPPED_ALPHA : HIT_ALPHA,
                        ),
                    ),
                view,
            );
    }

    /**
     * a run of tool calls, folded behind 🛠️; opened, each call is a row that opens alone to its input (PK-432,
     * FRM-638:W23); an open call's json card is a row of its own, so a selection's release in it never closes the call
     * (FRM-659:W4). no press handler in here: the list's item click opens and closes (herdr-app#894)
     * @param {Row} row @param {Theme} t @param {string} pre
     */
    function toolRow(row, t, pre, isShown = true) {
        const isOpen = toolFolds.isOpen(row.id);
        const line = (/** @type {string} */ mark, /** @type {string} */ text) =>
            h_flex()
                .gap(6)
                .items_center()
                .text_size(12)
                .text_color(t.dim)
                .cursor_pointer()
                .child(div().flex_none().w(12).child(mark))
                .child(div().truncate().child(text));
        if (isCardRow(row.id))
            return div()
                .pl(36)
                .child(
                    div()
                        .px(10)
                        .py(6)
                        .rounded(6)
                        .bg(t.raised)
                        .border(1)
                        .border_color(t.border)
                        .text_size(12)
                        .child(
                            textView(row, t, {
                                id: `${pre}${row.id}@${row.version}`,
                                isShown,
                                source: drawnBlocks(row)[0] ?? '',
                            }),
                        ),
                );
        if (!isCallRow(row.id))
            return line(isOpen ? '▾' : '▸', `${ICONS.tools} ${row.text}`);
        return div()
            .pl(18)
            .child(line(isOpen ? '▾' : '▸', row.text));
    }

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
        // ✓✓ draws as one double check, its second tick tucked under the first, read in the accent
        const mark = details?.mark;
        const reactions = deps.reactionsOn(row);
        const his = deps.hisReactionsOn(row);
        return (
            h_flex()
                .px(4)
                .gap(4)
                .items_center()
                .text_size(12)
                .text_color(t.muted)
                .when(details !== null, (el) => el.child(details?.when ?? ''))
                .when(Boolean(mark), (el) =>
                    el.child(
                        h_flex()
                            .text_color(mark === '✓✓' ? t.accent : t.muted)
                            .child('✓')
                            .when(mark === '✓✓', (m) =>
                                m.child(div().ml(-6).child('✓')),
                            ),
                    ),
                )
                // the agent's reactions on this message (FRM-582 A), after its time and mark
                .when(reactions.length > 0, (el) =>
                    el.child(
                        // the line's own size: a reaction landing never moves the rows below
                        div()
                            .id(`reaction-${row.id}`)
                            .child(reactions.join(' ')),
                    ),
                )
                // his own reactions (FRM-582 B), marked in his accent
                .children(
                    his.map((emoji) =>
                        div()
                            .px(3)
                            .rounded(4)
                            .bg(tint(t.accent, '33'))
                            .child(emoji),
                    ),
                )
                // the react icon's room on every line, so the measured copy, which draws none, keeps the same height
                .child(
                    pressing
                        ? pressing(
                              div()
                                  .id(`react-${row.id}`)
                                  .size(REACT_ICON)
                                  .flex()
                                  .items_center()
                                  .justify_center()
                                  .rounded_full()
                                  .cursor_pointer()
                                  .text_color(t.muted)
                                  .hover((st) => st.bg(t.border))
                                  .child(svg(ICONS.react).size(12)),
                              REACT_PRESS,
                          )
                        : div().size(REACT_ICON),
                )
        );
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
        ]);

    /**
     * a note cc's «You should know» showed after this reply (FRM-717): the special bubbles' look, a bar in its own hue on
     * the left in the flow of the replies; folded, one line; open, its explanation
     * @param {Row} row @param {Theme} t @param {string} pre @param {boolean} isShown
     * @param {import('gpui-kit').Entity | null} body
     */
    function sideRow(row, t, pre, isShown, body) {
        const most = Math.max(240, Math.floor(deps.room() * BUBBLE_SHARE));
        return sideFrame(
            row,
            t,
            most,
            body ??
                sideFace(
                    row,
                    t,
                    row.look === 'fold' ? null : texts(row, t, pre, isShown),
                    (head) => head,
                ),
        );
    }

    /**
     * a message between threads (FRM-580): the special bubbles' frame in its direction's hue, on the side its words
     * say: «sent to» on the right like his own bubbles, «from» on the left like replies (his pick c, 3 Dec 19:15);
     * folded, one line; open, a head that folds it and the whole message
     * @param {Row} row @param {Theme} t @param {string} pre @param {boolean} isShown
     * @param {import('gpui-kit').Entity | null} body
     */
    function relayRow(row, t, pre, isShown, body) {
        const { hue, isOut, state, who } = relayLook(row, t);
        const most = Math.max(240, Math.floor(deps.room() * BUBBLE_SHARE));
        const isOpen = row.look !== 'fold';
        const frame = (isOpen ? v_flex() : h_flex())
            .max_w(most)
            .min_w(0)
            .rounded(8)
            .bg(tint(hue, '14'))
            .when(isOut, (el) => el.border_r_3())
            .when(!isOut, (el) => el.border_l_3())
            .border_color(tint(hue, 'b3'));
        const bubble = isOpen
            ? frame
                  .px(12)
                  .py(8)
                  .child(
                      body ??
                          relayOpen(
                              row,
                              t,
                              pre,
                              isShown,
                              (el) => el,
                              undefined,
                          ),
                  )
            : frame
                  .gap(6)
                  .items_center()
                  .px(10)
                  .py(3)
                  .cursor_pointer()
                  .hover((st) => st.bg(tint(hue, '24')))
                  .text_size(12)
                  .text_color(t.muted)
                  .child(div().flex_none().text_color(hue).child(who))
                  .child(
                      div()
                          .min_w(0)
                          .truncate()
                          .child(`· ${firstWords(row.text)}`),
                  )
                  // the time and the state stay whole: long words give way
                  .child(
                      div()
                          .flex_none()
                          .child(`· ${clockOf(row.at)}`),
                  )
                  .children(state ? [state] : []);
        return h_flex()
            .w_full()
            .when(isOut, (el) => el.justify_end())
            .child(bubble);
    }

    /**
     * an open relay's head, which folds it, over its whole message
     * @param {Row} row @param {Theme} t @param {string} pre @param {boolean} isShown
     * @param {import('./message-body.js').Pressing} pressing
     * @param {import('./message-body.js').Reporting | undefined} reporting
     */
    function relayOpen(row, t, pre, isShown, pressing, reporting) {
        const { hue, state, who } = relayLook(row, t);
        const head = h_flex()
            .gap(6)
            .items_center()
            .cursor_pointer()
            .text_size(12)
            .text_color(t.muted)
            .child(div().flex_none().text_color(hue).child(who))
            .child(clockOf(row.at))
            .children(state ? [state] : [])
            .child(div().text_color(t.dim).child('▴'));
        return v_flex()
            .gap(6)
            .child(pressing(head, RELAY_FOLD))
            .child(texts(row, t, pre, isShown, reporting));
    }

    /**
     * what tells a relay apart: in, «from» another thread; out, «sent to» one; a send not yet answered or refused says
     * so
     * @param {Row} row @param {Theme} t
     */
    function relayLook(row, t) {
        const relay = row.relay;
        const isOut = relay?.dir === 'out';
        const state =
            relay?.dir !== 'out' || relay.state === 'sent'
                ? null
                : relay.state === 'failed'
                  ? div()
                        .flex_none()
                        .text_color(t.blocked)
                        .child('· not delivered')
                  : div().flex_none().text_color(t.dim).child('· sending');
        return {
            hue: isOut ? t.ansi5 : t.ansi4,
            isOut,
            state,
            who:
                relay?.dir === 'out'
                    ? `sent to ${relay.to}`
                    : `from ${relay?.from ?? 'another thread'}`,
        };
    }

    /** a note of his under its message: the list's item click opens it @param {Row} row @param {Theme} t */
    const noteRow = (row, t) =>
        h_flex()
            .w_full()
            .when(Boolean(row.note?.isMine), (el) => el.justify_end())
            .child(
                h_flex()
                    .max_w(
                        Math.max(240, Math.floor(deps.room() * BUBBLE_SHARE)),
                    )
                    .min_w(0)
                    .gap(6)
                    .items_center()
                    .px(8)
                    .py(3)
                    .rounded(6)
                    .cursor_pointer()
                    .hover((st) => st.bg(t.hover))
                    .text_size(12)
                    .text_color(t.muted)
                    .child(row.note?.mark ?? '📝')
                    .child(div().min_w(0).truncate().child(row.text))
                    .child(
                        div()
                            .flex_none()
                            .text_color(
                                row.note ? toneColor(row.note.tone, t) : t.dim,
                            )
                            .child(`· ${row.note?.word ?? ''}`),
                    ),
            );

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
            return v_flex()
                .w_full()
                .items_end()
                .gap(2)
                .child(body ?? sentFiles(row, t))
                .when(!row.isWaiting, (el) => el.child(detailsLine(row, t)));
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

    /**
     * how a reply folds now: only a long one of an earlier turn, while his switch is on and he has not opened it; a
     * search hit shows whole
     * @param {Row} row
     */
    function foldOf(row) {
        if (row.kind !== 'reply' || openReplies.has(row.id)) return null;
        const { isOpen } = deps.find().state;
        if (isOpen && deps.find().state.hits.some((h) => h.id === row.id))
            return null;
        const width = deps.room() * BUBBLE_SHARE;
        return replyFold(
            replyBlocks(row),
            Math.floor(Math.max(240, width) / CHAR_PX),
            {
                isEarlierTurn: !currentTurn.has(row.id),
                isShowMoreOn: deps.isShowMore(),
            },
        );
    }

    /** whether a row holds words he may copy from or squares he may press @param {Row} row */
    const hasBody = (row) =>
        row.kind === 'reply' ||
        row.kind === 'side' ||
        (row.kind === 'relay' && row.look !== 'fold') ||
        (row.kind === 'mine' && Boolean(row.text)) ||
        (row.kind === 'file' && row.pictures.length > 0);
    /** the drawing a message's text views stand in: a new one is new text views @param {Row} row @param {string} pre */
    const stampOf = (row, pre) => `${pre}${row.id}@${row.version}`;

    /** the rows as the height book keys them: a folded reply is measured apart @param {readonly Row[]} rows */
    const booked = (rows) =>
        rows.map((row) => (foldOf(row) ? { ...row, look: 'fold' } : row));

    return {
        bodyLook,
        booked,
        /** a replaced transcript makes its file rows again */
        clearFiles() {
            fileRows.clear();
        },
        /** the old thread's opened replies, files and tool calls: none of them belongs to the next */
        clearThread() {
            openReplies.clear();
            openSides.clear();
            sideKeys.clear();
            drawnLinks.clear();
            fileRows.clear();
            toolFolds.clear();
        },
        drawBody,
        /** a bubble's dim line with its react icon @param {Row} row @param {Theme} t @param {import('./message-body.js').Pressing} pressing */
        drawLine: (row, t, pressing) => detailsLine(row, t, pressing),
        hasBody,
        hasLine,
        lineLook,
        /**
         * the turn he reads now: from his last message to the end, never folded
         * @param {readonly Row[]} rows
         */
        markTurn(rows) {
            let turnAt = 0;
            rows.forEach((r, i) => {
                if (r.kind === 'mine' && r.isTurnStart) turnAt = i;
            });
            currentTurn = new Set(rows.slice(turnAt).map((r) => r.id));
        },
        /**
         * a click on a row: a tool call opens or closes, a folded reply opens whole, pictures open in the viewer,
         * a file in its app, a note in its box
         * @param {readonly Row[]} rows @param {string} key @param {string | null} [picture] the square pressed, by its id
         * @returns {{ kind: 'redraw' } | { kind: 'pictures', files: string[], at: number } | { kind: 'file', path: string } | { kind: 'unsend', queued: string } | { kind: 'note', id: string } | null}
         */
        press(rows, key, picture = null) {
            const id = key.replace(/#(?:above|below)$/, '');
            const pressed = rows.find((r) => r.id === id);
            const note = pressed && noteIdOf(id);
            if (note) return { id: note, kind: 'note' };
            if (pressed && isUnsendRow(id)) {
                if (!pressed.queued) return null;
                // the bubble leaves at the press, before the pull: his words are on their way back (his 20:24 «clunky»)
                takenBack.add(id.slice(0, -'#unsend'.length));
                return { kind: 'unsend', queued: pressed.queued };
            }
            // a click in a tool call's card moves no fold and asks no redraw, so his selection there stays
            if (pressed?.kind === 'tool')
                return toolFolds.toggle(id) ? { kind: 'redraw' } : null;
            // a folded relay opens on any press, an open one folds only from its head
            if (pressed?.relay) {
                const { key } = pressed.relay;
                if (pressed.look === 'fold') openRelays.add(key);
                else if (picture === RELAY_FOLD) openRelays.delete(key);
                else return null;
                return { kind: 'redraw' };
            }
            // a folded note opens on any press, an open one folds only from its head
            if (pressed?.kind === 'side') {
                if (pressed.look === 'fold') openSides.add(id);
                else if (picture === SIDE_FOLD) openSides.delete(id);
                else return null;
                return { kind: 'redraw' };
            }
            if (pressed && foldOf(pressed)) {
                openReplies.add(id);
                return { kind: 'redraw' };
            }
            const opened = picturesAt(rows, key, picture);
            if (opened) return { kind: 'pictures', ...opened };
            const path = fileAt(rows, key);
            return path ? { kind: 'file', path } : null;
        },
        row,
        /**
         * the rows the list draws: the model's, less tool calls when he hides them, each reply's files after it
         * @param {readonly Row[]} rows @param {import('./look.js').Look} look
         */
        shown: (rows, look, sides = sideNotesByRow(rows, deps.sideNotes())) =>
            withCallRows(
                withFileRows(
                    rows
                        .filter(
                            (row) =>
                                !takenBack.has(row.id) &&
                                (look.tools !== 'hide' || row.kind !== 'tool'),
                        )
                        .flatMap(asNote)
                        .map(asRelay),
                    home(),
                    fileRows,
                    (row) => {
                        const marked = new Set(marksOf(row).map((m) => m.id));
                        return [
                            ...noteRows(row, deps.notesOn(row), (n) =>
                                marked.has(n.id),
                            ),
                            ...(sides.get(row.id) ?? []).map((note) => {
                                const id = `${row.id}#side-${note.shownAt}`;
                                return sideNoteRow(
                                    row,
                                    note,
                                    openSides.has(id),
                                );
                            }),
                        ];
                    },
                ),
                toolFolds,
            ),
        sideKeys,
        stampOf,
        texts,
        textsCount,
        /** Enter or Space on a note's head: it folds or opens @param {string} id */
        toggleSide(id) {
            if (!openSides.delete(id)) openSides.add(id);
        },
    };
}
