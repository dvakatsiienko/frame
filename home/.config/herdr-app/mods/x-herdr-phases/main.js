// x-herdr-phases: the plan of the thread focused in antenna under orbit, every plan when the focus is on no known thread,
// ticked here into each thread's ticks file; once the deck's own phases, a block of its own since FRM-709. MODULES.md
// names the module that owns each part.

import { readdir } from 'fs/promises';
import { InputState, v_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import {
    agents,
    appHome,
    layout,
    props,
    readTextFile,
    run,
    setShared,
    shared,
    theme,
    watchFolder,
} from 'herdr';

import { loadEmoji } from './emoji.js';
import { keep, kept } from './kept-store.js';
import { createKeyPress } from './keypress.js';
import { carryDeckValues } from './legacy.js';
import { SIZE } from './look.js';
import { PIDS_KEY, focusedOf, inReadOrder } from './orbit-order.js';
import { phasesShown } from './phases-shown.js';
import { phasesResize } from './phases-size.js';
import { createPhasesView } from './phases-view.js';
import { readReducedMotion } from './reduced-motion.js';
import { SESSIONS, STATES, sessions, states } from './shelf.js';
import {
    STEER_BACK,
    STEER_CMD_ENTER,
    STEER_ENTER,
    STEER_TAB,
    steerBox,
} from './steer-kit.js';
import { createTabMember } from './tab-loop.js';
import { THREADS_BEAT_MS } from './thread-facts.js';
import { ORDER_KEY } from './thread-keys.js';
import { createTurns } from './ticks-file.js';
import { sans } from './ui-type.js';

/** @typedef {import('./deck-types.js').Context} Context */
/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('./shelf.js').Row} Row */

// the plan's steer boxes' key context, this mod's alone: no other mod binds keys in it
const STEER_CONTEXT = 'XPhasesSteer';

// the deck's plan drafts already carried into this mod's store, each one once ever
const DRAFTS_CARRIED = 'legacy:plan-drafts-carried';

/** a plan's steer box: one per thread with phases, by `<sid>:plan` @param {string} key */
const isPlanKey = (key) => key.endsWith(':plan');

export default class Phases extends View {
    /** @type {Row[]} */
    rows = [];
    /** a steer box per thread with phases, made when a read finds its plan @type {Map<string, InputState>} */
    steers = new Map();
    /** each thread's plan ticked here, by sid, the plan's text as ticked, until slice E wires the stash's read @type {Map<string, string>} */
    planTicked = new Map();
    /** each thread's plan tick written and not read yet, by sid, the press's time @type {Map<string, number>} */
    planSent = new Map();
    /** @type {string | null} */
    pressError = null;
    /** @type {string | null} */
    steerFocus = null;
    /** the steer box's Tab place @type {Map<string, number>} */
    tabAt = new Map();
    // the ticks files, one write at a time
    turns = createTurns();
    // Enter in the steer box, one press at a time: a held key's repeats act once
    steerKeys = createKeyPress();
    /** phases' seat in the Tab loop: the layout places it, right after orbit's in `itrout` */
    tab = createTabMember('x-herdr-phases', { layout, setShared, shared });
    // reads one at a time in effect: a read that answers after a later one changes nothing
    reads = 0;
    // no read before his drafts are carried over
    isCarried = false;
    // the block's own height and what it draws, both measured
    blockPx = 0;
    contentPx = 0;
    /** the layout node phases sizes, the block's `props.block` */
    block = 'phases';
    /** reduce motion is on in macOS: still until it is read */
    isReduced = true;
    view = createPhasesView({
        isReduced: () => this.isReduced,
        planSent: () => this.planSent,
        planTicked: () => this.planTicked,
        rows: () => this.rows,
        setPressError: (error) => {
            this.pressError = error;
        },
        steerOf: (t, key, tabIndex, isLocked) =>
            this.steerOf(t, key, tabIndex, isLocked),
        steerSent: (key) => this.steers.get(key)?.value().trim() ?? '',
        steers: () => this.steers,
        tabAt: () => this.tabAt,
        turns: (write) => this.turns(write),
    });

