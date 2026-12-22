// a reply cut into blocks: prose stays markdown, a fenced block becomes a code block with a copy button, whatever its
// 📋 ribbon names: a block he copies goes anywhere, so none fills the quill (dima's o147 tick, 2026-11-13 22:22). the
// ribbons and the ✂️ end line are the fleet's own frame, never drawn

/** @typedef {{ kind: 'text', text: string, gap?: Gap } | { kind: 'code', lang: string, text: string, isClosed: boolean, full?: string }} Block `gap`: the room above a cut-off part of the prose before it */
/** @typedef {'paragraph' | 'item'} Gap */

import { LIST_MARKER, fenceOpened, isFenceClosed } from './markdown-rules.js';

// a list item's marker at the line's start; an indented one is nested and stays with its item
const ITEM = new RegExp(`^${LIST_MARKER}\\s`);
// what may start a list inside a paragraph (CommonMark): a bullet, or an ordered list from 1; «2026. Then» stays prose
const BREAKS_PARAGRAPH = /^(?:[-*+]|1[.)])\s/;
const ORDERED = /^(\d+)([.)])\s/;
// a heading, a quote, a table or a rule (a setext underline too) keeps its whole paragraph in one text view
const WHOLE = /^\s*(?:#{1,6}\s|>|\||[=-]{3,}\s*$)/m;
// a reference link's definition serves every paragraph: prose holding one stays one view
const REFERENCE = /^ {0,3}\[[^\]]+\]:/m;

/**
 * prose cut into one text view per paragraph and per list item, so a triple click lands in a view that is one paragraph
 * (TRIPLE_COPY_UNTIL, FRM-723); herdr's own triple lights that same unit
 * @param {string} text
 * @returns {{ gap: Gap, text: string }[]}
 */
export function proseUnits(text) {
    if (REFERENCE.test(text)) return [{ gap: 'paragraph', text }];
    /** @type {{ gap: Gap, text: string }[]} */
    const units = [];
    for (const chunk of text.split(/\n\s*\n/)) {
        if (!chunk.trim()) continue;
        const last = units.at(-1);
        // an indented chunk is the item's own second paragraph, its nested list or indented code: it stays with it
        if (/^\s/.test(chunk) && last) {
            last.text = `${last.text}\n\n${chunk.trimEnd()}`;
            continue;
        }
        if (WHOLE.test(chunk)) {
            units.push({ gap: 'paragraph', text: chunk.trimEnd() });
            continue;
        }
        /** @type {string[]} */
        let lines = [];
        /** @type {Gap} */
        let gap = 'paragraph';
        for (const line of chunk.split('\n')) {
            const isInList = ITEM.test(lines[0] ?? '');
            if (
                lines.length &&
                (isInList ? ITEM : BREAKS_PARAGRAPH).test(line)
            ) {
                units.push({ gap, text: lines.join('\n').trim() });
                // an item after an item sits close; the list's first item stands a paragraph's room below the prose
                gap = isInList ? 'item' : 'paragraph';
                lines = [];
            }
            lines.push(line);
        }
        units.push({ gap, text: lines.join('\n').trim() });
    }
    return wideListsWhole(numbered(units));
}

/**
 * an ordered list's items numbered as one view numbered them: a cut-off «1.» after «1.» would draw «1.» again, since a
 * list numbers on from its first item
 * @param {{ gap: Gap, text: string }[]} units
 */
function numbered(units) {
    let next = 0;
    let delimiter = '';
    return units.map((unit) => {
        const at = ORDERED.exec(unit.text);
        if (!at) {
            next = 0;
            return unit;
        }
        // a blank line between items keeps them one list; only prose between, or another delimiter, starts a new one
        if (!next || at[2] !== delimiter) {
            next = Number(at[1]) + 1;
            delimiter = at[2] ?? '';
            return unit;
        }
        const text = unit.text.replace(ORDERED, `${next}${at[2]} `);
        next += 1;
        return { ...unit, text };
    });
}

/**
 * an ordered list reaching «10.» stays one view: each view sizes its marker column to its own widest number, so a cut
 * «9.» would sit a digit left of «10.»
 * @param {{ gap: Gap, text: string }[]} units
 */
function wideListsWhole(units) {
    /** @type {{ gap: Gap, text: string }[]} */
    const out = [];
    let prev = 0;
    let delimiter = '';
    let runStart = -1;
    // numbered() made a run count up, so its last number is its widest
    const close = () => {
        if (runStart >= 0 && prev >= 10 && out.length - runStart > 1) {
            const run = out.splice(runStart);
            out.push({
                gap: run[0]?.gap ?? 'paragraph',
                text: run
                    .map((u, i) =>
                        i
                            ? `${u.gap === 'item' ? '\n' : '\n\n'}${u.text}`
                            : u.text,
                    )
                    .join(''),
            });
        }
        runStart = -1;
        prev = 0;
    };
    for (const unit of units) {
        const at = ORDERED.exec(unit.text);
        const n = at ? Number(at[1]) : 0;
        const isNext =
            at &&
            runStart >= 0 &&
            at[2] === delimiter &&
            (unit.gap === 'item' || n === prev + 1);
        if (!isNext) close();
        if (at && runStart < 0) {
            runStart = out.length;
            delimiter = at[2] ?? '';
        }
        out.push(unit);
        prev = n;
    }
    close();
    return out;
}

const RIBBON = /^📋\s*\*\*copy\s*→\s*.+?\*\*\s*📋\s*$/;
const END = /^✂️\s*\*\*end\*\*\s*✂️\s*$/;

/**
 * @param {string} text
 * @returns {Block[]}
 */
export function splitBlocks(text) {
    /** @type {Block[]} */
    const blocks = [];
    /** @type {string[]} */
    let prose = [];
    const flush = () => {
        const body = prose.join('\n').trim();
        // the first part of the prose has no gap of its own: the room above it is the one before any block
        for (const [i, { gap, text }] of proseUnits(body).entries())
            blocks.push(
                i ? { gap, kind: 'text', text } : { kind: 'text', text },
            );
        prose = [];
    };
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        if (RIBBON.test(line)) {
            flush();
            continue;
        }
        if (END.test(line)) continue;
        const open = fenceOpened(line);
        if (!open) {
            prose.push(line);
            continue;
        }
        flush();
        const body = [];
        let isClosed = false;
        for (i++; i < lines.length; i++) {
            const inside = lines[i] ?? '';
            if (isFenceClosed(inside, open.marks)) {
                isClosed = true;
                break;
            }
            body.push(inside);
        }
        blocks.push({
            isClosed,
            kind: 'code',
            lang: open.lang,
            text: body.join('\n'),
        });
    }
    flush();
    return blocks;
}
