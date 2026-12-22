// what he typed for asks and plans that are gone: the store's keys a cleanup may clear

import { keep, kept } from './kept-store.js';
import { hasLeft } from './session-state.js';

const AWAY = 'away';
const HOUR_MS = 60 * 60 * 1000;
/** a week of the window open: an hour counts only when a read looked in it, so a sleeping mac or a clock that jumps clears nothing */
const AWAY_KEPT_HOURS = 7 * 24;

/**
 * the keys (`<sid>:<id>`, a plan's id `plan`) whose words may go: the ask or plan left, or no read found its thread for
 * a week, since a `/clear` or an ended thread never says so itself. `away` in the store holds the hours each was missed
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
    const { at, hours } = awayIn(was, now);
    const isHour = now - at >= HOUR_MS;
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
        const missed = (hours[sid] ?? 0) + (isHour ? 1 : 0);
        if (missed >= AWAY_KEPT_HOURS) left.push(key);
        else away[sid] = missed;
    }
    const next = Object.keys(away).length
        ? JSON.stringify({ at: isHour ? now : at, hours: away })
        : '';
    if (next !== (was ?? '')) keep(store, AWAY, next);
    return left;
}

/**
 * the hours missed and when the last was counted; none yet, or a clock set back, counts from now
 * @param {string | null} text @param {number} now
 * @returns {{ at: number, hours: Record<string, number> }}
 */
function awayIn(text, now) {
    try {
        const { at, hours } = JSON.parse(text ?? '');
        if (typeof at === 'number' && hours && typeof hours === 'object')
            return { at: Math.min(at, now), hours };
    } catch {}
    return { at: now, hours: {} };
}