    /** @param {unknown} _props @param {Context} cx */
    init(_props, cx) {
        cx.timer.after(0, (later) => loadEmoji().then(() => later.notify()));
        this.block = props()?.block ?? 'phases';
        cx.bind_keys([
            {
                action: STEER_ENTER,
                context: `${STEER_CONTEXT} > Input`,
                keystroke: 'enter',
            },
            {
                action: STEER_CMD_ENTER,
                context: `${STEER_CONTEXT} > Input`,
                keystroke: 'cmd-enter',
            },
            {
                action: STEER_TAB,
                context: `${STEER_CONTEXT} > Input`,
                keystroke: 'tab',
            },
            {
                action: STEER_BACK,
                context: `${STEER_CONTEXT} > Input`,
                keystroke: 'shift-tab',
            },
        ]);
        cx.timer.every(THREADS_BEAT_MS, (cx) => this.reload(cx));
        // never in init itself: what init queues runs inside another mod's next call, under its store (the mods'
        // hazards); his plan drafts the deck kept come over once ever, before the first read makes a box: the deck's
        // store keeps them for good, so a draft sent and cleared here would come back at every load
        cx.timer.after(0, (cx) => {
            cx.spawn(async (cx) => {
                this.isReduced = await readReducedMotion();
                cx.notify();
            });
            cx.spawn(async (cx) => {
                await carryDeckValues(
                    (key) => key.startsWith('steer:') && isPlanKey(key),
                    localStorage,
                    { appHome, readTextFile, readdir },
                    DRAFTS_CARRIED,
                ).catch(() => []);
                this.isCarried = true;
                this.reload(cx);
            });
            for (const folder of [SESSIONS, STATES])
                cx.spawn(async (cx) => {
                    for (;;) {
                        await watchFolder(folder).catch(
                            () =>
                                /** @type {Promise<string[]>} */ (
                                    new Promise((done) =>
                                        cx.timer.after(5000, () => done([])),
                                    )
                                ),
                        );
                        this.reload(cx);
                    }
                });
        });
    }

    /** @param {Context} cx */
    reload(cx) {
        // a read before the carry ends would make a box empty, and the carried draft would not show until the next load
        if (!this.isCarried) return;
        cx.spawn(async (cx) => {
            const mine = ++this.reads;
            await this.read(() => mine === this.reads);
            cx.notify();
        });
    }

    /**
     * one read of the shelf: the threads and their plans; a read that failed knows of no plan that left, so what is kept
     * for one stays
     * @param {() => boolean} isCurrent
     */
    async read(isCurrent) {
        const shelf = await states();
        const listed = await sessions(shelf, this.rows);
        if (!isCurrent() || !listed) return;
        this.rows = inReadOrder(listed);
        // a thread whose state file was not read has no plan known to have left
        const isUnread = (/** @type {string} */ sid) =>
            shelf?.unread.has(sid) ?? true;
        for (const key of this.steers.keys()) {
            const sid = key.slice(0, -':plan'.length);
            if (isUnread(sid)) continue;
            // the box lives while its thread has phases; his steer stays, stored and shown, until then
            if (!this.rows.find((r) => r.sid === sid)?.phases.length) {
                this.steers.delete(key);
                keep(localStorage, `steer:${key}`, '');
            }
        }
        // a plan press the thread has read reached it: the box empties and «tick» comes back, as an ask's does (19:19)
        for (const [sid, at] of this.planSent) {
            const s = this.rows.find((r) => r.sid === sid);
            if (s && s.taken < at) continue;
            this.planSent.delete(sid);
            this.planTicked.delete(sid);
            this.steers.get(`${sid}:plan`)?.set_value('');
            keep(localStorage, `steer:${sid}:plan`, '');
        }
        for (const s of this.rows)
            if (s.phases.length && !this.steers.has(`${s.sid}:plan`))
                this.makeSteerBox(`${s.sid}:plan`);
    }

