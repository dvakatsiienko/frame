// x-herdr-orbit: the live sessions from Claude Code's registry with what each waits on, the open orbit asks
// x-mod-stash keeps on disk, ticked here into each session's ticks file; glide and phases are mods of their own,
// x-herdr-glide and x-herdr-phases. MODULES.md names the module that owns each part.

import { readdir, unlink } from 'fs/promises';
import { InputState, h_flex, v_flex } from 'gpui-base';
import { View, div, svg } from 'gpui-kit';
import {
    agents,
    appHome,
    exec,
    home,
    layout,
    nextCommand,
    props,
    readTextFile,
    setShared,
    shared,
    theme,
    watchFolder,
    writeTextFile,
} from 'herdr';

import { readClipboard } from './attach-files.js';
import { attachRow } from './attach-row.js';
import {
    PRESS_DIR,
    PRESS_FILE,
    pressLine,
    withBandPress,
} from './band-press.js';
import { createCardFiles } from './card-files.js';
import { CHAT_SHOWN, DECK_TOGGLED, chatShownOf } from './chat-asks.js';
import {
    hoverKept,
    isChatShown,
    isDeckShown,
    openThreadPid,
    takeCommands,
    tickAsker,
} from './deck-commands.js';
import { keep, kept } from './kept-store.js';
import { createCmdEnter, createKeyPress } from './keypress.js';
import {
    LEGACY_DECK_OWN_STORE,
    LEGACY_PASTED_DIR,
    carryDeckValues,
} from './legacy.js';
import { SIZE, clockOf, panelHeader } from './look.js';
import { audioAppOf } from './open-path.js';
import {
    createSerial,
    freshHotAsk,
    isOrbitKey,
    orbitPinIn,
    roundsKept,
    settingRowsIn,
    steerKeyAct,
    tickAll,
    tickAllTakes,
} from './orbit.js';
import { CARD_DEFAULTS, cardLooks } from './orbit-cards.js';
import { PIDS_KEY, focusedOf, inReadOrder } from './orbit-order.js';
import { createOrbitView } from './orbit-view.js';
import { isPictureName } from './pictures.js';
import { SENT_MS, next, pressState, untickDoor } from './press.js';
import {
    SESSIONS,
    SETTINGS,
    SETTINGS_DIR,
    STATES,
    TICKS,
    USAGE,
    json,
    onShelfWrite,
    sessions,
    states,
} from './shelf.js';
import { createSteerFiles } from './steer-files.js';
import {
    STEER_BACK,
    STEER_CMD_ENTER,
    STEER_COPY,
    STEER_ENTER,
    STEER_TAB,
    steerBox,
} from './steer-kit.js';
import { createTabMember } from './tab-loop.js';
import {
    HOT_ASK,
    THREADS_BEAT_MS,
    THREADS_KEY,
    nextThreads,
    threadFacts,
} from './thread-facts.js';
import {
    createTurns,
    dropPress,
    pressOf,
    savePress,
    withPending,
} from './ticks-file.js';
import { isFirstAsk, leapStepAt } from './trout-leap.js';
import { sans } from './ui-type.js';

/** @typedef {import('./deck-types.js').Context} Context */
/** @typedef {import('./deck-types.js').AsyncContext} AsyncContext */
/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('./session-state.js').Ask} Ask */
/** @typedef {import('./shelf.js').Row} Row */

// orbit's steer boxes' key context, this mod's alone: no other mod binds keys in it
const STEER_CONTEXT = 'XDeckSteer';

// how long a key that did nothing says why under its steer box
const KEY_NOTE_MS = 3000;
// a picture pasted into a steer box is saved here, under the app dir, and sent by its path
const PASTED_DIR = 'data/x-herdr-orbit/pasted';

// the deck's drafts already carried into this mod's store, each one once ever
const DRAFTS_CARRIED = 'legacy:orbit-drafts-carried';

/** a picture he pasted is our copy, here or in the deck's old folder: it goes when its steer lets it go; a file from elsewhere is his @param {string[]} paths */
function forgetPasted(paths) {
    const ours = [PASTED_DIR, LEGACY_PASTED_DIR].map(
        (dir) => `${appHome()}/${dir}/`,
    );
    for (const path of paths)
        if (ours.some((dir) => path.startsWith(dir)))
            unlink(path).catch(() => {});
}
// how long a press given up by time says so: long enough to be seen when he looks back at the board
const GIVEN_UP_NOTE_MS = 30 * 1000;
// the trout's picture is drawn at 272 × 194 (T7), the leap's steps in its 280 × 200 units
const LEAP_SCALE = 272 / 280;

