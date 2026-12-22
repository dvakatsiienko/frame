// a message's words as a row draws them: its text views and code blocks, his notes' words as links, find's matches and
// his notes painted behind them
import { TextView, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { blockSource, drawnBlocks, replyBlocks } from './drawn.js';
import { linkNotes } from './note-links.js';
import { markColor, noteMarks } from './note-marks.js';
import { themeStamp } from './theme-stamp.js';
import { tint } from './tint.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {Pick<import('./message-row.js').MessageRowsDeps, 'code' | 'find' | 'heldIn' | 'look' | 'notesOn' | 'sent'> & { foldOf: (row: Row) => ReturnType<typeof import('./fold.js').replyFold> }} MessageRowTextsDeps */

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
// how strong find paints a match, and the one it stepped to
/** the found word you are on: the board turns it ink with white words, which herdr's highlight cannot draw (paint only),
 * so ink at this strength under the words, nearest it reads */
const STEPPED_INK = '59';

/** @param {MessageRowTextsDeps} deps */
export function createMessageRowTexts(deps) {
    const { foldOf } = deps;
    /** each text view's markdown as last drawn, `<row id>#<block>`, kept while words stand selected in it @type {Map<string, { source: string, linked: ReturnType<typeof linkNotes> }>} */
    const drawnLinks = new Map();

    /** the drawing a message's text views stand in: a new one is new text views @param {Row} row @param {string} pre */
    const stampOf = (row, pre) => `${pre}${row.id}@${row.version}`;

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

    return {
        bodyLook,
        /** the old thread's drawn links */
        clear: () => drawnLinks.clear(),
        stampOf,
        textView,
        texts,
        textsCount,
    };
}
