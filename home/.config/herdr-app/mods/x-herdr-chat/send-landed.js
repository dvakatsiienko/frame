// whether a send herdr stopped at 30 s reached the thread after all, read off its transcript (send-retry.js decides by it)

import { asTyped, unwrapPastes } from './queued.js';
import { wordsAndPaths } from './row-model.js';

/** @param {string} text */
const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** a message's words, its trailing file paths and picture tokens left out @param {string} text */
const wordsOnly = (text) =>
    flat(wordsAndPaths(text).text.replace(/\[Image #\d+\]\s*/g, ''));

/** @param {unknown} content a prompt's content: its words, or blocks of them */
const wordsOf = (content) =>
    typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content
                .map((b) => (b?.type === 'text' ? String(b.text) : ''))
                .join('\n')
          : '';

/** where Claude Code took a picture from, in the line it writes after the prompt that carried it */
const IMAGE_SOURCE = /^\[Image: source: (.+)\]$/;

/** a message of files alone: every one is named since the send @param {readonly string[]} lines @param {string} message */
function hasFilesSince(lines, message) {
    const { paths } = wordsAndPaths(message);
    const named = new Set(
        lines.flatMap((line) => {
            try {
                const row = JSON.parse(line);
                if (row.type !== 'user') return [];
                const said = wordsOf(row.message?.content);
                return [
                    ...wordsAndPaths(asTyped(unwrapPastes(said))).paths,
                    ...said
                        .split('\n')
                        .flatMap((part) => IMAGE_SOURCE.exec(part)?.[1] ?? []),
                ];
            } catch {
                return [];
            }
        }),
    );
    return paths.length > 0 && paths.every((path) => named.has(path));
}

/**
 * the message reached the thread in lines written since the send: his prompt, or Claude Code's queue taking it, read as
 * he typed it (a slash command's tags, a paste's wrapper), its words alone: Claude Code writes a picture's path as
 * `[Image #N]`; an older prompt of the same words was written before. a message of files alone is found by their paths,
 * and null when they are not there: a queue's row names a picture by its token alone
 * @param {readonly string[]} lines every transcript line written since the send @param {string} message
 * @returns {boolean | null}
 */
export function hasLandedSince(lines, message) {
    const words = wordsOnly(message);
    if (!words) return hasFilesSince(lines, message) || null;
    return lines.some((line) => {
        try {
            const row = JSON.parse(line);
            const said =
                row.type === 'user'
                    ? wordsOf(row.message?.content)
                    : row.type === 'queue-operation' &&
                        row.operation === 'enqueue'
                      ? wordsOf(row.content)
                      : '';
            return wordsOnly(asTyped(unwrapPastes(said))) === words;
        } catch {
            return false;
        }
    });
}