/**
 * one step of the trout's leap, in the rest picture's place: the still waves, the trout moved and cut at the waterline,
 * the rings it leaves; ink at half, as the rest picture
 * @param {Theme} t @param {import('./trout-leap.js').LeapStep | null} step
 */
function leapView(t, step) {
    const [, left, top, picture, cutAt, rings] = step ?? [
        0,
        0,
        0,
        'level',
        160,
        [],
    ];
    const at = (/** @type {number} */ n) => n * LEAP_SCALE;
    return div()
        .relative()
        .ml(-136)
        .w(272)
        .h(194)
        .flex_none()
        .text_color(t.foreground)
        .opacity(0.5)
        .child(svg('mods/x-herdr-orbit/leap-scene.svg').absolute().size_full())
        .when(picture !== null, (el) =>
            el.child(
                div()
                    .absolute()
                    .left(0)
                    .top(0)
                    .w(272)
                    .h(at(cutAt))
                    .overflow_hidden()
                    .child(
                        svg(`mods/x-herdr-orbit/leap-${picture}.svg`)
                            .absolute()
                            .left(at(left))
                            .top(at(top))
                            .w(272)
                            .h(194),
                    ),
            ),
        )
        .children(
            rings.map(([cx, cy, w, h, fade]) =>
                svg('mods/x-herdr-orbit/leap-ring.svg')
                    .absolute()
                    .left(at(cx - w / 2))
                    .top(at(cy - h / 2))
                    .w(at(w))
                    .h(at(h))
                    .opacity(fade),
            ),
        );
}

/**
 * a press that never reached its thread, in T11's words («could not reach 🔧 herdr codie: its thread is closed»), never
 * the raw error
 * @param {string} name @param {unknown} err
 */
export function notSent(name, err) {
    const said = err instanceof Error ? err.message : String(err);
    const why = /permission denied|read-only/i.test(said)
        ? 'its tick file is locked'
        : /no space/i.test(said)
          ? 'the disk is full'
          : 'its tick file could not be written';
    return `could not reach ${name}: ${why}`;
}

