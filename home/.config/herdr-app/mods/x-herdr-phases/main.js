// x-herdr-phases: the plan of the thread focused in antenna under orbit, every plan when the focus is on no known thread,
// ticked here into each thread's ticks file; once the deck's own phases, a block of its own since FRM-709. MODULES.md
// names the module that owns each part.

import { readdir } from 'fs/promises';
import { v_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import {
    agents,
    appHome,
    exec,
    layout,
    props,
    readTextFile,
    run,
    setShared,
    shared,
    theme,
    watchFolder,
    writeTextFile,
} from 'herdr';

import { loadEmoji } from './emoji.js';
import { leftKeys } from './left-keys.js';
import { carryDeckValues } from './legacy.js';
import { SIZE } from './look.js';
import {
    PIDS_KEY,
    focusedOf,
    inReadOrder,
    isRowMidturn,
} from './orbit-order.js';
import { phasesShown } from './phases-shown.js';
import { phasesResize } from './phases-size.js';
import { createPhasesView } from './phases-view.js';
import { createPlanPresses } from './plan-press.js';
import { readReducedMotion } from './reduced-motion.js';
import { SESSIONS, STATES, TICKS, sessions, states } from './shelf.js';
import { createSteerBoxes } from './steer-kit.js';
import { createTabMember } from './tab-loop.js';
import { THREADS_BEAT_MS } from './thread-facts.js';
import { ORDER_KEY } from './thread-keys.js';
import { withPending } from './ticks-file.js';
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
    /** @type {string | null} */
    pressError = null;
    /** the steer box's Tab place @type {Map<string, number>} */
    tabAt = new Map();
    planPresses = createPlanPresses({
        boxOf: (sid) => this.steers.get(`${sid}:plan`),
        dir: TICKS,
        io: { read: readTextFile, write: writeTextFile },
        makeDir: async () => {
            const made = await exec('mkdir', ['-p', TICKS]);
            if (made.code !== 0)
                throw new Error(
                    made.stderr.trim() || `mkdir exited ${made.code}`,
                );
        },
        setError: (error) => {
            this.pressError = error;
        },
        setSteer: (sid, text) => this.steers.setWords(`${sid}:plan`, text),
        store: localStorage,
    });
    /** phases' seat in the Tab loop: the layout places it, right after orbit's in `itrout` */
    tab = createTabMember('x-herdr-phases', { layout, setShared, shared });
    /** a steer box per thread with phases, made when a read finds its plan */
    steers = createSteerBoxes({
        context: STEER_CONTEXT,
        // T7's phases steer box is 26 px, orbit's 28
        height: 26,
        // Enter ticks or unticks the plan; it wakes nobody, so ⌘Enter does nothing
        onEnter: (cx, key, { isPush }) => {
            if (!isPush) cx.spawn((cx) => this.view.pressPlan(cx, key));
        },
        placeholder: 'steer…',
        setError: (error) => {
            this.pressError = error;
        },
        store: localStorage,
        tab: this.tab,
    });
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
        isMidturn: (s) => isRowMidturn(s, agents(), shared(PIDS_KEY)),
        isReduced: () => this.isReduced,
        press: (cx, s) => this.planPresses.press(cx, s),
        recordOf: (s) => this.planPresses.recordOf(s),
        rows: () => this.rows,
        steerOf: (t, key, tabIndex, isLocked) =>
            this.steers.draw(t, key, { isLocked, tabIndex }),
        steers: () => this.steers,
        tabAt: () => this.tabAt,
    });

    /** @param {unknown} _props @param {Context} cx */
    init(_props, cx) {
        cx.timer.after(0, (later) => loadEmoji().then(() => later.notify()));
        this.block = props()?.block ?? 'phases';
        this.steers.bindKeys(cx);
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
        if (!listed) return;
        const rows = await withPending(listed, (sid) =>
            readTextFile(`${TICKS}/${sid}.jsonl`).catch(
                () => /** @type {string | null} */ (null),
            ),
        );
        if (!isCurrent()) return;
        this.rows = inReadOrder(rows);
        // the box lives while its thread has phases; his steer stays, stored and shown, until then
        for (const key of leftKeys(
            localStorage,
            this.rows,
            Date.now(),
            this.steers.keys(),
        )) {
            if (!key.endsWith(':plan')) continue;
            this.steers.drop(key);
            this.planPresses.left(key.slice(0, -':plan'.length));
        }
        for (const s of this.rows)
            if (s.phases.length) this.steers.make(`${s.sid}:plan`);
        this.planPresses.shelfRead(this.rows);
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
            planKey && this.steers.has(planKey)
                ? [this.steers.stopOf(planKey)]
                : [];
        this.tabAt = new Map(stops.map((stop) => [stop, 1]));
        const to = this.tab.draw(stops, (run) => cx.timer.after(0, run));
        this.steers.focusStop(to, cx);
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
