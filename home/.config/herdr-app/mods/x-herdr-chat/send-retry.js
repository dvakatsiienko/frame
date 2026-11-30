// a send herdr stopped at 30 s (FRM-713:W3, a `/plugin` dialog held the thread) may still land late, or sit typed in
// Claude Code's box: once the stopped call is gone, the box and the thread's newest prompt say whether to send again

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

/**
 * what a stopped send did, read once its call is gone: `landed` the thread has it as its newest prompt, `typed` it waits
 * in Claude's box with no Enter, `lost` neither, so it goes again; `unknown` when the screen could not be read
 * @param {string} message @param {string | null} screen @param {string | null} newest
 * @returns {'landed' | 'typed' | 'lost' | 'unknown'}
 */
export function afterStop(message, screen, newest) {
    const words = flat(message);
    if (newest !== null && flat(newest) === words) return 'landed';
    const box = screen === null ? null : promptLeft(screen);
    if (box === null) return 'unknown';
    return box && flat(box).includes(words.slice(0, 60)) ? 'typed' : 'lost';
}
