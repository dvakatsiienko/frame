// a triple click's words for «Copy text» while herdr sends no report for it in a window of many panes; goes when herdr's
// fix lands, found by searching for TRIPLE_COPY_UNTIL; the herdr skill's probe-triple-report.ts, run at each herdr
// upgrade, says when
import { plainOf } from './note-text.js';

export const TRIPLE_COPY_UNTIL =
    'https://github.com/herdrdev/herdr-app/issues/1640';

// herdr's triple lights one paragraph: a text view of more than one, a list, a quote, a heading, a table or code copies
// as its whole message instead
const NOT_ONE_PARAGRAPH =
    /\n\s*\n|^\s*(?:[-*+]\s|\d+[.)]\s|>|#{1,6}\s|\||```|~~~|[=-]{3,}\s*$)/m;

// a mark his own message escapes (typed.js), kept from plainOf as a private-use stand-in until the words are plain
const ESCAPED = /\\([!-/:-@[-`{-~])/g;
const KEPT = /(\d+)/g;

/**
 * a text view's words as he reads them when it is one plain paragraph, else null: a soft line break draws as a space,
 * a hard one (a backslash at a line's end) as a new line, an escaped mark as itself
 * @param {string} source its markdown
 */
export function paragraphText(source) {
    const text = source.trim();
    if (!text || NOT_ONE_PARAGRAPH.test(text)) return null;
    return text
        .split(/\\\n/)
        .map((line) =>
            line
                .replace(ESCAPED, (_, mark) => `${mark.codePointAt(0)}`)
                .split('\n')
                .map((part) => plainOf(part).trim())
                .join(' ')
                .replace(KEPT, (_, code) => String.fromCodePoint(Number(code))),
        )
        .join('\n');
}

/** the text view his last left press triple clicked, until his next left press anywhere */
export function createTripleCopy() {
    /** @type {{ at: number, key: string, text: string | null } | null} */
    let held = null;
    return {
        clear() {
            held = null;
        },
        /** the triple click on this item, when it was, and the words it copies, if any @param {string} key */
        heldFor: (key) => (held?.key === key ? held : null),
        /** @param {string} key the list item @param {string} source the text view's markdown @param {number} now */
        hold(key, source, now) {
            held = { at: now, key, text: paragraphText(source) };
        },
    };
}