export default class Deck extends View {
    /** the asker under the pointer, which ⌘⇧K ticks first @type {{ at: number, sid: string } | null} */
    hover = null;
    // the ticks files, one write at a time
    turns = createTurns();
    // his presses, one record per ask by `sid:id` (press.js); an in-flight press owns the timer that gives it up
    /** @type {Map<string, import('./press.js').PressRecord>} */
    presses = new Map();
    /** @type {Map<string, import('gpui-kit').Task>} */
    pressTimers = new Map();
    // reloads one at a time, the newest last: an older read never puts a gone ask back
    reloads = createSerial(Date.now);
    // no read before the deck's drafts are carried: a box made empty would hide its draft until the next load
    isCarried = false;
    // the trout leaps once as orbit gets its first ask (T10, dima's 16:31 tick): the count it last read, null before the
    // first read so a load with asks plays nothing; the leap's start
    /** @type {number | null} */
    asksBefore = null;
    /** @type {number | null} */
    leapAt = null;
    // Enter in every steer box, one press at a time: a held key's repeats act once
    steerKeys = createKeyPress();
    steerCmdKeys = createCmdEnter();
    /** each steer box's Tab place, and the one holding the keyboard @type {Map<string, number>} */
    tabAt = new Map();
    /** orbit's steer stops this draw, published by the render @type {string[]} */
    orbitStops = [];
    steerFocus = /** @type {string | null} */ (null);
    /** the app a card's audio file opens in @type {string | null} */
    audioApp = audioAppOf(null);
    /** the files each ask names, previewed or listed in its card (FRM-676) */
    files = createCardFiles({ audioApp: () => this.audioApp });
    // the files each steer box carries, sent as their paths with its steer (FRM-676 slice B)
    steerFiles = createSteerFiles(localStorage, forgetPasted);
    /** the deck's seat in the Tab loop: its drawn steer boxes */
    tab = createTabMember('x-herdr-orbit', { layout, setShared, shared });
    orbitView = createOrbitView({
        addSteerFiles: (cx, key, paths) => this.addSteerFiles(cx, key, paths),
        cards: () => this.cards,
        chipsOf: (t, key, isLocked) => this.chipsOf(t, key, isLocked),
        files: () => this.files,
        hoverSid: () => this.hover?.sid ?? null,
        keyNotes: () => this.keyNotes,
        pin: () => this.pin,
        press: (cx, s, ask, verdict) => this.press(cx, s, ask, verdict),
        pressAll: (cx, s) => this.pressAll(cx, s),
        pressStateOf: (s, id) => this.pressStateOf(s, id),
        presses: () => this.presses,
        rows: () => this.rows,
        setHoverSid: (sid) => {
            this.hover = sid ? { at: Date.now(), sid } : null;
        },
        setOrbitStops: (stops) => {
            this.orbitStops = stops;
        },
        setTabAt: (tabAt) => {
            this.tabAt = tabAt;
        },
        steerOf: (t, key, tabIndex, isLocked) =>
            this.steerOf(t, key, tabIndex, isLocked),
        steers: () => this.steers,
        tabAt: () => this.tabAt,
        unpress: (cx, s, ask) => this.unpress(cx, s, ask),
        updated: () => this.updated,
    });
    /** @param {unknown} _props @param {Context} cx */
    init(_props, cx) {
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
            {
                action: STEER_COPY,
                context: `${STEER_CONTEXT} > Input`,
                keystroke: 'cmd-shift-c',
            },
        ]);
        // the thread strip is gone (dima, 20:12: «it eats UI»), its block hidden; a `view: seat` copy herdr still keeps
        // alive draws nothing and reads nothing, so it never runs a second deck. «seat» is the layout's own value in
        // layouts/itrout.json: renaming it means a layout edit, never done while a thread holds focus. a `view: glide`
        // copy, left by a layout not yet moved to x-herdr-glide, draws nothing the same way, never a second deck
        this.isBlank = props()?.view === 'seat' || props()?.view === 'glide';
        if (this.isBlank) return;
        /** @type {Row[]} */
        this.rows = [];
        /** @type {Set<string>} */
        this.open = new Set();
        // a steer box per open ask, made when a read finds the ask: an InputState is never made while drawing
        /** @type {Map<string, import('gpui-base').InputState>} */
        this.steers = new Map();
        /** the asks clio updated since he last pressed them (FRM-620): their steer cleared, 🆕 on them */
        this.updated = /** @type {Set<string> | null} */ (null);
        /** a key in a steer box that did nothing, and why, by ask key @type {Map<string, { text: string, until: number }>} */
        this.keyNotes = new Map();
        // ⌘⇧K reaches this copy alone: a `view` copy returned above and never waits on a command
        cx.spawn((cx) =>
            takeCommands(nextCommand, { tickall: () => this.tickShown(cx) }),
        );
        // antenna's 🔥 asks land here; one made before this load never fires
        /** @type {number} */
        this.hotAskSeen =
            /** @type {{ at?: number } | null} */ (shared(HOT_ASK))?.at ?? 0;
        /** @type {string | null} */
        this.pressError = null;
        /** @type {string | null} */
        this.pressNote = null;
        /** @type {number | null} */
        this.week = null;
        /** @type {import('./orbit-order.js').OrbitPin} */
        this.pin = 'top';
        /** @type {import('./orbit-cards.js').CardLooks} */
        this.cards = CARD_DEFAULTS;
        cx.timer.every(THREADS_BEAT_MS, (cx) => this.reload(cx));
        // never in init itself: herdr runs what init queued inside the next call, another mod's, whose store and owner the
        // first read would then take for its steer boxes (kept.test.ts); a timer's call is this copy's own
        cx.timer.after(0, (cx) => {
            // his drafts and rounds the deck kept come over once ever: the deck's store keeps them for good, so a draft
            // sent and cleared here would come back at every load; only from the deck's own block's store, never from
            // a copy's stale one (the glide copy's, last written 30 Nov, holds old drafts)
            cx.spawn(async (cx) => {
                await carryDeckValues(
                    isOrbitKey,
                    localStorage,
                    { appHome, readTextFile, readdir },
                    DRAFTS_CARRIED,
                    LEGACY_DECK_OWN_STORE,
                ).catch(() => []);
                this.isCarried = true;
                this.reload(cx);
            });
            onShelfWrite(cx, USAGE, (cx) => this.reload(cx));
            // the press folder too: a 🔥 pressed on the band above a chat draws on its row at once
            for (const folder of [
                SESSIONS,
                STATES,
                `${home()}/${PRESS_DIR}`,
                SETTINGS_DIR,
            ]) {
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
            }
        });
    }

    /** @param {Context} cx */
    reload(cx) {
        if (!this.isCarried) return;
        cx.spawn(async (cx) => {
            await this.reloads(
                (isCurrent) => this.read(isCurrent),
                (ms, fire) => cx.timer.after(ms, () => fire()),
            );
            // drawn once the chain holds the read's end: settled, failed or let go as stalled
            cx.notify();
            const asks = this.rows.reduce((n, s) => n + s.asks.length, 0);
            // counted before the leap's await, so a reload that overlaps it sees the ask as old and leaps no second time
            const isFirst = isFirstAsk(this.asksBefore, asks);
            this.asksBefore = asks;
            if (isFirst) await this.leap(cx);
            if (await this.files.look(this.rows ?? [], this.steeredPaths()))
                cx.notify();
        });
    }

    /** the trout's leap, a frame each 20 ms until its last step @param {AsyncContext} cx */
    async leap(cx) {
        const motion = await exec('defaults', [
            'read',
            'com.apple.universalaccess',
            'reduceMotion',
        ]).catch(() => null);
        // macOS's reduced motion plays none; no key is off
        if (motion?.code === 0 && motion.stdout.trim() === '1') return;
        const at = Date.now();
        this.leapAt = at;
        const frame = (/** @type {Context} */ later) => {
            if (this.leapAt !== at) return;
            if (leapStepAt(Date.now() - at) === null) this.leapAt = null;
            else later.timer.after(20, frame);
            later.notify();
        };
        cx.timer.after(0, frame);
    }

    /** the steer as it leaves: his words, then each file's path on its own line @param {string} key */
    steerSent(key) {
        return this.steerFiles.joined(key, this.steers.get(key)?.value() ?? '');
    }

    /** every file the steer boxes carry, so a picture's thumb is made @returns {string[]} */
    steeredPaths() {
        return [...this.steers.keys()].flatMap((k) => this.steerFiles.of(k));
    }

    /** dropped or pasted files join a steer box, a picture's thumb drawn once made: whether they joined @param {Context} cx @param {string} key @param {string[]} paths */
    addSteerFiles(cx, key, paths) {
        // a ticked ask's press is written: a file added now would draw and never ride it, so it is refused and said
        const [sid, id] = key.split(':');
        const s = this.rows.find((r) => r.sid === sid);
        if (s && this.pressStateOf(s, id ?? '') !== 'open') {
            this.keyNotes.set(key, {
                text: 'already sent: take the tick back to add a file',
                until: Date.now() + KEY_NOTE_MS,
            });
            cx.notify();
            cx.timer.after(KEY_NOTE_MS + 1, (later) => later.notify());
            return false;
        }
        if (!this.steerFiles.add(key, paths)) return false;
        cx.notify();
        cx.spawn(async (cx) => {
            if (await this.files.look(this.rows ?? [], this.steeredPaths()))
                cx.notify();
        });
        return true;
    }

    /** a paste with no text: the clipboard's image saved as a png, or files copied in Finder @param {Context} cx @param {string} key */
    pasteSteer(cx, key) {
        cx.spawn(async (cx) => {
            const read = await readClipboard(PASTED_DIR);
            const paths = !read
                ? []
                : 'paths' in read
                  ? read.paths
                  : [`${appHome()}/${read.rel}`];
            // the ask may have left or been delivered while the clipboard was read
            const [sid, id] = key.split(':');
            const s = this.rows.find((r) => r.sid === sid);
            const pasted = read && 'rel' in read ? paths : [];
            if (
                !this.steers.has(key) ||
                !s ||
                this.pressStateOf(s, id ?? '') === 'locked'
            )
                return forgetPasted(pasted);
            if (paths.length) {
                if (!this.addSteerFiles(cx, key, paths)) forgetPasted(pasted);
                return;
            }
            this.keyNotes.set(key, {
                text: 'no picture or file on the clipboard',
                until: Date.now() + KEY_NOTE_MS,
            });
            cx.notify();
            cx.timer.after(KEY_NOTE_MS + 1, (later) => later.notify());
        });
    }

    /** the files a steer box carries, drawn as the quill's are (attach-row.js); none while it carries none @param {Theme} t @param {string} key @param {boolean} isLocked */
    chipsOf(t, key, isLocked) {
        const files = this.steerFiles.of(key);
        if (!files.length) return [];
        const pictures = files.filter(isPictureName);
        return [
            attachRow(t, {
                files: files.map((path) => ({
                    isPicture: isPictureName(path),
                    path,
                    preview: this.files.previewOf(path),
                })),
                id: `chips-${key}`,
                isLocked,
                onOpen: (path) => this.files.openPicture(pictures, path),
                onRemove: (path, cx) => {
                    this.steerFiles.remove(key, path);
                    cx.notify();
                },
            }),
        ];
    }

    /**
     * one read of the shelf, whole: the rows draw only with their presses read; a read the chain let go as stalled
     * changes nothing when it answers late
     * @param {() => boolean} isCurrent
     */
    async read(isCurrent) {
        const shelf = await states();
        const usage = await json(USAGE);
        // a read in the middle of a write parses to nothing: the number stays, the write's end is read next
        const week = usage
            ? (usage.rate_limits?.seven_day?.used_percentage ?? null)
            : this.week;
        const listed = await sessions(shelf, this.rows);
        // a stale list keeps its rows, their presses read again all the same
        const rows = await withPending(listed ?? this.rows, (sid) =>
            readTextFile(`${TICKS}/${sid}.jsonl`).catch(
                () => /** @type {string | null} */ (null),
            ),
        );
        const settings = await readTextFile(SETTINGS).catch(() => null);
        if (!isCurrent()) return;
        this.pin = orbitPinIn(settings);
        this.cards = cardLooks(settingRowsIn(settings));
        this.audioApp = audioAppOf(settingRowsIn(settings));
        this.week = week;
        this.isStale = listed === null;
        this.rows = listed ? inReadOrder(rows) : rows;
        const next = nextThreads(
            /** @type {any} */ (shared(THREADS_KEY)),
            threadFacts(this.rows, this.week),
            Date.now(),
        );
        if (next) setShared(THREADS_KEY, next);
        /** @param {string} key */
        const askOf = (key) => {
            const [sid, id] = key.split(':');
            return this.rows
                .find((s) => s.sid === sid)
                ?.asks.find((a) => a.id === id);
        };
        // a thread whose state file was not read has no ask known to have left: what is kept for one stays
        const isUnread = (/** @type {string} */ key) =>
            shelf?.unread.has(key.split(':')[0] ?? '') ?? true;
        // every ask's press record hears this read; a record whose ask left goes
        const seen = new Set();
        for (const s of this.rows)
            for (const ask of s.asks) {
                const key = `${s.sid}:${ask.id}`;
                seen.add(key);
                this.pressStep(key, {
                    isGone: false,
                    isLocked: ask.isLocked,
                    mark: ask.mark,
                    pending: s.pending.get(ask.id ?? ''),
                    type: 'shelfRead',
                });
            }
        for (const key of [...this.presses.keys()])
            if (!seen.has(key) && !isUnread(key))
                this.pressStep(key, {
                    isGone: true,
                    isLocked: false,
                    mark: null,
                    pending: null,
                    type: 'shelfRead',
                });
        // a read that failed knows of no ask that left: what is kept for one stays
        if (!listed) return;
        for (const key of this.steers.keys()) {
            if (isUnread(key)) continue;
            const s = this.rows.find((r) => r.sid === key.split(':')[0]);
            // his steer stays, stored and shown, until the ask leaves (dima, 21:03)
            if (!s || !askOf(key)) {
                this.steers.delete(key);
                this.steerFiles.clear(key);
                keep(localStorage, `steer:${key}`, '');
            }
        }
        const rounds = roundsKept(
            localStorage,
            this.updated ?? null,
            this.rows,
            isUnread,
        );
        this.updated = rounds.updated;
        for (const key of rounds.cleared) {
            this.steers.get(key)?.set_value('');
            this.steerFiles.clear(key);
        }
        for (const s of this.rows) {
            for (const ask of s.asks) {
                const key = `${s.sid}:${ask.id}`;
                if (ask.id && !this.steers.has(key))
                    // herdr documents InputState.new for init or a handler; a refusal here costs the box, never
                    // the reload that redraws the whole deck
                    this.makeSteerBox(key);
            }
        }
        this.steerFiles.sweep(
            new Set(
                this.rows.flatMap((r) => r.asks.map((a) => `${r.sid}:${a.id}`)),
            ),
            new Set(
                this.rows.map((r) => r.sid).filter((sid) => !isUnread(sid)),
            ),
        );
    }

    /** the footer, from the reload chain's one state: only a read that stalled says so; a fresh one says nothing (his
     * 18:06: «"updated…" i do not need that — hide it») @returns {string | null} */
    footerLine() {
        const chain = this.reloads.state();
        if (chain.settledAt === null || chain.phase !== 'stalled') return null;
        return `no read since ${clockOf(new Date(chain.settledAt), 2)}, reading again`;
    }

    /** @param {Context} cx @param {string} sid @param {boolean} on @param {number | null} [hours] */
    pressHot(cx, sid, on, hours) {
        const at = Date.now();
        const line = pressLine('hot', on, sid, at, hours);
        cx.spawn(async (cx) => {
            try {
                const made = await exec('mkdir', [
                    '-p',
                    `${home()}/${PRESS_DIR}`,
                ]);
                if (made.code !== 0)
                    throw new Error(made.stderr.trim() || 'mkdir failed');
                const path = `${home()}/${PRESS_FILE}`;
                for (let tries = 2; ; tries--) {
                    const text = await readTextFile(path).catch(
                        () => /** @type {string | null} */ (null),
                    );
                    try {
                        await writeTextFile(
                            path,
                            withBandPress(text, line, at),
                            text,
                        );
                        break;
                    } catch (err) {
                        if (tries <= 1) throw err;
                    }
                }
                this.pressError = null;
            } catch (err) {
                this.pressError = `keep hot not written: ${err instanceof Error ? err.message : err}`;
            }
            cx.notify();
        });
    }

    /** what an ask's press shows, from its one record @param {Row} s @param {string | null} id */
    pressStateOf(s, id) {
        return pressState(this.presses.get(`${s.sid}:${id}`));
    }

    /** one event on an ask's press record; a press that left `local` and `written` takes its timer with it @param {string} key @param {import('./press.js').PressEvent} event */
    pressStep(key, event) {
        const record = next(this.presses.get(key) ?? null, event);
        if (record) this.presses.set(key, record);
        else this.presses.delete(key);
        if (record?.phase !== 'local' && record?.phase !== 'written') {
            this.pressTimers.get(key)?.cancel();
            this.pressTimers.delete(key);
        }
        return record;
    }

    /**
     * his press, drawn at once; one the session never answers in SENT_MS is given up and says so under its box
     * @param {Context | AsyncContext} cx @param {string} key @param {import('./press.js').Verdict} verdict @param {number} at
     */
    pressMade(cx, key, verdict, at) {
        const record = this.pressStep(key, { at, type: 'pressed', verdict });
        if (record?.phase !== 'local') return;
        this.pressTimers.get(key)?.cancel();
        this.pressTimers.set(
            key,
            cx.timer.after(SENT_MS, (later) => {
                this.pressTimers.delete(key);
                if (
                    this.pressStep(key, { at, type: 'timedOut' })?.phase ===
                    'given-up'
                ) {
                    this.keyNotes.set(key, {
                        text: 'no answer in 2 min: press again',
                        until: Date.now() + GIVEN_UP_NOTE_MS,
                    });
                    later.timer.after(GIVEN_UP_NOTE_MS + 1, (l) => l.notify());
                }
                later.notify();
            }),
        );
    }

    // a click's own cx is the only one valid past an await (herdr's AGENTS.md: never keep a cx), so a press runs as
    // its own task; every failure, a refused mkdir included, lands in the panel, never silently
    /** @param {Context} cx @param {Row} s @param {Ask} ask @param {'tick' | 'replay'} verdict */
    async press(cx, s, ask, verdict) {
        const { id } = ask;
        // an ask with no id has no line in the ticks file to name it
        if (!id) return;
        const key = `${s.sid}:${id}`;
        const steer = this.steerSent(key);
        const at = Date.now();
        this.updated?.delete(key);
        this.pressMade(cx, key, verdict, at);
        cx.notify();
        try {
            const made = await exec('mkdir', ['-p', TICKS]);
            if (made.code !== 0)
                throw new Error(
                    made.stderr.trim() || `mkdir exited ${made.code}`,
                );
            await this.turns(() =>
                savePress(
                    { read: readTextFile, write: writeTextFile },
                    `${TICKS}/${s.sid}.jsonl`,
                    pressOf({ ...ask, id }, verdict, at, steer),
                    s.taken,
                ),
            );
            this.pressStep(key, { at, type: 'writeOk' });
        } catch (err) {
            this.pressStep(key, {
                at,
                reason: notSent(s.name, err),
                type: 'writeFailed',
            });
        }
        cx.notify();
    }

    /** a card's steer box, its keys wired to this deck @param {Theme} t @param {string} key @param {number} tabIndex @param {boolean} isLocked */
    steerOf(t, key, tabIndex, isLocked) {
        const [sid] = key.split(':');
        const s = this.rows.find((r) => r.sid === sid);
        const ask = s?.asks.find((a) => `${sid}:${a.id}` === key);
        const copies = s && ask ? this.orbitView.copiesOf(s, ask) : [];
        return steerBox(t, {
            box: /** @type {InputState} */ (this.steers.get(key)),
            id: `steer-${key}`,
            isFocused: this.steerFocus === key,
            isLocked,
            keyContext: STEER_CONTEXT,
            onCmdUp: () => this.steerKeys.modifiersReleased(),
            onCopy: (cx) => {
                if (s && ask) this.orbitView.copyFirst(cx, s, ask);
            },
            onEnter: (cx, isCmd) => this.steerKeyAct(cx, key, isCmd),
            onEnterUp: () => this.steerKeys.released(),
            onTab: (isBack) => this.tab.ask(`steer-${key}`, isBack),
            tabIndex,
            tip:
                copies.length > 1
                    ? '⌘⇧C copies the first code here'
                    : copies.length
                      ? '⌘⇧C copies the code here'
                      : undefined,
        });
    }

    /** the focused thread, its pid by antenna's address → pid map */
    focusedThread() {
        return focusedOf(agents(), shared(PIDS_KEY));
    }

    /** the hover ⌘⇧K may still act on */
    hoverNow() {
        return hoverKept(this.rows, this.hover, shared(DECK_TOGGLED));
    }

    // ⌘⇧K (FRM-589): the asker under the pointer, else the thread open on screen; a hidden deck's copy stays alive in
    // its block, so it checks its own block is shown
    /** @param {Context} cx */
    tickShown(cx) {
        const tree = layout();
        const { address, pids } = this.focusedThread();
        const sid = tickAsker(
            this.rows.map((r) => ({
                pid: r.pid,
                sid: r.sid,
                takes: tickAllTakes(r.asks, (id) => this.pressStateOf(r, id))
                    .length,
            })),
            {
                hovered: this.hoverNow()?.sid ?? null,
                isShown: isDeckShown(tree),
                openPid: openThreadPid({
                    address,
                    chatAddress: chatShownOf(shared(CHAT_SHOWN)).address,
                    isChatShown: isChatShown(tree),
                    pids,
                }),
            },
        );
        const asker = this.rows.find((r) => r.sid === sid);
        if (asker) cx.spawn((cx) => this.pressAll(cx, asker));
    }

    // «tick all» (FRM-589): every open ask of one thread in one write; the asks draw ticked at once, and a
    // failure takes them back and lands in the panel
    /** @param {Context} cx @param {Row} s */
    async pressAll(cx, s) {
        const at = Date.now();
        // read before the asks draw ticked below, or the write would find nothing left to take
        const was = new Map(
            s.asks.map((a) => [a.id, this.pressStateOf(s, a.id)]),
        );
        const stateOf = (/** @type {string} */ id) => was.get(id) ?? 'open';
        const takes = tickAllTakes(s.asks, stateOf);
        for (const a of takes)
            this.pressMade(cx, `${s.sid}:${a.id}`, 'tick', at);
        cx.notify();
        try {
            const made = await exec('mkdir', ['-p', TICKS]);
            if (made.code !== 0)
                throw new Error(
                    made.stderr.trim() || `mkdir exited ${made.code}`,
                );
            await this.turns(() =>
                tickAll(
                    { read: readTextFile, write: writeTextFile },
                    TICKS,
                    [s],
                    s.sid,
                    stateOf,
                    (id) => this.steerSent(`${s.sid}:${id}`),
                    at,
                ),
            );
            for (const a of takes)
                this.pressStep(`${s.sid}:${a.id}`, { at, type: 'writeOk' });
        } catch (err) {
            for (const a of takes)
                this.pressStep(`${s.sid}:${a.id}`, {
                    at,
                    reason: notSent(s.name, err),
                    type: 'writeFailed',
                });
        }
        cx.notify();
    }

    /** @param {string} key */
    makeSteerBox(key) {
        try {
            const box = InputState.new({
                placeholder: 'steer, or drop a file…',
                value: kept(localStorage, `steer:${key}`) ?? '',
            });
            const save = () => keep(localStorage, `steer:${key}`, box.value());
            box.on('change', save);
            box.on('paste_other', (_e, cx) => this.pasteSteer(cx, key));
            // Enter and ⌘Enter are the box's own actions (STEER_ENTER), never its submit; focus leaving ends a press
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

    // Enter in a steer box is 🛎️, cmd-enter 🔁, as the buttons beside it (steerKeyPress); a held Enter acts once, every
    // ⌘Enter tap acts under a held ⌘ (createCmdEnter)
    /** @param {Context} cx @param {string} key @param {boolean} isCmd */
    steerKeyAct(cx, key, isCmd) {
        const said = isCmd
            ? this.steerCmdKeys.pressed(Date.now())
            : this.steerKeys.pressed();
        if (said === 'repeat') return;
        const step = steerKeyAct(this.rows, key, isCmd, (s, id) =>
            this.pressStateOf(s, id),
        );
        if (!step) return;
        const { act, ask, s } = step;
        if (act === 'untick') cx.spawn((cx) => this.unpress(cx, s, ask));
        else if (act) cx.spawn((cx) => this.press(cx, s, ask, act));
    }

    // his second click on a ticked or replayed ask takes it back until a turn took it: a press the stash has not read
    // leaves the ticks file, one it has read gets an untick line (untickDoor), which the stash answers by dropping the
    // mark (x-mod-stash hooks/orbit.ts herdrTicks)
    /** @param {Context} cx @param {Row} s @param {Ask} ask */
    async unpress(cx, s, ask) {
        const { id } = ask;
        if (!id) return;
        const key = `${s.sid}:${id}`;
        // the steer box comes back with the tick button, at once, never at the next poll
        if (!this.steers.has(key)) this.makeSteerBox(key);
        const io = { read: readTextFile, write: writeTextFile };
        const path = `${TICKS}/${s.sid}.jsonl`;
        // drawn open at once, before the write: the ticks file's last read may still hold the press
        const at = Date.now();
        const isDrop = untickDoor(this.presses.get(key), ask.mark) === 'drop';
        this.pressMade(cx, key, 'untick', at);
        cx.notify();
        try {
            await this.turns(() =>
                isDrop
                    ? dropPress(io, path, id, s.taken)
                    : savePress(
                          io,
                          path,
                          pressOf({ ...ask, id }, 'untick', at),
                          s.taken,
                      ),
            );
            this.pressStep(key, { at, type: 'writeOk' });
        } catch (err) {
            this.pressStep(key, {
                at,
                reason: `not unticked: ${err instanceof Error ? err.message : err}`,
                type: 'writeFailed',
            });
        }
        cx.notify();
    }

    /** @param {Context} cx */
    render(cx) {
        const t = /** @type {Theme} */ (theme());
        if (this.isBlank) return div();
        const hotAsk = freshHotAsk(shared(HOT_ASK), this.hotAskSeen);
        if (hotAsk) {
            this.hotAskSeen = hotAsk.at;
            cx.timer.after(0, (cx) =>
                this.pressHot(cx, hotAsk.sid, hotAsk.on, hotAsk.hours),
            );
        }
        // his order from the agents list, read at every draw, so a drag there moves the deck at once; the read's own
        // order (blocked, working, then by name) stays for a thread the list does not show
        const asks = this.rows.reduce((n, s) => n + s.asks.length, 0);
        // orbit draws its steer boxes as Tab stops and focuses the one the loop asks for; with no asks it draws none
        this.orbitStops = [];
        this.tabAt = new Map();
        this.hover = this.hoverNow();
        const orbitRows = asks > 0 ? this.orbitView.orbit(t) : [];
        // antenna lists the threads, x-herdr-phases draws the plan under orbit, the deck scrolls orbit alone
        const to = this.tab.draw(this.orbitStops, (run) =>
            cx.timer.after(0, run),
        );
        const box = to && this.steers.get(to.slice('steer-'.length));
        if (box) cx.timer.after(0, () => box.focus());
        const scrolling = v_flex()
            .id('x-herdr-orbit-scroll')
            .flex_1()
            .min_h(120)
            .overflow_y_scroll()
            // a press antenna asked for can fail with no ask on orbit, so its error draws above every section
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
            .child(panelHeader(t, '🪐', 'orbit'))
            .children(orbitRows)
            .child(div().flex_1().min_h(0))
            .when(Boolean(this.pressNote), (el) =>
                el.child(
                    div()
                        .px(12)
                        .text_size(SIZE.secondary)
                        .text_color(t.muted)
                        .child(`⏳ ${this.pressNote}`),
                ),
            )
            .when(this.footerLine() !== null, (el) =>
                el.child(
                    div()
                        .px(12)
                        .py(8)
                        .text_size(SIZE.small)
                        .text_color(t.muted)
                        .child(this.footerLine() ?? ''),
                ),
            );
        return (
            v_flex()
                .id('x-herdr-orbit')
                .font_family(sans())
                .size_full()
                // inside the column's 1 px white edge and 12 px corner (T7): a square ground would poke past the curve
                .rounded_t(11)
                .relative()
                .bg(t.chrome)
                // T7: the line trout over three waves, ink at half, 272 × 194, its box 22 px over orbit's foot, right above
                // phases; its middle on the golden line, 61.8 % across; held there behind the asks, it never moves and the
                // cards draw over it (FRM-591:W108; dima, 17:02, 17:08, 17:10)
                .child(
                    h_flex()
                        .absolute()
                        .left('61.8%')
                        .bottom(22)
                        .child(
                            this.leapAt === null
                                ? svg('mods/x-herdr-orbit/empty-trout.svg')
                                      .ml(-136)
                                      .w(272)
                                      .h(194)
                                      .flex_none()
                                      .text_color(t.foreground)
                                      .opacity(0.5)
                                : leapView(
                                      t,
                                      leapStepAt(Date.now() - this.leapAt),
                                  ),
                        ),
                )
                .child(scrolling)
        );
    }
}
