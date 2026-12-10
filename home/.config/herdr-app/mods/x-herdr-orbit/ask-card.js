// an ask's card in three parts (FRM-620 slice 7), as pure steps: its title, its body as small markdown, the ➡️ line, and
// the room the title has before the id pill

import { CARD_DEFAULTS } from './orbit-cards.js';
import { cardKind, wordsOf } from './orbit-order.js';

/** @typedef {import('./orbit-cards.js').CardLooks} CardLooks */

// the card's own padding, and where the id pill sits over its top right corner
export const CARD_PAD = 12;
export const PILL = { gap: 8, padX: 6, right: 10 };
// how long a copied id's ✓ stays
export const COPIED_MS = 1500;

/** the area's tag, its emoji then its name; none for an ask with no area @param {{ area?: string | null, areaEmoji?: string | null }} ask */
export const areaTag = ({ area, areaEmoji }) =>
    [areaEmoji, area].filter(Boolean).join(' ') || null;

// a joiner or a variation selector never makes two emoji differ
const JOIN = /[‍︎️]/u;

/** a title without the area's emoji in front, so it shows once, in the tag @param {string} title @param {string | null | undefined} emoji */
function withoutArea(title, emoji) {
    const want = [...(emoji ?? '')].filter((c) => !JOIN.test(c)).join('');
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
    return rest.replace(/^[‍︎️]*\s*/u, '');
}

/** the title as drawn: its own emoji first, a look's or a test's emoji before it, once; the area's emoji only in its tag
 * @param {{ text: string, title: string | null, areaEmoji?: string | null }} ask @param {CardLooks} [looks] */
export function askTitle({ text, title, areaEmoji }, looks = CARD_DEFAULTS) {
    const words = (title ?? '').replace(/\s+/g, ' ').trim();
    const kind = cardKind(text);
    if (!kind) return withoutArea(words, areaEmoji);
    return `${looks[kind].emoji} ${withoutArea(wordsOf(words), areaEmoji)}`.trim();
}

/** the pick as drawn: grey words behind one ➡️ @param {string} pick */
export const askPick = (pick) => `➡️ ${pick.replace(/^\s*➡️?\s*/u, '')}`;

/**
 * a pick that quotes a command (a backtick span holding a space: a program and its arguments), split so the command
 * draws on its own lines, monospace and wrapped; null for any other pick, which draws as one line
 * @param {string} pick @returns {{ words: string, command: string } | null}
 */
export function pickCommand(pick) {
    // spans in pairs, so the words between two spans are never taken for one
    const span = [...pick.matchAll(/`([^`]*)`/gu)].find((s) =>
        /\S\s+\S/u.test(s[1] ?? ''),
    );
    const command = span?.[1]?.trim();
    if (!span || span.index === undefined || !command) return null;
    const words = (
        pick.slice(0, span.index) + pick.slice(span.index + span[0].length)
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
        const words = cut[i] ?? '';
        if (words.trim()) parts.push({ kind: 'words', text: words });
        // a fence indented under a list item: its lines lose the opener's indent, as markdown draws them
        const indent = cut[i + 1] ?? '';
        const code = (cut[i + 3] ?? '')
            .replace(/\n$/u, '')
            .split('\n')
            .map((line) =>
                line.startsWith(indent)
                    ? line.slice(indent.length)
                    : line.trimStart(),
            )
            .join('\n');
        if (code.trim())
            parts.push({
                kind: 'code',
                lang: (cut[i + 2] ?? '').trim(),
                text: code,
            });
    }
    return parts;
}

/**
 * what in an ask he copies with one press (FRM-654:W1, W4): each fenced block's lines and each inline code span's text,
 * in order, exact, with no backticks; a plain word never
 * @param {string} text @returns {{ kind: 'block' | 'span', text: string }[]}
 */
export const copyTexts = (text) =>
    fencedParts(text).flatMap(
        /** @returns {{ kind: 'block' | 'span', text: string }[]} */ (part) =>
            part.kind === 'code'
                ? [{ kind: 'block', text: part.text }]
                : [...part.text.matchAll(SPAN)]
                      .map(([, , span = '']) =>
                          /^ .*[^ ].* $/u.test(span) ? span.slice(1, -1) : span,
                      )
                      .filter((span) => span.trim())
                      .map((span) => ({ kind: 'span', text: span })),
    );

// a code span opens and closes on backtick runs of one length, so «`` a `b` c ``» is one span
export const SPAN = /(?<!`)(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/gu;

/** the room on a title's right that the pill takes, the card's padding counted @param {number} pillW */
export const titleInset = (pillW) =>
    Math.max(0, pillW + PILL.right - CARD_PAD + PILL.gap);

/** the pill's top in the card, its middle on the title's @param {{ pill: number, title: number }} heights as drawn, 0 until they are */
export const pillTop = ({ pill, title }) =>
    CARD_PAD + (pill && title ? (title - pill) / 2 : 0);

/** the title's markdown: bold, every sign of it literal @param {string} title */
export const titleMarkdown = (title) =>
    `**${[...title].map(literal).join('')}**`;

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const literal = (/** @type {string} */ c) =>
    PUNCTUATION.test(c) ? `\\${c}` : c;
const TOKEN = /(?<!`)`[^`]+`(?!`)|\*\*|[\s\S]/gu;
// what markdown takes as the edge of a word, beside which a `**` opens or closes
const isEdge = (/** @type {string | undefined} */ c) =>
    c === undefined || /[\s\p{P}]/u.test(c) || PUNCTUATION.test(c);
const isWord = (/** @type {string | undefined} */ c) =>
    c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** one line: its backtick spans and its closed **bold** kept, every other sign literal @param {string} line */
function inline(line) {
    const tokens = line.match(TOKEN) ?? [];
    /** @type {Set<number>} */
    const marks = new Set();
    const opens = (/** @type {number} */ i) => {
        const before = tokens[i - 1]?.at(-1);
        const after = tokens[i + 1]?.[0];
        return (
            after !== undefined &&
            !/\s/.test(after) &&
            (isWord(after) || isEdge(before))
        );
    };
    const closes = (/** @type {number} */ i) => {
        const before = tokens[i - 1]?.at(-1);
        const after = tokens[i + 1]?.[0];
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
            token.length > 2 && token[0] === '`'
                ? token
                : marks.has(i)
                  ? token
                  : [...token].map(literal).join(''),
        )
        .join('');
}

const ITEM = /^(-|(0|[1-9]\d{0,8})\.)[ \t]+(\S.*)$/;

/**
 * a body as the markdown herdr's text view draws: `**bold**`, backticks, `- ` and `1.` lists, a line per line; any other
 * sign (a heading, a link, an image, a table) reads as typed, and so does every number of a list: he answers by it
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
        const [, mark, digits, words = ''] = ITEM.exec(line) ?? [];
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
            ? `${digits}${sign} ${inline(words)}`
            : mark
              ? `- ${inline(words)}`
              : inline(line);
        last = kind;
        isApart = false;
    }
    return out;
}
