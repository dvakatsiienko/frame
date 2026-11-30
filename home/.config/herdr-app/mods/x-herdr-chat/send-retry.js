// a send herdr stopped at 30 s (FRM-713:W3, a `/plugin` dialog held the thread) may still land late, or sit typed in
// Claude Code's box: once the stopped call is gone, the thread's transcript since the send and the box say whether to
// send again

import { promptLeft } from './queued.js';

/** herdr's words for a call it stopped @param {string} stderr */
export const isStopped = (stderr) =>
    /took longer than .* and was stopped/.test(stderr);

/** a `ps -axo command=` print still holding the stopped send to this thread @param {string} ps @param {string} address */
export const isSendRunning = (ps, address) =>
    ps
        .split('\n')
        .some((l) => /(^|\/)hc send /.test(l) && l.includes(` ${address} -- `));

/** @param {string} text */
const flat = (text) => text.replace(/\s+/g, ' ').trim();

// a landing since the send is among the transcript's newest lines: its tail is read, never a search, which a common word
// on a long thread swells past herdr's 8 MiB read (the sixth sense's 24 MB thread, 30 Nov)
export const TAIL_BYTES = 262_144;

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
 * the message reached the thread at or after `since`: his prompt, or Claude Code's queue taking it; never an older
 * prompt of the same words
 * @param {readonly string[]} lines the transcript's newest lines, the first maybe cut @param {string} message @param {number} since
 */
export function hasLandedSince(lines, message, since) {
    const words = flat(message);
    return lines.some((line) => {
        try {
            const row = JSON.parse(line);
            if (!(Date.parse(row.timestamp) >= since)) return false;
            const said =
                row.type === 'user'
                    ? wordsOf(row.message?.content)
                    : row.type === 'queue-operation' &&
                        row.operation === 'enqueue'
                      ? wordsOf(row.content)
                      : '';
            return flat(said) === words;
        } catch {
            return false;
        }
    });
}

/**
 * what a stopped send did, read once its call is gone: `landed` the thread has it since the send, `typed` it waits in
 * Claude's box with no Enter, `lost` neither, so it goes again; `unknown` when the screen could not be read
 * @param {string} message @param {string | null} screen @param {boolean} isLanded
 * @returns {'landed' | 'typed' | 'lost' | 'unknown'}
 */
export function afterStop(message, screen, isLanded) {
    if (isLanded) return 'landed';
    const box = screen === null ? null : promptLeft(screen);
    if (box === null) return 'unknown';
    return box && flat(box).includes(flat(message).slice(0, 60))
        ? 'typed'
        : 'lost';
}
