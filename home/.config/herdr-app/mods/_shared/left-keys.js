// what he typed for asks and plans that are gone: the store's keys a cleanup may clear

import { keep, kept } from './kept-store.js';
import { hasLeft } from './session-state.js';

const AWAY = 'away';
const AWAY_KEPT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * the keys (`<sid>:<id>`, a plan's id `plan`) whose words may go: the ask or plan left, or no read found its thread for
 * a week, since a `/clear` or an ended thread never says so itself. `away` in the store holds when each was first missed
 * @param {import('./kept-store.js').KeptStore & { length: number, key: (index: number) => string | null }} store
 * @param {Parameters<typeof hasLeft>[0]} rows @param {number} now
 * @param {Iterable<string>} [more] keys kept some other way
 * @returns {string[]}
 */
export function leftKeys(store, rows, now, more = []) {
    const keys = new Set(more);
    for (let i = 0; i < store.length; i++) {
        const k = store.key(i) ?? '';
        const own = /^steer(?:-files|-sent)?:(.+)$/.exec(k)?.[1];
        const planOf = /^plan-sent:(.+)$/.exec(k)?.[1];
        if (own) keys.add(own);
        else if (planOf) keys.add(`${planOf}:plan`);
    }
    const here = new Set(rows.map((r) => r.sid));
    const was = kept(store, AWAY);
    const missed = missedIn(was);
    /** @type {Record<string, number>} */
    const away = {};
    /** @type {string[]} */
    const left = [];
    for (const key of [...keys].sort()) {
        const [sid = ''] = key.split(':');
        if (here.has(sid)) {
            if (hasLeft(rows, key)) left.push(key);
            continue;
        }
        const at = missed[sid] ?? now;
        if (now - at >= AWAY_KEPT_MS) left.push(key);
        else away[sid] = at;
    }
    const next = Object.keys(away).length ? JSON.stringify(away) : '';
    if (next !== (was ?? '')) keep(store, AWAY, next);
    return left;
}

/** @param {string | null} text @returns {Record<string, number>} */
function missedIn(text) {
    try {
        return Object.fromEntries(
            Object.entries(JSON.parse(text ?? '') ?? {}).filter(
                ([, at]) => typeof at === 'number',
            ),
        );
    } catch {
        return {};
    }
}
