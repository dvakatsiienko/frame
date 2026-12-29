// a triple click's words for a note by F6 while herdr sends no report for it in a window of many panes; goes when herdr's
// fix lands, found by searching for TRIPLE_COPY_UNTIL; the herdr skill's probe-triple-report.ts, run at each herdr
// upgrade, says when
import { FENCE_MARKS, LIST_MARKER } from './markdown-rules.js';
import { plainOf } from './note-text.js';

export const TRIPLE_COPY_UNTIL =
  'https://github.com/herdrdev/herdr-app/issues/1640';

// herdr's triple lights one paragraph: a text view of more than one, a list, a table or code holds no words for it
const NOT_ONE_PARAGRAPH = new RegExp(
  `\\n\\s*\\n|^\\s*(?:${ LIST_MARKER }\\s|>|#{1,6}\\s|\\||${ FENCE_MARKS }|[=-]{3,}\\s*$|:?-+:?\\s*\\|[\\s:|-]*$)`,
  'm',
);
// a text view that is one list item (blocks.js cuts each into its own) reads its words without the marker; one that
// holds a nested list is two units in one view, so it has none rather than the wrong one
const ONE_ITEM = new RegExp(`^${ LIST_MARKER }\\s+`);
// words on the next line are a paragraph of their own in the same view
const HEADING = /^#{1,6}\s+(?![^\n]*\n)/;
// «## 1. Setup» draws its number: in a heading no mark opens a block
const DRAWN_LEAD = /^(?:[-*+>]|\d+[.)]|#{1,6})(?=\s)/;
const HEADING_END = /\s+#+\s*$/;
const UNDERLINE = /\n[=-]{3,}\s*$/;
const QUOTE_MARK = /^ {0,3}> ?/;

// a mark his own message escapes (typed.js) and a code span's inside draw as written: both wait out plainOf behind a
// private-use stand-in
const ESCAPED = /\\([!-/:-@[-`{-~])/g;
const CODE_SPAN = /`([^`\n]+)`/g;
// an autolink draws as its address; an entity draws as its character, outside a code span
const AUTOLINK = /<((?:https?|mailto):[^\s<>]+)>/g;
const ENTITY = /&(amp|lt|gt|quot|#39);/g;
const DRAWN = { '#39': "'", amp: '&', gt: '>', lt: '<', quot: '"' };
const OPEN = String.fromCharCode(0xe000);
const SHUT = String.fromCharCode(0xe001);
const KEPT = new RegExp(`${ OPEN }(\\d+)${ SHUT }`, 'g');
// a backslash or two spaces at a line's end break the line where it draws
const HARD_BREAK = /(?:\\| {2,})\n/;

/**
 * a text view's words as he reads them when it is one plain paragraph, else null: a soft line break draws as a space,
 * a hard one as a new line
 * @param {string} source its markdown
 */
export function paragraphText(source) {
  const { end, isHeading, isQuote, start } = unitOf(source);
  const inside = source.slice(start, end);
  const text = isQuote
    ? inside
        .split('\n')
        .map((line) => line.replace(QUOTE_MARK, ''))
        .join('\n')
    : inside;
  if (!text.trim() || (!isHeading && NOT_ONE_PARAGRAPH.test(text))) return null;
  /** @type {string[]} */
  const kept = [];
  /** @param {string} written */
  const keep = (written) => `${ OPEN }${ kept.push(written) - 1 }${ SHUT }`;

  return (isHeading ? text.replace(DRAWN_LEAD, keep) : text)
    .split(HARD_BREAK)
    .map((line) =>
      line
        .replace(CODE_SPAN, (_, inside) => keep(inside))
        .replace(AUTOLINK, (_, address) => keep(address))
        .replace(ESCAPED, (_, mark) => keep(mark))
        .split('\n')
        .map((part) => plainOf(part).trim())
        .join(' ')
        .replace(
          ENTITY,
          (_, name) => DRAWN[ /** @type {keyof typeof DRAWN} */ (name) ],
        )
        .replace(KEPT, (_, i) => kept[ Number(i) ] ?? ''),
    )
    .join('\n');
}

const CODE = new RegExp(`^\\s*(?:${ FENCE_MARKS })`, 'm');

/** why a triple click on this block takes no note, in the chat's line: a drag tells its words, but never in code @param {string} source */
export const refusalOf = (source) =>
  CODE.test(source)
    ? 'a code block takes no note'
    : 'drag over the words you want a note on';

/**
 * where a text view's words stand in its markdown, past the mark of a list item, a heading or a quote
 * @param {string} source
 */
function unitOf(source) {
  const lead = source.length - source.trimStart().length;
  const whole = source.trim();
  const quote = QUOTE_MARK.exec(whole)?.[ 0 ];
  const mark =
    quote ?? (ONE_ITEM.exec(whole) ?? HEADING.exec(whole))?.[ 0 ] ?? '';
  const isHeading = HEADING.test(whole);
  const tail = isHeading
    ? HEADING_END.exec(whole)
    : quote === undefined && UNDERLINE.exec(whole);

  return {
    end:     lead + (tail ? tail.index : whole.length),
    isHeading,
    isQuote: quote !== undefined,
    start:   lead + mark.length,
  };
}

/**
 * the text view his last left press triple clicked, until his next left press anywhere
 * @typedef {{ at: number, block: number, key: string, range: { start: number, end: number }, source: string, stamp: string, text: string | null }} Held
 * `range` the paragraph's words in `source`, past a list item's marker; `stamp` the drawing it was clicked in
 */
export function createTripleCopy() {
  /** @type {Held | null} */
  let held = null;

  return {
    clear() {
      held = null;
    },
    /** the triple click standing now, on any item */
    current: () => held,
    /** the triple click on this item, when it was, and its words, if any @param {string} key */
    heldFor: (key) => (held?.key === key ? held : null),
    /** @param {Omit<Held, 'range' | 'text'>} at */
    hold(at) {
      const { end, start } = unitOf(at.source);
      held = {
        ...at,
        range: { end, start },
        text:  paragraphText(at.source),
      };
    },
  };
}
