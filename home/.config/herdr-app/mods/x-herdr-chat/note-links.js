// the words of his notes drawn as links, `[words](note:<id>)`, so a click on them opens the note (FRM-585 B5): herdr hands
// a mod no word under a press, only a link's click, and follows one only with nothing selected, so a drag or a double
// click on the words selects as before. the text view draws the linked markdown; every offset the rest of the chat
// holds (a mark, a find hit, a selection he reports) stands in the markdown as written, and goes through `at` or `back`.
// words across bold, code marks or a line break are linked run by run; where no link can be at all (a code block, a code
// span, a link, a table row) the mark stays and the note's row is its door. the dollars herdr would read as a formula are
// escaped on the same way

import { fenceOpened, LIST_MARKER } from './markdown-rules.js';

/** @typedef {{ start: number, end: number }} Range */
/** @typedef {{ start: number, end: number, id: string, number?: number }} NoteSpan one note's words in one text view's markdown, its number drawn after them */

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** a note's number as T7's small raised digits: herdr draws no `<sup>`, the font's own superscripts it does @param {number} n */
const raised = (n) =>
  [ ...String(n) ].map((d) => SUPERSCRIPT[ Number(d) ]).join('');

const NOTE_LINK = /^note:(.+)$/;
// a code span, over a line break too, a link (its url may hold one pair of brackets), a reference link or an autolink: no link goes inside
// or across one
const HELD =
  /`(?:[^`\n]|\n(?!\s*\n))*`|!?\[[^\]\n]*\]\((?:[^()\n]|\([^()\n]*\))*\)|!?\[[^\]\n]*\]\[[^\]\n]*\]|<[^>\s]+>/g;
// a character no link may hold: a line break, a table's edge, brackets, a lone backslash, emphasis and code marks
const PIECE_BREAK = /[\n|[\]`\\*~]/;
/**
 * whether a backslash that is one with the character after it stands here: a link's `[` or `]` put between them would be
 * escaped itself, before a plain letter too (`C:\Users`). never one that is escaped, nor one in a code span
 * @param {string} source @param {number} at @param {readonly Range[]} codes
 */
function isEscapeAt(source, at, codes) {
  if (
    source[ at ] !== '\\' ||
    !/\S/.test(source[ at + 1 ] ?? '') ||
    codes.some((c) => c.start < at && at < c.end)
  )
    return false;
  let from = at;

  while (source[ from - 1 ] === '\\') from -= 1;

  return (at - from) % 2 === 0;
}
// a block's own start: a heading, a list item, a quote
const BLOCK_START = new RegExp(`^(?:#{1,6}\\s|${ LIST_MARKER }\\s|>)`);

/**
 * a note's words as the runs a link can sit on: cut at markup, a link, a line break or a table's edge, each run trimmed, a block
 * marker at a line's start left out, so words across bold or two lines still open their note (dima, 26 Nov 16:23)
 * @param {string} source @param {NoteSpan} span @param {readonly Range[]} held where no link goes @param {readonly Range[]} codes the code spans of them @returns {NoteSpan[]}
 */
function piecesOf(source, span, held, codes) {
  /** @type {NoteSpan[]} */
  const pieces = [];
  // a note that starts inside an escape takes its backslash along, one that ends inside leaves both
  let start = span.start - Number(isEscapeAt(source, span.start - 1, codes));
  const last = span.end - Number(isEscapeAt(source, span.end - 1, codes));
  const close = (/** @type {number} */ end) => {
    let from = start;
    const lineStart = source.lastIndexOf('\n', from - 1) + 1;
    if (source.slice(lineStart, from).trim() === '') {
      const marker = BLOCK_START.exec(source.slice(from, end));
      if (marker) from += marker[ 0 ].length;
    }

    while (from < end && /\s/.test(source[ from ] ?? '')) from += 1;
    let to = end;

    while (to > from && /\s/.test(source[ to - 1 ] ?? '')) to -= 1;
    if (to > from) pieces.push({ end: to, id: span.id, start: from });
  };

  for (let i = start; i < last; i += 1) {
    const inside = held.find((h) => h.start <= i && i < h.end);
    if (inside) {
      close(i);
      start = inside.end;
      i = inside.end - 1;
    } else if (isEscapeAt(source, i, codes)) i += 1;
    else if (
      PIECE_BREAK.test(source[ i ] ?? '') ||
      // an underscore inside a word is the word's own
      (source[ i ] === '_' &&
        !(/\w/.test(source[ i - 1 ] ?? '') && /\w/.test(source[ i + 1 ] ?? '')))
    ) {
      close(i);
      start = i + 1;
    }
  }
  close(last);

  return pieces;
}

