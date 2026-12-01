// a reply cut into blocks: prose stays markdown, a fenced block becomes a code block with a copy button, whatever its
// 📋 ribbon names: a block he copies goes anywhere, so none fills the quill (dima's o147 tick, 2026-11-13 22:22). the
// ribbons and the ✂️ end line are the fleet's own frame, never drawn

/** @typedef {{ kind: 'text', text: string, gap?: Gap } | { kind: 'code', lang: string, text: string, isClosed: boolean, full?: string }} Block `gap`: the room above a cut-off part of the prose before it */
/** @typedef {'paragraph' | 'item'} Gap */

// a list item's marker at the line's start; an indented one is nested and stays with its item
const ITEM = /^(?:[-*+]|\d+[.)])\s/;
// a heading, a quote, a table or a rule (a setext underline too) keeps its whole paragraph in one text view
const WHOLE = /^\s*(?:#{1,6}\s|>|\||[=-]{3,}\s*$)/m;

/**
 * prose cut into one text view per paragraph and per list item, so a triple click lands in a view that is one paragraph
 * (TRIPLE_COPY_UNTIL, FRM-723); herdr's own triple lights that same unit
 * @param {string} text
 * @returns {{ gap: Gap, text: string }[]}
 */
export function proseUnits(text) {
    /** @type {{ gap: Gap, text: string }[]} */
    const units = [];
    for (const chunk of text.split(/\n\s*\n/)) {
        if (!chunk.trim()) continue;
        if (WHOLE.test(chunk) || /^\s/.test(chunk)) {
            units.push({ gap: 'paragraph', text: chunk.trim() });
            continue;
        }
        /** @type {string[]} */
        let lines = [];
        /** @type {Gap} */
        let gap = 'paragraph';
        for (const line of chunk.split('\n')) {
            if (ITEM.test(line) && lines.length) {
                units.push({ gap, text: lines.join('\n').trim() });
                // an item after an item sits close; the list's first item stands a paragraph's room below the prose
                gap = ITEM.test(lines[0] ?? '') ? 'item' : 'paragraph';
                lines = [];
            }
            lines.push(line);
        }
        units.push({ gap, text: lines.join('\n').trim() });
    }
    return units;
}

const RIBBON = /^📋\s*\*\*copy\s*→\s*.+?\*\*\s*📋\s*$/;
const END = /^✂️\s*\*\*end\*\*\s*✂️\s*$/;
const FENCE = /^\s*(```|~~~)\s*([\w+-]*)\s*$/;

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
        const open = FENCE.exec(line);
        if (!open) {
            prose.push(line);
            continue;
        }
        flush();
        const body = [];
        let isClosed = false;
        for (i++; i < lines.length; i++) {
            const inside = lines[i] ?? '';
            if (inside.trim() === open[1]) {
                isClosed = true;
                break;
            }
            body.push(inside);
        }
        blocks.push({
            isClosed,
            kind: 'code',
            lang: open[2] ?? '',
            text: body.join('\n'),
        });
    }
    flush();
    return blocks;
}