    /** @param {string} key */
    makeSteerBox(key) {
        try {
            const box = InputState.new({
                placeholder: 'steer…',
                value: kept(localStorage, `steer:${key}`) ?? '',
            });
            box.on('change', () =>
                keep(localStorage, `steer:${key}`, box.value()),
            );
            // Enter is the box's own action (STEER_ENTER), never its submit; focus leaving ends a press
            box.on('blur', (_e, cx) => {
                this.steerKeys.blurred();
                if (this.steerFocus === key) this.steerFocus = null;
                this.tab.left(`steer-${key}`, (run) => cx.timer.after(0, run));
                cx.notify();
            });
            box.on('focus', (_e, cx) => {
                this.steerFocus = key;
                this.tab.held(`steer-${key}`);
                cx.notify();
            });
            this.steers.set(key, box);
        } catch (err) {
            this.pressError = `steer box not made: ${err instanceof Error ? err.message : err}`;
        }
    }

    /** the plan's steer box, its keys wired here @param {Theme} t @param {string} key @param {number} tabIndex @param {boolean} isLocked */
    steerOf(t, key, tabIndex, isLocked) {
        return steerBox(t, {
            box: /** @type {InputState} */ (this.steers.get(key)),
            // T7's phases steer box is 26 px, orbit's 28
            height: 26,
            id: `steer-${key}`,
            isFocused: this.steerFocus === key,
            isLocked,
            keyContext: STEER_CONTEXT,
            // Enter ticks or unticks the plan; it has no replay, so ⌘Enter does nothing
            onEnter: (cx, { isPush }) => {
                if (isPush || this.steerKeys.pressed() === 'repeat') return;
                cx.spawn((cx) => this.view.pressPlan(cx, key));
            },
            onEnterUp: () => this.steerKeys.released(),
            onModifiers: (isCmd) => {
                if (!isCmd) this.steerKeys.modifiersReleased();
            },
            onTab: (isBack) => this.tab.ask(`steer-${key}`, isBack),
            tabIndex,
        });
    }

    fit() {
        const px = phasesResize({
            blockPx: this.blockPx,
            contentPx: this.contentPx,
            isEmpty: this.contentPx < 1,
        });
        if (px !== null) run('layout.resize', { id: this.block, px });
    }

    /** @param {Context} cx */
    render(cx) {
        const t = /** @type {Theme} */ (theme());
        const groups = phasesShown(this.rows, {
            focusedPid: focusedOf(agents(), shared(PIDS_KEY)).pid,
            order: /** @type {number[] | null} */ (shared(ORDER_KEY)),
        });
        // the steer box is phases' one Tab stop, for one thread's plan only (rider 4d); the layout puts it after orbit's
        const planKey = groups.length === 1 ? `${groups[0]?.sid}:plan` : null;
        const stops =
            planKey && this.steers.has(planKey) ? [`steer-${planKey}`] : [];
        this.tabAt = new Map(stops.map((stop) => [stop, 1]));
        const to = this.tab.draw(stops, (run) => cx.timer.after(0, run));
        const box = to && this.steers.get(to.slice('steer-'.length));
        if (box) cx.timer.after(0, () => box.focus());
        return (
            v_flex()
                .id('x-herdr-phases')
                .font_family(sans())
                .size_full()
                // inside the column's 1 px white edge and 12 px corner (T7): a square ground would poke past the curve
                .rounded_b(11)
                .bg(t.chrome)
                .on_size_change((size) => {
                    this.blockPx = size.height;
                    this.fit();
                })
                .child(
                    v_flex()
                        .id('x-herdr-phases-content')
                        .w_full()
                        .on_size_change((size) => {
                            this.contentPx = size.height;
                            this.fit();
                        })
                        // a plan press can fail with no plan left to draw it on, so its error draws above the plan
                        .when(Boolean(this.pressError), (el) =>
                            el.child(
                                div()
                                    .px(12)
                                    .pt(8)
                                    .text_size(SIZE.secondary)
                                    .text_color(t.blocked)
                                    .child(`⚠️ ${this.pressError}`),
                            ),
                        )
                        .when(groups.length > 0, (el) =>
                            el.child(this.view.phasesBlock(t, groups)),
                        ),
                )
        );
    }
}
