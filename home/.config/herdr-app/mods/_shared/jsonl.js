// files of one json a line: each row read, edited or dropped by its id, a line no reader can parse left as it is

/** the line's value; undefined for a line that is no json @param {string} line @returns {any} */
function parsed(line) {
    try {
        return JSON.parse(line);
    } catch {
        return undefined;
    }
}

/** every row, a broken or blank line left out; what a row holds is the caller's to check @param {string | null | undefined} text @returns {any[]} */
export const rowsIn = (text) =>
    (text ?? '')
        .split('\n')
        .map(parsed)
        .filter((row) => row !== undefined && row !== null);

/** rows as a file's text @param {readonly unknown[]} rows */
export const textOfRows = (rows) =>
    rows.map((row) => `${JSON.stringify(row)}\n`).join('');

/** the file with a row more, a last line cut short of its newline mended first @param {string | null | undefined} text @param {unknown} row */
export const withRowAdded = (text, row) =>
    `${text && !text.endsWith('\n') ? `${text}\n` : (text ?? '')}${textOfRows([row])}`;

/** the file with every row of an id replaced in its place; null when it holds none @param {string | null | undefined} text @param {string} id @param {unknown} row */
export function withRowReplaced(text, id, row) {
    const lines = (text ?? '').split('\n');
    if (!lines.some((line) => parsed(line)?.id === id)) return null;
    return lines
        .map((line) => (parsed(line)?.id === id ? JSON.stringify(row) : line))
        .join('\n');
}

/** the file without an id's rows @param {string | null | undefined} text @param {string} id */
export const withoutRow = (text, id) =>
    (text ?? '')
        .split('\n')
        .filter((line) => parsed(line)?.id !== id)
        .join('\n');
