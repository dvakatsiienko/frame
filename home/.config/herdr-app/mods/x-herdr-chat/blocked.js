// a blocked thread's ask, read off its screen (FRM-638 slice 7, FRM-591:W78): what claude wants, its fields, and the answers
// claude code numbers. claude code draws every permission in one frame (2.1.341): a solid rule, its kind and a line under it, the
// command or fields between two dashed rules, notes, a question, the numbered answers, a hint that ends in «esc to cancel»

/** @typedef {{ key: string, text: string }} Answer the number claude code takes, and its words */
/**
 * @typedef {{ title: string, lead: string, body: string, notes: string, about: string, above: number, answers: Answer[] }} Ask
 *   `lead` the line under the kind, `body` the command or the fields, `about` a tool's own explanation, `above` how many rows
 *   of a tall ask claude code scrolled off
 */

const SOLID = /^─{3,}/;
const DASHED = /^╌{3,}/;
const ANSWER = /^(\s*(?:❯\s+)?)(\d)\.\s+(\S.*)$/;
const KINDS = /** @type {Record<string, string>} */ ({
    'Bash command': 'run a command',
    'Create file': 'create a file',
    'Edit file': 'edit a file',
    Fetch: 'fetch a page',
    'Overwrite file': 'overwrite a file',
    'Read file': 'read a file',
    'Tool use': 'use a tool',
});

/** @param {string} stdout */
const rowsOf = (stdout) =>
    stdout
        .replace(/\r/g, '')
        .split('\n')
        .map((row) => row.trimEnd());

/**
 * the ask, only when all of it reads as claude code's frame; null for anything else (a question, a plan, a screen between two
 * asks), so no answer is ever guessed
 * @param {string} stdout @returns {Ask | null}
 */
export function readAsk(stdout) {
    const rows = rowsOf(stdout);
    const dropBlank = () => {
        while (rows.length && !rows.at(-1)) rows.pop();
    };
    dropBlank();
    if (SOLID.test(rows.at(-1) ?? '')) rows.pop();
    dropBlank();
    if (!/\besc to cancel$/.test(rows.pop() ?? '')) return null;
    dropBlank();
    const above = Number(
        /^\s*↑ (\d+) more lines?$/.exec(rows.at(-1) ?? '')?.[1] ?? 0,
    );
    if (above) rows.pop();
    dropBlank();

    const answers = takeAnswers(rows);
    if (!answers) return null;
    const top = rows.map((row) => SOLID.test(row)).lastIndexOf(true);
    if (top < 0 && !above) return null;
    // a tall ask's top is off the screen: its kind is not known, and what is left opens inside the command
    const parts = splitAt(rows.slice(top + 1), DASHED);
    const head = top < 0 ? [] : (parts.shift() ?? []);
    const foot = parts.length > 1 || top < 0 ? (parts.pop() ?? []) : [];
    if (parts.length > 1) return null;
    const body = dedent(parts.flat());
    // the command is off the screen whole: no answer to what he can't see
    if (above && !body) return null;
    return {
        above,
        answers,
        body,
        ...headWords(head),
        ...footWords(foot),
    };
}

/**
 * the numbered answers off the end of the rows: 1 to n in one column, one of them under claude's ❯, a long one going on under its
 * own words; null when a row fits neither
 * @param {string[]} rows @returns {Answer[] | null}
 */
function takeAnswers(rows) {
    const from = rows.lastIndexOf('') + 1;
    const block = rows.slice(from);
    const first = block.findIndex((row) => ANSWER.exec(row)?.[2] === '1');
    if (first < 0) return null;
    /** @type {Answer[]} */
    const answers = [];
    const column = ANSWER.exec(block[first] ?? '')?.[1]?.length ?? 0;
    let cursors = 0;
    for (const row of block.slice(first)) {
        const [, lead, key, text] = ANSWER.exec(row) ?? [];
        const last = answers.at(-1);
        if (lead?.length === column && key === String(answers.length + 1)) {
            if (lead.includes('❯')) cursors++;
            answers.push({ key, text: text ?? '' });
        } else if (last && row.startsWith(' '.repeat(column + 3)))
            last.text += ` ${row.trim()}`;
        else return null;
    }
    if (answers.length < 2 || cursors !== 1) return null;
    rows.length = from + first;
    return answers.map(({ key, text }) => ({
        key,
        // the key's hint is the terminal's, the words are claude's
        text: lowerFirst(text.replace(/ \(shift\+tab\)$/, '')),
    }));
}

