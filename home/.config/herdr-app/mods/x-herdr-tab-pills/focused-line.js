// the top bar with tabs hidden (FRM-618 slice A): the focused thread's name, as antenna publishes it, and its wait line,
// as the deck publishes it by pid; no focused or unnamed thread draws nothing

import { freshThreads } from './thread-facts.js';

/**
 * @param {string | null | undefined} address the focused agent's terminal
 * @param {Record<string, string> | null | undefined} names address → thread name
 * @param {Record<string, number> | null | undefined} pids address → pid
 * @param {unknown} deck what orbit publishes under `THREADS_KEY`
 * @param {number} now
 * @returns {{ name: string, wait: string | null } | null}
 */
export function focusedLine(address, names, pids, deck, now) {
    const name = address ? names?.[address] : null;
    if (!name) return null;
    const pid = pids?.[address];
    const wait =
        pid == null ? null : freshThreads(deck, now)?.[String(pid)]?.wait;
    return { name, wait: typeof wait === 'string' && wait ? wait : null };
}
