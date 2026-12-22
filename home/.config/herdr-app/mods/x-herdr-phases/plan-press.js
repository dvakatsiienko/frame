// his press on a thread's whole plan: one record a thread through press.js, as an ask's, its line in the thread's ticks
// file, no push. what the press carried is kept until its thread reads it, over a reload too, so only those words leave
// the box then

import { keep, kept } from './kept-store.js';
import { next, pressAct } from './press.js';
import { createTurns, planPress, savePress } from './ticks-file.js';
import { wordsAfter } from './words-after.js';

/** @typedef {import('./press.js').PressEvent} PressEvent */
/** @typedef {import('./press.js').PressRecord} PressRecord */
/** @typedef {import('./shelf.js').Row} Row */
/** @typedef {{ at: number, plan: string, steer: string }} Sent a tick on its way: the plan he ticked and the words it carried */

/** @param {string} sid */
const sentKey = (sid) => `plan-sent:${sid}`;
/** @param {Row} s */
const planOf = (s) => s.phases.join('\n');

/**
 * @param {object} deps
 * @param {string} deps.dir the ticks folder
 * @param {import('./ticks-file.js').TicksIo} deps.io
 * @param {() => Promise<unknown>} deps.makeDir throws when the folder could not be made
 * @param {import('./kept-store.js').KeptStore} deps.store the mod's own, kept over a reload
 * @param {(sid: string) => { set_value: (text: string) => unknown, value: () => string } | undefined} deps.boxOf the plan's steer box
 * @param {(error: string | null) => void} deps.setError
 */
export function createPlanPresses(deps) {
    /** @type {Map<string, PressRecord>} */
    const records = new Map();
    /** @type {Map<string, Sent>} */
    const sent = new Map();
    const turns = createTurns();

    /** @param {string} sid @returns {Sent | undefined} */
    function sentOf(sid) {
        const now = sent.get(sid);
        if (now) return now;
        try {
            const was = JSON.parse(kept(deps.store, sentKey(sid)) ?? 'null');
            if (typeof was?.at === 'number') sent.set(sid, was);
        } catch {}
        return sent.get(sid);
    }

    /** @param {string} sid */
    function forget(sid) {
        sent.delete(sid);
        keep(deps.store, sentKey(sid), '');
    }

    /** @param {string} sid @param {PressEvent} event */
    function step(sid, event) {
        const record = next(records.get(sid) ?? null, event);
        if (record) records.set(sid, record);
        else records.delete(sid);
    }

    // a tick belongs to the plan it ticked: a new plan reads open again
    /** @param {Row} s */
    function recordOf(s) {
        const ticked = sentOf(s.sid);
        return ticked && ticked.plan !== planOf(s) ? null : records.get(s.sid);
    }

    return {
        /** the plan left, and its press with it @param {string} sid */
        left(sid) {
            records.delete(sid);
            forget(sid);
        },
        /** a click or Enter: ticks the plan, or takes its waiting tick back @param {{ notify: () => void }} cx @param {Row} s */
        async press(cx, s) {
            const { sid } = s;
            const verdict = pressAct(recordOf(s), {
                isPush: false,
                verdict: 'tick',
            })?.verdict;
            if (verdict !== 'tick' && verdict !== 'untick') return;
            const at = Date.now();
            const steer = deps.boxOf(sid)?.value().trim() ?? '';
            const made = { at, plan: planOf(s), steer };
            step(sid, { at, type: 'pressed', verdict });
            if (verdict === 'tick') sent.set(sid, made);
            cx.notify();
            const isLast = () => records.get(sid)?.at === at;
            try {
                // the folder inside the turn: two quick presses are written in the order he made them
                await turns(async () => {
                    await deps.makeDir();
                    await savePress(
                        deps.io,
                        `${deps.dir}/${sid}.jsonl`,
                        planPress(s.phases, verdict, at, steer),
                        s.taken,
                    );
                });
                step(sid, { at, type: 'writeOk' });
                if (verdict === 'tick')
                    keep(deps.store, sentKey(sid), JSON.stringify(made));
                else if (isLast()) forget(sid);
                else keep(deps.store, sentKey(sid), '');
                deps.setError(null);
            } catch (err) {
                const reason = `phases not ticked: ${err instanceof Error ? err.message : err}`;
                // an earlier tick still on its way is read back from the store
                if (isLast()) sent.delete(sid);
                step(sid, { at, reason, type: 'writeFailed' });
                deps.setError(reason);
            }
            cx.notify();
        },
        recordOf,
        /** each plan's record hears a read of the shelf @param {Row[]} rows */
        shelfRead(rows) {
            for (const s of rows) {
                if (!s.phases.length) continue;
                const { sid } = s;
                const pending = s.pending.get('plan') ?? null;
                const ticked = sentOf(sid);
                if (ticked && !pending && s.taken >= ticked.at) {
                    // the thread read it: its words leave the box, what he typed since stays (dima, 19:19)
                    const box = deps.boxOf(sid);
                    const rest =
                        box && ticked.steer
                            ? wordsAfter(box.value(), ticked.steer)
                            : null;
                    if (rest !== null) {
                        box?.set_value(rest);
                        keep(deps.store, `steer:${sid}:plan`, rest);
                    }
                    records.delete(sid);
                    forget(sid);
                }
                step(sid, {
                    isGone: false,
                    isLocked: false,
                    mark: null,
                    pending,
                    type: 'shelfRead',
                });
            }
        },
    };
}
