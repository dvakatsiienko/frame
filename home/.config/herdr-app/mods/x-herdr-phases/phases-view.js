// the phases as drawn: each thread's plan under orbit, its header with «tick» and a steer box, and the press that ticks
// a plan. it owns the presses being written; the rest comes through `deps`

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { exec, readTextFile, writeTextFile } from 'herdr';

import { createCutLines } from './cut-line.js';
import { SIZE, line, prose } from './look.js';
import { phaseParts } from './phase-rules.js';
import { pressLabel } from './press.js';
import { pressButton } from './press-button.js';
import { TICKS } from './shelf.js';
import { LOCKED_TIP } from './steer-kit.js';
import { planPress, savePress } from './ticks-file.js';
import { tint } from './tint.js';

/** @typedef {import('./deck-types.js').Context} Context */
/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('./shelf.js').Row} Row */

/**
 * @typedef {object} PhasesViewDeps
 * @property {() => Map<string, number>} planSent
 * @property {() => Map<string, string>} planTicked
 * @property {() => Row[]} rows
 * @property {(error: string | null) => void} setPressError
 * @property {(t: Theme, key: string, tabIndex: number, isLocked: boolean) => ReturnType<typeof import('./steer-kit.js').steerBox>} steerOf
 * @property {(key: string) => string} steerSent
 * @property {() => Map<string, import('gpui-base').InputState>} steers
 * @property {() => boolean} isReduced reduce motion is on in macOS
 * @property {() => Map<string, number>} tabAt
 * @property {ReturnType<typeof import('./ticks-file.js').createTurns>} turns
 */

