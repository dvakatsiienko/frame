// a send herdr stopped at 30 s (FRM-713:W3, a `/plugin` dialog held the thread) may still land late, or sit typed in
// Claude Code's box: once the stopped call is gone, the thread's transcript since the send and the box say whether to
// send again

import { asTyped, promptLeft, unwrapPastes } from './queued.js';
import { wordsAndPaths } from './row-model.js';

/** herdr's words for a call it stopped @param {string} stderr */
export const isStopped = (stderr) =>
    /took longer than .* and was stopped/.test(stderr);

/** a `ps -axwwo command=` print still holding the stopped send to this thread @param {string} ps @param {string} address */
export const isSendRunning = (ps, address) =>
    ps
        .split('\n')
        .some((l) => /(^|\/)hc send /.test(l) && l.includes(` ${address} -- `));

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

/**
 * the message reached the thread in lines written since the send: his prompt, or Claude Code's queue taking it, read as
 * he typed it (a slash command's tags, a paste's wrapper), its words alone: Claude Code writes a picture's path as
 * `[Image #N]`; an older prompt of the same words was written before. null when the message holds no words to match by
 * @param {readonly string[]} lines every transcript line written since the send @param {string} message
 * @returns {boolean | null}
 */
export function hasLandedSince(lines, message) {
    const words = wordsOnly(message);
    if (!words) return null;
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

/**
 * what a stopped send did, read once its call is gone: `landed` the thread has it since the send, `typed` it waits in
 * Claude's box with no Enter, `lost` neither, so it goes again; `unknown` when the transcript or the screen could not be
 * read
 * @param {string} message @param {string | null} screen @param {boolean | null} isLanded null: the transcript unread
 * @returns {'landed' | 'typed' | 'lost' | 'unknown'}
 */
export function afterStop(message, screen, isLanded) {
    if (isLanded) return 'landed';
    const box = screen === null ? null : promptLeft(screen);
    if (box === null) return 'unknown';
    if (box && flat(box) === flat(message)) return 'typed';
    // a box holding other words may be his message shown another way (a long paste reads «[Pasted text #1]»): never
    // typed over, only an empty box takes it again
    if (box) return 'unknown';
    return isLanded === null ? 'unknown' : 'lost';
}