/** @param {string[]} rows */
function headWords(rows) {
    const [kindRow = '', ...rest] = rows.filter(Boolean).map((r) => r.trim());
    const [kind = '', from] = kindRow
        .replace(/\s{3,}ctrl\+.*$/, '')
        .split(' · ');
    const who = /^from (the .+ agent)$/.exec(from ?? '')?.[1] ?? 'claude';
    const lead = rest.join(' ');
    // a tool's line names its server and itself, «Claude Artifacts — Read All Comments Tool: (MCP)»
    const [, server, tool] =
        /^(.+?) — (.+?)(?: Tool)?: \(MCP\)$/.exec(lead) ?? [];
    if (server && tool)
        return {
            lead: `a tool of ${server.toLowerCase()}`,
            title: `${who} asks to ${tool.toLowerCase()}`,
        };
    const wants = KINDS[kind] ?? (kind ? `do this: ${lowerFirst(kind)}` : '');
    return {
        lead,
        title: wants ? `${who} asks to ${wants}` : 'claude is asking',
    };
}

/** @param {string[]} rows what stands between the second rule and the answers */
function footWords(rows) {
    /** @type {string[]} */
    const notes = [];
    /** @type {string[]} */
    const about = [];
    for (const row of rows.map((r) => r.trim())) {
        const isOurs =
            !row ||
            /^(About the .+:|\(ctrl\+o to expand.*\)|Do you want to .+\?)$/.test(
                row,
            );
        if (isOurs) continue;
        if (row.startsWith('│')) about.push(row.slice(1).trim());
        else notes.push(row);
    }
    return { about: about.join(' '), notes: notes.join('\n') };
}

/** the rows as claude code indents them, without its own margin or its │ @param {string[]} rows */
const dedent = (rows) =>
    rows
        .map((row) => row.replace(/^ (│ ?)?/, ''))
        .join('\n')
        .replace(/^\n+|\n+$/g, '');

/** @param {string[]} rows @param {RegExp} rule */
function splitAt(rows, rule) {
    /** @type {string[][]} */
    const parts = [[]];
    for (const row of rows)
        if (rule.test(row)) parts.push([]);
        else parts.at(-1)?.push(row);
    return parts;
}

/** our ui text is lowercase (FRM-591:W36); a name inside keeps its own @param {string} text */
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** the same ask, wherever claude's ❯ stands now @param {Ask | null} a @param {Ask | null} b */
export const isSameAsk = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * the text of an ask whose answers can't be read: from the last solid rule above its first option, else its last rows, with no
 * rule and no key hint (80 rows: a long question with context and four described options is taller than 40)
 * @param {string} stdout
 */
export function screenTail(stdout) {
    const lines = rowsOf(stdout);
    let start = Math.max(0, lines.length - 80);
    let first = lines.length - 1;
    while (first > start && !/^\s*(❯\s*)?1\.\s/.test(lines[first] ?? ''))
        first--;
    if (first === start) first = lines.length - 3;
    // not the last rule: a question has another one lower down, above «Chat about this»
    for (let i = first; i > start; i--)
        if (/^\s*[─━]{20,}/.test(lines[i] ?? '')) {
            start = i + 1;
            break;
        }
    return lines
        .slice(start)
        .filter((l) => l.trim() && !/^\s*[─━╌]{3,}/.test(l))
        .filter((l) => !/\besc to cancel$/i.test(l))
        .join('\n');
}