/** @param {PhasesViewDeps} deps */
export function createPhasesView(deps) {
    const cutLine = createCutLines();
    /** the threads whose plan press is being written, so a second press waits for the first @type {Set<string>} */
    const planWriting = new Set();

    /**
     * the phases' header with «tick» and its steer box, as an ask's (rider 4d, his 18:09 shot): the box is the Tab stop
     * after orbit's, Enter ticks or unticks, no replay
     * @param {Theme} t @param {any} head @param {string} key `<sid>:plan`
     */
    function planHead(t, head, key) {
        const sid = key.slice(0, -':plan'.length);
        const row = deps.rows().find((r) => r.sid === sid);
        const plan = row?.phases.join('\n');
        const isMidturn = row?.activity?.state === 'working';
        const isTicked = deps.planTicked().get(sid) === plan;
        return head
            .flex()
            .items_center()
            .gap(6)
            .child(div().flex_1())
            .child(
                pressButton(t, {
                    id: `plan-tick-${sid}`,
                    label: pressLabel(
                        isTicked ? { phase: 'read', verdict: 'tick' } : null,
                        { isMidturn },
                    ).tick,
                    lockedTip: LOCKED_TIP,
                    midturn: isMidturn ? { isStill: deps.isReduced() } : null,
                    onClick: (cx) => cx.spawn((cx) => view.pressPlan(cx, key)),
                    size: 'plan',
                    tip: isTicked
                        ? 'queued for its next turn: click to take it back'
                        : isMidturn
                          ? 'tick: agree with the plan, it joins the running turn'
                          : 'tick: agree with the plan',
                    variant: 'primary',
                }),
            )
            .child(
                div()
                    .w(150)
                    .flex_none()
                    .flex()
                    .child(
                        deps.steerOf(
                            t,
                            key,
                            deps.tabAt().get(`steer-${key}`) ?? 0,
                            false,
                        ),
                    ),
            );
    }

    // the phases' tick (rider 4d): a press naming the whole plan into the thread's ticks file; a second press unticks
    /** @param {Context} cx @param {string} key `<sid>:plan` */
    async function pressPlan(cx, key) {
        const sid = key.slice(0, -':plan'.length);
        const s = deps.rows().find((r) => r.sid === sid);
        if (!s || planWriting.has(sid)) return;
        // a tick belongs to the plan it ticked: a new plan reads open again
        const plan = s.phases.join('\n');
        const was = deps.planTicked().get(sid);
        const isTick = was !== plan;
        if (isTick) deps.planTicked().set(sid, plan);
        else deps.planTicked().delete(sid);
        planWriting.add(sid);
        const at = Date.now();
        cx.notify();
        try {
            const made = await exec('mkdir', ['-p', TICKS]);
            if (made.code !== 0)
                throw new Error(
                    made.stderr.trim() || `mkdir exited ${made.code}`,
                );
            await deps.turns(() =>
                savePress(
                    { read: readTextFile, write: writeTextFile },
                    `${TICKS}/${sid}.jsonl`,
                    planPress(
                        s.phases,
                        isTick ? 'tick' : 'untick',
                        at,
                        deps.steerSent(key),
                    ),
                    s.taken,
                ),
            );
            if (isTick) deps.planSent().set(sid, at);
            else deps.planSent().delete(sid);
            deps.setPressError(null);
        } catch (err) {
            if (was === undefined) deps.planTicked().delete(sid);
            else deps.planTicked().set(sid, was);
            deps.setPressError(
                `phases not ticked: ${err instanceof Error ? err.message : err}`,
            );
        }
        planWriting.delete(sid);
        cx.notify();
    }

    /**
     * the phases shown: a group per thread under its name; past its height it scrolls on its own, so orbit above it
     * never vanishes
     * @param {Theme} t @param {import('./phases-shown.js').PhaseGroup[]} groups
     */
    function phasesBlock(t, groups) {
        const planKey = groups.length === 1 ? `${groups[0]?.sid}:plan` : null;
        // one thread's plan carries no name: antenna and the tabs already say which (dima, 19:26); several keep a name each
        const isOne = groups.length === 1;
        // T7's head: a 38 px row, the 🌗 at its 17 px (herdr draws an emoji a fifth larger) and «phases» at 16
        const head = h_flex()
            .h(38)
            .gap(8)
            .items_center()
            .child(
                div()
                    .flex_none()
                    .text_size(17 / 1.2)
                    .child('🌗'),
            )
            .child(
                div()
                    .text_size(16)
                    .font_semibold()
                    .text_color(t.foreground)
                    .child('phases'),
            );
        return (
            v_flex()
                .id('x-herdr-phases-list')
                .flex_none()
                .max_h(320)
                .overflow_y_scroll()
                // T7: a hairline over the block, 4 px above the head, 12 px round the rest, the rows 2 px apart
                .border_t_1()
                .border_color(tint(t.foreground, '1f'))
                .pt(4)
                .px(12)
                .pb(12)
                .gap(2)
                .child(
                    planKey && deps.steers().has(planKey)
                        ? view.planHead(t, head, planKey)
                        : head,
                )
                .children(
                    groups.map((g, i) =>
                        v_flex()
                            .gap(2)
                            .when(!isOne, (el) =>
                                el.child(
                                    line(t.foreground, SIZE.secondary)
                                        .font_semibold()
                                        .child(g.name),
                                ),
                            )
                            .children(
                                g.phases.map((phase, j) => {
                                    // the moon fills by nearness, the later lines dim (T7: the first two in the ink)
                                    const p = phaseParts(phase, j);
                                    const color = j > 1 ? t.dim : t.foreground;
                                    // one line, cut with «…» at the card's edge so the card never grows; the full line
                                    // shows on hover only while it is cut, measured again on every resize (rider 4e)
                                    return h_flex()
                                        .h(24)
                                        .gap(8)
                                        .items_center()
                                        .text_size(SIZE.secondary)
                                        .child(
                                            div()
                                                .flex_none()
                                                .text_size(SIZE.secondary / 1.2)
                                                .child(p.moon),
                                        )
                                        .when(Boolean(p.lead), (el) =>
                                            el.child(
                                                div()
                                                    .flex_none()
                                                    // one space's room to its words, as T7's «<b>tails:</b> …»
                                                    .mr(-4)
                                                    .font_semibold()
                                                    .text_color(color)
                                                    .child(p.lead),
                                            ),
                                        )
                                        .child(
                                            cutLine(
                                                `phase-${i}-${j}`,
                                                // a text view, so he can select a phase to copy or read aloud (F4, 18:51)
                                                prose(
                                                    `phase-text-${i}-${j}`,
                                                    p.text,
                                                    color,
                                                    SIZE.secondary,
                                                )
                                                    .whitespace_nowrap()
                                                    .overflow_hidden()
                                                    .text_ellipsis(),
                                                p.text,
                                                phase,
                                            )
                                                // one line tall whatever the text view does, so the card never grows
                                                .h(20),
                                        );
                                }),
                            ),
                    ),
                )
        );
    }

    const view = { phasesBlock, planHead, pressPlan };
    return view;
}
