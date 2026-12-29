// an ask's card in three parts (FRM-620 slice 7), as pure steps: its title, its body as small markdown, the ➡️ line, and
// the room the title has before the id pill

import { leadEmoji } from './lead-emoji.js';
import { CARD_DEFAULTS } from './orbit-cards.js';
import { wordsOf } from './orbit-order.js';

/** @typedef {import('./orbit-cards.js').CardLooks} CardLooks */

// T8's card: its 1 px edge, the 4 px strip inside it, then the padding to the words, and the gaps between its rows
export const CARD = {
  gap:       5,
  padBottom: 11,
  padLeft:   12,
  padRight:  12,
  padTop:    10,
  radius:    10,
  strip:     4,
};
// T8's pills beside a title: 20 px tall, 6 px in, 7 apart and 7 from the title
// emoji: herdr draws an emoji a fifth larger than a browser, so 10 draws T8's 12
export const PILL = { emoji: 10, gap: 7, height: 20, padX: 6, radius: 5 };
// how long a copied id's ✓ stays
export const COPIED_MS = 1500;

/** the area's tag, its emoji then its name; none for an ask with no area @param {{ area?: string | null, areaEmoji?: string | null }} ask */
export const areaTag = ({ area, areaEmoji }) =>
  [ areaEmoji, area ].filter(Boolean).join(' ') || null;

// a joiner or a variation selector never makes two emoji differ
// oxlint-disable-next-line no-misleading-character-class -- each mark is meant alone
const JOIN = /[‍︎️]/u;

/** a title without the area's emoji in front, so it shows once, in the tag @param {string} title @param {string | null | undefined} emoji */
function withoutArea(title, emoji) {
  const want = [ ...(emoji ?? '') ].filter((c) => !JOIN.test(c)).join('');
  if (!want) return title;
  let got = '';
  let at = 0;

  for (const c of title) {
    if (got === want) break;
    at += c.length;
    if (JOIN.test(c)) continue;
    got += c;
    if (!want.startsWith(got)) return title;
  }
  if (got !== want) return title;
  const rest = title.slice(at);
  // «🐦‍🔥» opens with «🐦», yet is another emoji
  if (/^[︎️]*‍/u.test(rest)) return title;

  // oxlint-disable-next-line no-misleading-character-class -- each mark is meant alone
  return rest.replace(/^[‍︎️]*\s*/u, '');
}

/** the title as drawn: its own emoji first, a look's or a test's emoji before it, once; the area's emoji only in its tag
 * @param {{ kind?: 'look' | 'test' | null, title: string | null, areaEmoji?: string | null }} ask @param {CardLooks} [looks] */
