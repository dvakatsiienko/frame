// the asking card's words as its board draws them: a tool's fields as name and value, and the line an answered ask folds to

/** @typedef {import('./blocked.js').Ask} Ask */

/**
 * a tool's body, `name: "value"` a line, as rows; null when a line is not a field, so the body shows as it stands
 * @param {string} body @returns {[string, string][] | null}
 */
export function toolFields(body) {
    const lines = body.split('\n').filter((line) => line.trim());
    /** @type {[string, string][]} */
    const fields = [];
    for (const line of lines) {
        const [, name, value = ''] = /^([\w-]+): (.*)$/.exec(line) ?? [];
        if (!name) return null;
        fields.push([name, /^".*"$/.test(value) ? value.slice(1, -1) : value]);
    }
    return fields.length ? fields : null;
}

/**
 * what claude asked, in the past, and the one-line command beside it: «claude asked to run» `git push origin main`
 * @param {Ask} ask @returns {{ asked: string, code: string }}
 */
export function answeredLine(ask) {
    const asked = ask.title.replace(' asks to ', ' asked to ');
    const isOneLine = Boolean(ask.body) && !ask.body.includes('\n');
    if (isOneLine && asked.endsWith(' a command'))
        return { asked: asked.replace(/ a command$/, ''), code: ask.body };
    return { asked, code: '' };
}

/**
 * words as the terminal shows them, as markdown that draws them plain: no mark read, each line kept, its indent too. a
 * fence would draw markdown's own code box inside the board's
 * @param {string} text
 */
export const asWritten = (text) =>
    text
        .split('\n')
        .map((line) =>
            line
                .replace(/[\\`*_[\]<>#|~&]/g, '\\$&')
                .replace(/^(\d+)\. /, '$1\\. ')
                .replace(/^([-+]) /, '\\$1 ')
                .replace(/^ +/, (lead) => '\u00a0'.repeat(lead.length)),
        )
        .join('  \n');
