// what opens and closes a code fence and what starts a list item, once for every reader of a message's markdown

/** a fence's marks, for a pattern with the `m` flag: three or more, no backtick after backticks, or it is a code span */
export const FENCE_MARKS = '`{3,}(?=[^`\\n]*$)|~{3,}';
/** a list item's marker, the space after it left to the reader */
export const LIST_MARKER = String.raw`(?:[-*+]|\d+[.)])`;

// a list item may open one on its marker's own line: «- ```js»
const FENCE = new RegExp(`^\\s*(?:${LIST_MARKER}\\s+)*(${FENCE_MARKS})(.*)$`);

/**
 * the fence a line opens: its marks and its language, the first word after them; null for any other line
 * @param {string} line @returns {{ marks: string, lang: string } | null}
 */
export function fenceOpened(line) {
    const [, marks, info = ''] = FENCE.exec(line) ?? [];
    return marks ? { lang: info.trim().split(/\s+/)[0] ?? '', marks } : null;
}

/** a line closes a fence by at least as many of its marks and nothing else @param {string} line @param {string} marks */
export const isFenceClosed = (line, marks) => {
    const end = line.trim();
    return end.startsWith(marks) && !end.replaceAll(marks[0] ?? '', '');
};

/** a markdown without its fenced blocks, one inside a quote or never closed too @param {string} text */
export function withoutFences(text) {
    /** @type {string | null} */
    let marks = null;
    return text
        .split('\n')
        .filter((written) => {
            const line = written.replace(/^[ \t>]+/, '');
            if (marks) {
                if (isFenceClosed(line, marks)) marks = null;
                return false;
            }
            marks = fenceOpened(line)?.marks ?? null;
            return marks === null;
        })
        .join('\n');
}

/** the marks that hold `text` as code: more than any fence inside it @param {string} text */
export const fenceAround = (text) =>
    '`'.repeat(
        Math.max(
            3,
            ...[...text.matchAll(/^\s*(`{3,})/gm)].map(
                ([, marks = '']) => marks.length + 1,
            ),
        ),
    );