export function askTitle({ kind, title, areaEmoji }, looks = CARD_DEFAULTS) {
  const words = (title ?? '').replace(/\s+/g, ' ').trim();
  if (!kind) return withoutArea(words, areaEmoji);

  return `${ looks[ kind ].emoji } ${ withoutArea(wordsOf(words), areaEmoji) }`.trim();
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** when an ask was posted, on his clock: «11:40» today, «28 Dec 02:10» any other day, its year when that is another; null
 * for no time @param {number | null} openedAt @param {number} now */
export function askTime(openedAt, now) {
  if (!openedAt) return null;
  const at = new Date(openedAt);
  if (Number.isNaN(at.getTime())) return null;
  const today = new Date(now);
  const clock = at.toTimeString().slice(0, 5);
  if (at.toDateString() === today.toDateString()) return clock;
  const day = `${ at.getDate() } ${ MONTHS[ at.getMonth() ] }`;

  return at.getFullYear() === today.getFullYear()
    ? `${ day } ${ clock }`
    : `${ day } ${ at.getFullYear() } ${ clock }`;
}

/** the pick as drawn: grey words behind one ➡️ @param {string} pick */
export const askPick = (pick) => `➡️ ${ pick.replace(/^\s*➡️?\s*/u, '') }`;

/**
 * a pick that quotes a command (a backtick span holding a space: a program and its arguments), split so the command
 * draws on its own lines, monospace and wrapped; null for any other pick, which draws as one line
 * @param {string} pick @returns {{ words: string, command: string } | null}
 */
export function pickCommand(pick) {
  // spans in pairs, so the words between two spans are never taken for one
  const span = [ ...pick.matchAll(/`([^`]*)`/gu) ].find((s) =>
    /\S\s+\S/u.test(s[ 1 ] ?? ''),
  );
  const command = span?.[ 1 ]?.trim();
  if (!span || span.index === undefined || !command) return null;
  const words = (
    pick.slice(0, span.index) + pick.slice(span.index + span[ 0 ].length)
  )
    .replace(/^\s*➡️?\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim();

  return { command, words };
}

/**
 * text cut at its fenced blocks, in order: the words between them, and each block's language and lines, exact; an
 * empty part is dropped
 * @param {string} text @returns {({ kind: 'words', text: string } | { kind: 'code', lang: string, text: string })[]}
 */
export function fencedParts(text) {
  // an info string holds no backtick, or «```a``` is code» would open a block
  const cut = text
    .replace(/\r\n?/gu, '\n')
    .split(/^([ \t]*)```([^`\n]*)\n([\s\S]*?)^[ \t]*```[ \t]*$/mu);
  /** @type {ReturnType<typeof fencedParts>} */
  const parts = [];

  for (let i = 0; i < cut.length; i += 4) {
    const words = cut[ i ] ?? '';
    if (words.trim()) parts.push({ kind: 'words', text: words });
    // a fence indented under a list item: its lines lose the opener's indent, as markdown draws them
    const indent = cut[ i + 1 ] ?? '';
    const code = (cut[ i + 3 ] ?? '')
      .replace(/\n$/u, '')
      .split('\n')
      .map((line) =>
        line.startsWith(indent) ? line.slice(indent.length) : line.trimStart(),
      )
      .join('\n');
    if (code.trim())
      parts.push({
        kind: 'code',
        lang: (cut[ i + 2 ] ?? '').trim(),
        text: code,
      });
  }

  return parts;
}

/**
 * an ask's code, in order, exact, with no backticks: each fenced block's lines, which he copies with one press, and each
 * inline code span's text, which may name a file
 * @param {string} text @returns {{ kind: 'block' | 'span', text: string }[]}
 */
export const copyTexts = (text) =>
  fencedParts(text).flatMap(
    /** @returns {{ kind: 'block' | 'span', text: string }[]} */ (part) =>
      part.kind === 'code'
        ? [{ kind: 'block', text: part.text }]
        : [ ...part.text.matchAll(SPAN) ]
            .map(([ , , span = '' ]) =>
              /^ .*[^ ].* $/u.test(span) ? span.slice(1, -1) : span,
            )
            .filter((span) => span.trim())
            .map((span) => ({ kind: 'span', text: span })),
  );

// a code span opens and closes on backtick runs of one length, so «`` a `b` c ``» is one span
export const SPAN = /(?<!`)(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/gu;

/**
 * a title's own emoji apart from its words, as T8 draws it: the emoji in its 19 px column, the words wrapping beside it;
 * a round from two on leads with 🔁 in its place (T11), a look or a test with its own and 🔁 (FRM-798:W7)
 * @param {string} title @param {number | null} round @param {'look' | 'test' | null} [kind]
 * @returns {{ emoji: string | null, words: string }}
 */
export function titleSplit(title, round, kind = null) {
  const lead = leadEmoji(title);
  const own = lead?.emoji ?? null;

  return {
    emoji: round ? (kind && own ? `${ own } 🔁` : '🔁') : own,
    words: lead?.words ?? title,
  };
}

/**
 * the words of `after` that `before` did not hold, as UTF-16 ranges of `after`: T11 marks what a new round changed
 * @param {string} before @param {string} after @returns {{ start: number, end: number }[]}
 */
export function changedRanges(before, after) {
  /** @param {string} text */
  const words = (text) =>
    [ ...text.matchAll(/\S+/gu) ].map((m) => ({
      end:   (m.index ?? 0) + m[ 0 ].length,
      start: m.index ?? 0,
      word:  m[ 0 ],
    }));
  const a = words(before);
  const b = words(after);
  // the longest run the two share, word by word: lcs[i][j] for a from i and b from j; a word of `after` outside it is new
  const lcs = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  );
  /** @param {number} i @param {number} j @returns {number} */
  const at = (i, j) => lcs[ i ]?.[ j ] ?? 0;

  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      /** @type {number[]} */ (lcs[ i ])[ j ] =
        a[ i ]?.word === b[ j ]?.word
          ? 1 + at(i + 1, j + 1)
          : Math.max(at(i + 1, j), at(i, j + 1));
  const isKept = b.map(() => false);

  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (a[ i ]?.word === b[ j ]?.word) {
      isKept[ j ] = true;
      i++;
      j++;
    } else if (at(i + 1, j) >= at(i, j + 1)) i++;
    else j++;
  // a rewrite is not marked: past half the words new, the marks would scatter over the whole text (dima, 15 Dec:
  // «these gray selections … look ugly»); the round pill still says it came back
  if (isKept.filter((k) => !k).length * 2 > b.length) return [];
  // one kept word between two changes joins them, so a phrase reads as one mark
  const isMarked = b.map(
    (_w, j) =>
      !isKept[ j ] ||
      (j > 0 && j < b.length - 1 && !isKept[ j - 1 ] && !isKept[ j + 1 ]),
  );
  /** @type {{ start: number, end: number }[]} */
  const ranges = [];
  b.forEach((w, j) => {
    if (!isMarked[ j ]) return;
    const last = ranges.at(-1);
    if (last && j > 0 && isMarked[ j - 1 ]) last.end = w.end;
    else ranges.push({ end: w.end, start: w.start });
  });

  return ranges;
}

/** the title's markdown: bold, every sign of it literal; a **bold** inside it is bold already, so its signs go @param {string} title */
export const titleMarkdown = (title) =>
  `**${ [ ...title.replace(/\*\*(.+?)\*\*/gu, '$1') ].map(literal).join('') }**`;

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const literal = (/** @type {string} */ c) =>
  PUNCTUATION.test(c) ? `\\${ c }` : c;
// a markdown link to what a click opens: a page, a note, a ticket or a file; any other reads as typed
export const LINK =
  /(?<!!)\[[^\]\n]+\]\(<?(?:(?:https?|linear|file):\/\/|obsidian:\/\/open\?|~?\/(?!\/))(?:[^()<>\n]|\([^()<>\n]*\))+>?\)/u;
const TOKEN = new RegExp(
  String.raw`(?<!\x60)\x60[^\x60]+\x60(?!\x60)|${ LINK.source }|\*\*|[\s\S]`,
  'gu',
);
/** a link's words and where it goes @param {string} link one `LINK` matched */
export function linkParts(link) {
  const at = link.indexOf('](');

  return {
    target: link.slice(at + 2, -1).replace(/^<|>$/g, ''),
    words:  link.slice(1, at),
  };
}
/** a link as herdr draws it: its words alone, every sign of them literal @param {string} link */
function drawnLink(link) {
  const { target, words } = linkParts(link);

  return `[${ [ ...words.replaceAll('**', '') ].map(literal).join('') }](<${ target }>)`;
}
// what markdown takes as the edge of a word, beside which a `**` opens or closes
const isEdge = (/** @type {string | undefined} */ c) =>
  c === undefined || /[\s\p{P}]/u.test(c) || PUNCTUATION.test(c);
const isWord = (/** @type {string | undefined} */ c) =>
  c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** one line: its backtick spans, its links and its closed **bold** kept, every other sign literal @param {string} line */
function inline(line) {
  const tokens = line.match(TOKEN) ?? [];
  /** @type {Set<number>} */
  const marks = new Set();
  const opens = (/** @type {number} */ i) => {
    const before = tokens[ i - 1 ]?.at(-1);
    const after = tokens[ i + 1 ]?.[ 0 ];

    return (
      after !== undefined &&
      !/\s/.test(after) &&
      (isWord(after) || isEdge(before))
    );
  };
  const closes = (/** @type {number} */ i) => {
    const before = tokens[ i - 1 ]?.at(-1);
    const after = tokens[ i + 1 ]?.[ 0 ];

    return (
      before !== undefined &&
      !/\s/.test(before) &&
      (isWord(before) || isEdge(after))
    );
  };
  let open = -1;
  tokens.forEach((token, i) => {
    if (token !== '**') return;
    if (open >= 0 && i > open + 1 && closes(i)) {
      marks.add(open).add(i);
      open = -1;
    } else if (open < 0 && opens(i)) open = i;
  });

  return tokens
    .map((token, i) =>
      token.length > 2 && token[ 0 ] === '`'
        ? token
        : marks.has(i)
          ? token
          : token.length > 2 && token[ 0 ] === '['
            ? drawnLink(token)
            : [ ...token ].map(literal).join(''),
    )
    .join('');
}

const ITEM = /^(-|(0|[1-9]\d{0,8})\.)[ \t]+(\S.*)$/;

/**
 * a body as the markdown herdr's text view draws: `**bold**`, backticks, links, `- ` and `1.` lists, a line per line; any
 * other sign (a heading, an image, a table) reads as typed, and so does every number of a list: he answers by it
 * @param {string} text
 */
export function askMarkdown(text) {
  let out = '';
  /** @type {'bullets' | 'numbers' | 'words' | null} */
  let last = null;
  let isApart = false;
  // a list counts on from its first number by itself; one that jumps starts a list of its own, which markdown tells by
  // the other sign after the number (both draw «3.»)
  let number = -1;
  let sign = '.';

  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) {
      isApart = true;
      continue;
    }
    const [ , mark, digits, words = '' ] = ITEM.exec(line) ?? [];
    const kind = !mark ? 'words' : digits ? 'numbers' : 'bullets';
    let isNext = kind === last && !isApart;
    if (digits) {
      const isOn = last === 'numbers' && Number(digits) === number + 1;
      if (last === 'numbers' && !isOn) sign = sign === '.' ? ')' : '.';
      isNext = isNext && isOn;
      number = Number(digits);
    }
    // words after words break the line; any other new kind, jump or blank line starts a block
    if (out) out += !isNext ? '\n\n' : kind === 'words' ? '\\\n' : '\n';
    out += digits
      ? `${ digits }${ sign } ${ inline(words) }`
      : mark
        ? `- ${ inline(words) }`
        : inline(line);
    last = kind;
    isApart = false;
  }

  return out;
}
