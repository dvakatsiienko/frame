// one message row as the chat draws it: his bubble, a reply with its fold, a run of tool calls, a file; and the rows
// the list shows of the model's, with which replies he opened and which tool calls are open
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { home } from 'herdr';

import { replyEdge } from './contrast.js';
import { drawnBlocks, replyBlocks } from './drawn.js';
import { fileAt, withFileRows } from './files.js';
import { replyFold } from './fold.js';
import { createMessageRowFiles, hisColumn } from './message-row-files.js';
import { noteRow } from './message-row-note.js';
import { RELAY_FOLD, relayOpen, relayRow } from './message-row-relay.js';
import { createMessageRowTexts } from './message-row-texts.js';
import { toolRow } from './message-row-tool.js';
import { dotNoteOf } from './note-dots.js';
import { noteRows } from './note-rows.js';
import { isEmpty } from './note-states.js';
import { createOpenRows } from './open-rows.js';
import { pearlLayers } from './pearl.js';
import {
    isUnsendRow,
    itemRow,
    noteIdOf,
    ownerOf,
    sideRowId,
} from './row-id.js';
import { sideNoteRow, sideNotesByRow } from './side-notes.js';
import { SIDE_FOLD, sideFace, sideFrame } from './side-row.js';
import { tint } from './tint.js';
import { createToolFolds, withCallRows } from './tool-folds.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */

// the share of the room a bubble may take
const BUBBLE_SHARE = 0.8;
// the room above and below each row, per spacing
const ROW_PAD = { normal: 6, roomy: 10, tight: 3 };
// about how wide a character of a reply is, in px: the fold counts a bubble's lines from its width
const CHAR_PX = 7.5;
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

/** @param {MessageRowsDeps} deps */
export function createMessageRows(deps) {
    /** the widest a bubble may be */
    const widest = () => Math.max(240, Math.floor(deps.room() * BUBBLE_SHARE));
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
    /** the rows of the turn he reads now, which never fold @type {Set<string>} */
    let currentTurn = new Set();
    const { detailsLine, fileRow, hasLine, lineLook, picturesAt, sentFiles } =
        createMessageRowFiles(deps);
    const { bodyLook, stampOf, texts, textsCount, textView, ...drawnTexts } =
        createMessageRowTexts({ ...deps, foldOf });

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
        if (row.kind === 'note')
            return column(
                noteRow(row, t, {
                    isUnder: deps.look().replyLook !== 'bubble',
                    pad: rowPad(),
                    strip: stripOf(t),
                }),
            );
        if (row.kind === 'side')
            return column(sideRow(row, t, pre, isShown, body));
        if (row.kind === 'relay')
            return column(
                relayRow(
                    row,
                    t,
                    () =>
                        body ??
                        relayOpen(
                            row,
                            t,
                            texts(row, t, pre, isShown),
                            (el) => el,
                        ),
                ),
            );
        if (row.kind === 'tool')
            return column(
                toolRow(row, t, toolFolds.isOpen(row.id), () =>
                    textView(row, t, {
                        id: stampOf(row, pre),
                        isShown,
                        source: drawnBlocks(row)[0] ?? '',
                    }),
                ),
            );
        const most = widest();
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
        // the line he clicks to open it: the list's item click does, herdr-app#894 keeps a press handler out of a row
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
                        .when(Boolean(fold), (el) => el.child(showMore())),
                )
                .child(line ?? detailsLine(row, t)),
        );
    }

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
              ? relayOpen(row, t, texts(row, t, pre, true, reporting), pressing)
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

    /**
     * a note cc's «You should know» showed after this reply (FRM-717): the special bubbles' look, a bar in its own hue on
     * the left in the flow of the replies; folded, one line; open, its explanation
     * @param {Row} row @param {Theme} t @param {string} pre @param {boolean} isShown
     * @param {import('gpui-kit').Entity | null} body
     */
    function sideRow(row, t, pre, isShown, body) {
        return sideFrame(
            row,
            t,
            widest(),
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
            drawnTexts.clear();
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
    };
}
