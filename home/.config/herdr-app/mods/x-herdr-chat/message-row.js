// one message row as the chat draws it: his bubble, a reply with its fold, a run of tool calls, a file; and the rows
// the list shows of the model's, with which replies he opened and which tool calls are open
import { TextView, h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { home } from 'herdr';

import { replyEdge } from './contrast.js';
import { blockSource, drawnBlocks, replyBlocks } from './drawn.js';
import { fileAt, withFileRows } from './files.js';
import { replyFold } from './fold.js';
import { ICONS } from './icons.js';
import { createMessageRowFiles, hisColumn } from './message-row-files.js';
import { dotNoteOf } from './note-dots.js';
import { linkNotes } from './note-links.js';
import { markColor, noteMarks, toneColor } from './note-marks.js';
import { noteRows } from './note-rows.js';
import { isEmpty } from './note-states.js';
import { createOpenRows } from './open-rows.js';
import { pearlLayers } from './pearl.js';
import { PITCH } from './pitcher.js';
import { clockOf, firstWords } from './relay.js';
import {
    isCallRow,
    isCardRow,
    isUnsendRow,
    itemRow,
    noteIdOf,
    ownerOf,
    sideRowId,
} from './row-id.js';
import { sideNoteRow, sideNotesByRow } from './side-notes.js';
import { SIDE_FOLD, sideFace, sideFrame } from './side-row.js';
import { themeStamp } from './theme-stamp.js';
import { tint } from './tint.js';
import { createToolFolds, withCallRows } from './tool-folds.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */

// the share of the room a bubble may take
const BUBBLE_SHARE = 0.8;
// the room above and below each row, per spacing
const ROW_PAD = { normal: 6, roomy: 10, tight: 3 };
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
/** the found word you are on: the board turns it ink with white words, which herdr's highlight cannot draw (paint only),
 * so ink at this strength under the words, nearest it reads */
const STEPPED_INK = '59';

/**
 * @typedef {object} MessageRowsDeps
 * @property {() => number} column the readable column's width
 * @property {ReturnType<typeof import('./code-block.js').createCodeBlocks>} code a reply's code blocks, each over herdr's editor
 * @property {() => number} room the width a row may take: the list's, at most the column
 * @property {(row: Row) => readonly import('./note-states.js').Note[]} notesOn his notes on a row
 * @property {(row: Row) => readonly string[]} reactionsOn the agent's reactions on a message of his, oldest first
 * @property {(row: Row) => readonly string[]} hisReactionsOn his own reactions on a bubble, in the order he gave them
 * @property {(row: Row) => string} withoutNotes a message's words less the joined notes folded on top of it
 * @property {(row: Row) => { quote: string, text: string, isJoined: boolean } | null} noteOf the note a message of his is, by
 *   its records
 * @property {() => ReturnType<typeof import('./find.js').createFind>} find the chat's search, which marks the rows and the words it matched
 * @property {(id: string) => string} idNow the id of the row that holds a message's line now: an older page may rename it
 * @property {() => import('./chat-look.js').Look} look
 * @property {() => boolean} isShowMore his «Show more» switch (FRM-607)
 * @property {(id: string) => readonly number[]} heldIn the text views of a message that hold words he selected
 * @property {ReturnType<typeof import('./sent-pictures.js').createSentPictures>} sent
 * @property {() => readonly import('./side-notes.js').SideNote[]} sideNotes cc's «You should know» notes in the thread
 */

// a press on an open relay's head, the one place that folds it: a press in its words selects them

// a note card's state as T7 says it: the bell's emoji for where it stands, and its strip's colour
/** herdr draws an emoji a fifth larger than a browser: a 13 px board emoji is set at this size */
const EMOJI_13 = 13 / 1.2;
/** @param {import('./note-states.js').NoteTone} tone @param {Theme} t @returns {import('gpui-kit').Color} */
const noteStripColor = (tone, t) => {
    const theme = /** @type {Record<string, any>} */ (t);
    return (
        {
            catch: theme.done,
            pitch: theme.note_waits,
            ready: theme.note_parked,
        }[tone] ?? toneColor(tone, t)
    );
};

export const RELAY_FOLD = 'relay-fold';

/** @param {MessageRowsDeps} deps */
export function createMessageRows(deps) {
    /** a row's padding above and below, by his spacing pick */
    const rowPad = () => ROW_PAD[deps.look().space] ?? ROW_PAD.normal;
    /** a reply's left strip: the theme's own, else one the edge rule picks @param {Theme} t */
    const stripOf = (t) => t.reply_strip ?? replyEdge(t);
    // a reply's file rows, made once per reply version (files.js)
    /** @type {Map<string, { version: number, files: Row[] }>} */
    const fileRows = new Map();
    /** the waiting messages his × took back, gone from the list at the press (each id a one-off serial) @type {Set<string>} */
    const takenBack = new Set();
    // which tool-call folds and calls are open (PK-432)
    const toolFolds = createToolFolds(deps.idNow);
    /** the long replies he opened with Show more */
    const openReplies = createOpenRows(deps.idNow);
    /** the «You should know» notes he opened */
    const openSides = createOpenRows(deps.idNow);
    /** the relays he opened, by their key: a peer's `msg_id` or the call's id, so one stays open as pages load again
     * @type {Set<string>} */
    const openRelays = new Set();
    /** each text view's markdown as last drawn, `<row id>#<block>`, kept while words stand selected in it @type {Map<string, { source: string, linked: ReturnType<typeof linkNotes> }>} */
    const drawnLinks = new Map();
    /** the rows of the turn he reads now, which never fold @type {Set<string>} */
    let currentTurn = new Set();
    const { detailsLine, fileRow, hasLine, lineLook, picturesAt, sentFiles } =
        createMessageRowFiles(deps);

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
                .child('start of thread');
        const { hits, isOpen } = deps.find().state;
        const hit = !isOpen
            ? null
            : deps.find().current() === row.id
              ? 'current'
              : hits.some((h) => h.id === row.id)
                ? 'match'
                : null;
        const hasWords = Boolean(hit) && deps.find().rangesOf(row).length > 0;
        const column = (/** @type {import('gpui-kit').Element} */ el) =>
            h_flex()
                .w_full()
                .justify_center()
                .child(
                    div()
                        .w_full()
                        .max_w(deps.column() + 36)
                        .px(18)
                        // a note card's row spends no padding: the card sets its own distance (noteRow)
                        .py(row.kind === 'note' ? 0 : rowPad())
                        .rounded(10)
                        .border(2)
                        .border_color(tint(t.background, '00'))
                        // a row drawn as plain labels (a tool line, a file) has no word to mark: the whole row takes the
                        // board's found blue, the one shown its ink edge; a prose row marks only its words
                        .when(Boolean(hit) && !hasWords, (e) =>
                            e
                                .bg(t.found)
                                .when(hit === 'current', (c) =>
                                    c.border_color(t.foreground),
                                ),
                        )
                        .child(el),
                );
        // the look of «Start of thread»: a command's output is as quiet
        if (row.kind === 'output')
            return column(
                div()
                    .w_full()
                    .text_center()
                    .text_xs()
                    .text_color(t.muted)
                    .child(row.text),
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
                hisColumn(
                    row.text || row.isWaiting
                        ? div()
                              .max_w(Math.min(most, 560))
                              .px(14)
                              .py(9)
                              // T7's 15 px words on 24 px lines, at any size he picks
                              .line_height(
                                  `${Math.round(deps.look().size * 1.6)}px`,
                              )
                              .rounded(14)
                              // T7: his message on pearl with a lilac-grey edge; one waiting for a turn is white with an
                              // ink edge until a turn takes it (FRM-563:W9, W10)
                              .bg(
                                  row.isWaiting
                                      ? t.raised
                                      : (t.mine ?? tint(t.accent, '33')),
                              )
                              .border(1)
                              .border_color(
                                  row.isWaiting
                                      ? tint(t.foreground, '42')
                                      : (t.mine_edge ?? tint(t.accent, '4d')),
                              )
                              .relative()
                              .when(!row.isWaiting, (el) =>
                                  el.children(pearlLayers(t) ?? []),
                              )
                              .child(words)
                        : null,
                    // a waiting message's time line is drawn by its × row, the × beside the time (his 20:24 steer)
                    !row.isWaiting && !row.pictures.length && !row.files.length
                        ? (line ?? detailsLine(row, t))
                        : null,
                ),
            );
        const showMore = () =>
            div()
                .text_size(12)
                .text_color(t.accent)
                .cursor_pointer()
                .child(`▾ Show more · ${fold?.hidden ?? 0} more lines`);
        // T7 and his pick (FRM-591:W66): a reply is bare text with a thin trout-rose strip at its left, or a bubble
        if (deps.look().replyLook !== 'bubble') {
            // T7: the strip runs down the words and the line under them, and on down his notes' cards when they follow,
            // to the row's edge, where the first card's row takes it up
            const hasCards = deps.notesOn(row).some((n) => !isEmpty(n));
            return column(
                v_flex()
                    .relative()
                    .w_full()
                    .items_start()
                    .gap(3)
                    .child(
                        div()
                            .absolute()
                            .left('0px')
                            .top('3px')
                            .bottom(hasCards ? `${-(rowPad() + 2)}px` : '3px')
                            .w(3)
                            .when(hasCards, (el) => el.rounded_t(3))
                            .when(!hasCards, (el) => el.rounded(3))
                            .bg(stripOf(t)),
                    )
                    .child(
                        v_flex()
                            .max_w(Math.min(most, 672))
                            .pl(17)
                            .gap(8)
                            .child(words)
                            .when(Boolean(fold), (el) => el.child(showMore())),
                    )
                    .child(
                        div()
                            .pl(13)
                            .child(line ?? detailsLine(row, t)),
                    ),
            );
        }
        return column(
            v_flex()
                .w_full()
                .items_start()
                .gap(2)
                .child(
                    v_flex()
                        .max_w(most)
                        // the edge's 1 px comes off the room inside, so a theme moves no word
                        .px(11)
                        .py(7)
                        .gap(8)
                        .rounded(12)
                        .bg(t.raised)
                        .border(1)
                        .border_color(replyEdge(t))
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
        // find's hits and his notes paint only plain words: a block they mark draws its own rows, not the editor
        const isMarked =
            deps.find().state.hits.some((h) => h.id === row.id) ||
            marksOf(row).length > 0;
        return v_flex().children(
            (foldOf(row)?.shown ?? replyBlocks(row)).map((block, i) => {
                // a paragraph or list item cut off its prose keeps the room herdr's markdown gave it inside one view
                const gap = i === 0 ? 0 : gapOf(block, size);
                return block.kind === 'text'
                    ? div()
                          .mt(gap)
                          .child(viewAt(i, blockSource(block)))
                    : div()
                          .mt(gap)
                          .child(
                              deps.code.view(block, `${row.id}-${i}`, t, {
                                  isPlain: !isShown || isMarked,
                                  paints: codePaints(row, i, block, t),
                              }),
                          );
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
        if (note)
            return [
                { ...row, look: 'note', quote: note.quote, text: note.text },
            ];
        const text = deps.withoutNotes(row);
        return text === row.text ? [row] : [{ ...row, look: 'rest', text }];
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
    const drawBody = (row, t, pre, { pressing, reporting }) =>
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
                      (head) => pressing(head, SIDE_FOLD),
                  )
                : texts(row, t, pre, true, reporting);

    /** what a row's body draws from: while it stays the same, so does what it draws @param {Row} row @param {Theme} t @param {string} pre */
    function bodyLook(row, t, pre) {
        const find = deps.find();
        const isHit = find.state.hits.some((h) => h.id === row.id);
        return [
            stampOf(row, pre),
            // its code blocks' editors, made between frames or let go
            deps.code.stampOf(row.id),
            // a message of his that turns into a note draws other words at the same version
            row.look ?? '',
            foldOf(row)?.hidden ?? '',
            isHit ? find.state.q : '',
            JSON.stringify(marksOf(row)),
            deps.heldIn(row.id).join(','),
            find.current() === row.id ? find.currentHit()?.n : '',
            ...row.pictures.map((p) => deps.sent.relOf(p) ?? ''),
            themeStamp(t),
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
        const marks = marksIn(row, block, source)
            .sort((a, b) => made.indexOf(a.id) - made.indexOf(b.id))
            // T7's number after the words, the one its card carries
            .map((m) => ({ ...m, number: made.indexOf(m.id) + 1 }));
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
        // the measured copy draws the notes' numbers, which take room, and their links, which take none
        if (!isShown)
            return TextView.markdown(
                id,
                linkedOf(row, block, source).source,
            ).selectable(false);
        const linked = linkedOf(row, block, source);
        return paintsOf(row, block, source, t).reduce(
            (el, { color, end, start }) =>
                el.highlight_range(linked.at(start), linked.at(end), color),
            TextView.markdown(id, linked.source).selectable(true),
        );
    }

    /**
     * a code block's paints by place in its own lines: its source opens with the fence line
     * @param {Row} row @param {number} i @param {import('./drawn.js').Block & { kind: 'code' }} block @param {Theme} t
     */
    function codePaints(row, i, block, t) {
        const source = blockSource(block);
        const fence = source.indexOf('\n') + 1;
        return paintsOf(row, i, source, t).map((p) => ({
            ...p,
            end: p.end - fence,
            start: p.start - fence,
        }));
    }

    /**
     * the grounds a text view paints behind words, by place in its source: his notes' words, then find's matches, the
     * stepped match last, so it paints over
     * @param {Row} row @param {number} block @param {string} source @param {Theme} t
     */
    function paintsOf(row, block, source, t) {
        const notes = marksIn(row, block, source).map(
            ({ end, start, tone }) => ({
                color: markColor(tone, t),
                end,
                start,
            }),
        );
        const find = deps.find();
        if (!find.state.hits.some((h) => h.id === row.id)) return notes;
        const stepped = find.current() === row.id ? find.currentHit()?.n : null;
        return notes.concat(
            find
                .rangesOf(row)
                .filter((m) => m.block === block)
                .sort(
                    (a, b) => Number(a.n === stepped) - Number(b.n === stepped),
                )
                .map(({ end, n, start }) => ({
                    color:
                        n === stepped
                            ? tint(t.foreground, STEPPED_INK)
                            : t.found,
                    end,
                    start,
                })),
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
        // T7's fold: a 24 px line, a 13 px chevron, the 🧰 and its words at 13 in the dim ink
        const line = (
            /** @type {string} */ text,
            /** @type {boolean} */ hasKit,
        ) =>
            h_flex()
                .h(24)
                .gap(6)
                .items_center()
                .text_size(SIZE.secondary)
                .text_color(t.dim)
                .cursor_pointer()
                .child(
                    svg(isOpen ? ICONS.chevron : ICONS.after)
                        .flex_none()
                        .size(13)
                        .text_color(t.dim),
                )
                .when(hasKit, (el) =>
                    el.child(
                        div()
                            .flex_none()
                            .text_size(EMOJI_13)
                            .child(ICONS.tools),
                    ),
                )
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
        if (!isCallRow(row.id)) return line(row.text, true);
        return div().pl(18).child(line(row.text, false));
    }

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
        const { ground, edge, isOut } = relayLook(row, t);
        const isOpen = row.look !== 'fold';
        // T's «messages between threads»: in on the left on sky blue, out on the right on lilac, 86 % wide, one
        // folded 30 px line that opens to the whole text
        const bubble = v_flex()
            .w('86%')
            .min_w(0)
            .pl(12)
            .pr(8)
            .rounded(8)
            .bg(ground)
            .border(1)
            .border_color(edge)
            .child(
                isOpen
                    ? (body ??
                          relayOpen(
                              row,
                              t,
                              pre,
                              isShown,
                              (el) => el,
                              undefined,
                          ))
                    : relayHead(row, t, false),
            );
        return h_flex()
            .w_full()
            .when(isOut, (el) => el.justify_end())
            .child(bubble);
    }

    /**
     * a relay's 30 px line: «from» or «to», the thread's name bold, its first words while folded, the send's state, the
     * time and a fold mark
     * @param {Row} row @param {Theme} t @param {boolean} isOpen
     */
    function relayHead(row, t, isOpen) {
        const { label, name, state } = relayLook(row, t);
        return h_flex()
            .h(30)
            .gap(8)
            .items_center()
            .cursor_pointer()
            .text_size(13)
            .text_color(t.foreground)
            .child(div().flex_none().text_color(t.dim).child(label))
            .child(div().flex_none().font_semibold().child(name))
            .child(
                div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_color(t.muted)
                    .child(isOpen ? '' : firstWords(row.text)),
            )
            .children(state ? [state] : [])
            .child(
                div()
                    .flex_none()
                    .text_size(12)
                    .text_color(t.dim)
                    .child(clockOf(row.at)),
            )
            .child(
                svg(isOpen ? ICONS.fold : ICONS.chevron)
                    .flex_none()
                    .size(13)
                    .text_color(t.dim),
            );
    }

    /**
     * an open relay's head, which folds it, over its whole message at 14/22
     * @param {Row} row @param {Theme} t @param {string} pre @param {boolean} isShown
     * @param {import('./message-body.js').Pressing} pressing
     * @param {import('./message-body.js').Reporting | undefined} reporting
     */
    function relayOpen(row, t, pre, isShown, pressing, reporting) {
        return v_flex()
            .pb(8)
            .child(pressing(relayHead(row, t, true), RELAY_FOLD))
            .child(texts(row, t, pre, isShown, reporting));
    }

    /**
     * what tells a relay apart: in, «from» another thread on sky blue; out, «to» one on lilac; a send not yet answered
     * or refused says so (T's «not delivered» has no try again: herdr holds no door to send it again)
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
                        .text_size(12)
                        .font_semibold()
                        .text_color(t.ansi1)
                        .child('not delivered')
                  : div()
                        .flex_none()
                        .text_size(12)
                        .text_color(t.dim)
                        .child('sending');
        return {
            edge: isOut
                ? (t.band_edge ?? t.border)
                : (t.message_in_edge ?? t.border),
            ground: isOut
                ? (t.band_ground ?? t.raised)
                : (t.message_in_ground ?? t.raised),
            isOut,
            label: isOut ? 'to' : 'from',
            name: (isOut ? relay?.to : relay?.from) ?? 'another thread',
            state,
        };
    }

    /**
     * a note of his under its message, a card as T7 draws it: an ink 4.5 % ground, a 3 px strip in its state's colour,
     * its number, its words whole at 13 px, its state's emoji and word at the right; the list's item click opens it
     * @param {Row} row @param {Theme} t
     */
    const noteRow = (row, t) => {
        const tone = row.note?.tone ?? 'catch';
        const { emoji, word } = PITCH[row.note?.pitch ?? 'catch'];
        const ink = /** @type {import('gpui-kit').Color} */ (
            `${t.foreground}0b`
        );
        const isMine = Boolean(row.note?.isMine);
        // T7: under a reply's strip the cards stand at its words' left edge, the strip running on beside them
        const isUnderStrip = !isMine && deps.look().replyLook !== 'bubble';
        const card = h_flex()
            .w_full()
            // T7: the first card 5 px under its reply's foot, the next ones 5 apart (round 4 read 5.5 at 6.5 here); a row's
            // own padding and its 2 px find edges stand between
            .mt(row.note?.isFirst ? 6 - rowPad() - 4 : 5 - 4)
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
        if (!isUnderStrip) return card;
        // the strip from the row's top edge, where the reply's or the card above's ends, to 3 px above the last card's
        // foot, as T7's column ends it; a flex box, so the card's margin stays inside it and never moves the strip
        return v_flex()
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
                    .bg(stripOf(t)),
            )
            .child(card);
    };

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
         * @returns {{ kind: 'redraw' } | { kind: 'pictures', files: string[], at: number } | { kind: 'file', path: string } | { kind: 'unsend', queued: string, done: () => void } | { kind: 'note', id: string } | null}
         */
        press(rows, key, picture = null) {
            const id = itemRow(key);
            const pressed = rows.find((r) => r.id === id);
            const note = (pressed && noteIdOf(id)) || dotNoteOf(picture);
            if (note) return { id: note, kind: 'note' };
            if (pressed && isUnsendRow(id)) {
                if (!pressed.queued) return null;
                // the bubble leaves at the press, before the pull: his words are on their way back (his 20:24 «clunky»)
                const waiting = ownerOf(id);
                // a double click's second press: the pull of the first still runs
                if (takenBack.has(waiting)) return null;
                takenBack.add(waiting);
                return {
                    // a pull that took it removed its row: one still queued shows again
                    done: () => takenBack.delete(waiting),
                    kind: 'unsend',
                    queued: pressed.queued,
                };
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
                if (pressed.look === 'fold') openSides.open(id);
                else if (picture === SIDE_FOLD) openSides.close(id);
                else return null;
                return { kind: 'redraw' };
            }
            if (pressed && foldOf(pressed)) {
                openReplies.open(id);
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
         * @param {readonly Row[]} rows @param {import('./chat-look.js').Look} look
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
                        return [
                            ...noteRows(row, deps.notesOn(row)),
                            ...(sides.get(row.id) ?? []).map((note) => {
                                const id = sideRowId(row.id, note.shownAt);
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
        stampOf,
        texts,
        textsCount,
        /** Enter or Space on a note's head: it folds or opens @param {string} id */
        toggleSide(id) {
            if (!openSides.close(id)) openSides.open(id);
        },
    };
}