// a dollar stands for itself in these: a code span or a fence, an indented line of code, an address, a link's url,
// an escape
const INDENTED = `^(?: {4,}|\\t)(?![ \\t]*${ LIST_MARKER }\\s)[^\\n]*`;
const DOLLAR = [
  '(?<!`)(`+)(?!`)[\\s\\S]*?(?<!`)\\1(?!`)',
  'https?:\\/\\/[^\\s<>)]+',
  '\\]\\([^)\\n]*\\)',
  '\\\\[\\s\\S]',
  '(?<dollar>\\$)',
].join('|');
const DOLLARS = new RegExp(`${ INDENTED }|${ DOLLAR }`, 'gm');
// an indented line of a list item is its next paragraph
const DOLLARS_IN_ITEM = new RegExp(DOLLAR, 'gm');
const ITEM_START = new RegExp(`^\\s*${ LIST_MARKER }\\s`);

/**
 * the dollars to escape: herdr reads two in a paragraph as the ends of a formula and draws all between them raw, bold
 * marks and links too («**$2** … $23», FRM-768:W17). only where markup stands between, since an escape goes with a copy
 * @param {string} source @param {readonly NoteSpan[]} links
 */
function pairedDollars(source, links) {
  /** @type {number[][]} */
  const paragraphs = [[]];
  let from = 0;

  for (const { groups, index } of source.matchAll(
    ITEM_START.test(source) ? DOLLARS_IN_ITEM : DOLLARS,
  )) {
    if (!groups?.dollar) continue;
    if (/\n[ \t]*\n/.test(source.slice(from, index))) paragraphs.push([]);
    paragraphs.at(-1)?.push(index);
    from = index;
  }

  return paragraphs.flatMap((dollars) => {
    const [ first = 0 ] = dollars;
    const last = dollars.at(-1) ?? 0;
    const isBroken =
      /[*_~[`<&\\]/.test(source.slice(first, last)) ||
      links.some((l) => l.start <= last && l.end > first);

    return dollars.length > 1 && isBroken ? dollars : [];
  });
}

/** the note a link of `linkNotes` opens, null for any other url @param {string} url */
export const noteOfUrl = (url) => NOTE_LINK.exec(url)?.[ 1 ] ?? null;

/**
 * a text view's markdown with each note's words a link; of two that overlap, the later in `spans` wins
 * @param {string} source @param {readonly NoteSpan[]} spans
 * @returns {{ source: string, at: (offset: number) => number, back: (range: Range) => Range }}
 */
export function linkNotes(source, spans) {
  const held = [ ...source.matchAll(HELD) ].map((m) => ({
    end:   m.index + m[ 0 ].length,
    start: m.index,
  }));
  const codes = held.filter((h) => source[ h.start ] === '`');
  const isCode = fenceOpened(source.split('\n', 1)[ 0 ] ?? '') !== null;
  /** @type {NoteSpan[]} */
  const kept = [];

  for (const span of [ ...spans ].reverse())
    for (const piece of piecesOf(source, span, held, codes)) {
      const line = source.slice(
        source.lastIndexOf('\n', piece.start - 1) + 1,
        piece.start,
      );
      const isFree =
        !isCode &&
        !line.trimStart().startsWith('|') &&
        !kept.some((k) => k.start < piece.end && piece.start < k.end);
      if (isFree) kept.push(piece);
    }
  kept.sort((a, b) => a.start - b.start);
  // the number stands once, after the note's last linked run
  const last = new Map(kept.map((span) => [ span.id, span ]));
  /** a link's close, and the note's number after its last run @param {NoteSpan} span */
  const closeOf = (span) => {
    const number = spans.find((s) => s.id === span.id)?.number;

    return `](note:${ span.id })${ number && last.get(span.id) === span ? raised(number) : '' }`;
  };
  const dollars = isCode ? [] : pairedDollars(source, kept);
  /** what is written into the markdown: a link's `[` and a dollar's `\\` stand before the words after them, a link's close after its words @type {{ at: number, isBefore: boolean, text: string }[]} */
  const adds = [
    ...kept.flatMap((span) => [
      { at: span.start, isBefore: true, text: '[' },
      { at: span.end, isBefore: false, text: closeOf(span) },
    ]),
    ...dollars.map((at) => ({ at, isBefore: true, text: '\\' })),
    // at one place: the link that ends, the one that starts, the dollar it holds
  ].sort((a, b) => a.at - b.at || Number(a.isBefore) - Number(b.isBefore));
  let linked = '';
  let from = 0;

  for (const { at, text } of adds) {
    linked += source.slice(from, at) + text;
    from = at;
  }
  linked += source.slice(from);
  /** a written offset in the linked markdown: one at a link's start stands on its words @param {number} offset */
  const at = (offset) =>
    adds.reduce(
      (to, add) =>
        to +
        (add.at < offset || (add.isBefore && add.at === offset)
          ? add.text.length
          : 0),
      offset,
    );
  /** a linked offset in the markdown as written @param {number} offset */
  const written = (offset) => {
    let to = offset;
    let shift = 0;

    for (const add of adds) {
      const start = add.at + shift;
      if (offset <= start) break;
      to -= Math.min(offset - start, add.text.length);
      shift += add.text.length;
    }

    return to;
  };

  return {
    at,
    back: (range) => ({
      end:   written(range.end),
      start: written(range.start),
    }),
    source: linked,
  };
}
