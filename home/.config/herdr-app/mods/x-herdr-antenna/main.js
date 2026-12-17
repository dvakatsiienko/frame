// x-herdr-antenna (FRM-618): every thread once, in his order, grouped under its space or not, each row its name and a
// still status dot; the look is herdr's own agents list, calmer: no spinner, no sort, no sound

import { h_flex, v_flex } from 'gpui-base';
import { PathBuilder, View, div, svg } from 'gpui-kit';
import {
    agents,
    closeOverlay,
    exec,
    home,
    layout,
    nextCommand,
    openOverlay,
    props,
    readTextFile,
    run,
    setAgentOrder,
    setShared,
    shared,
    spaces,
    terminals,
    theme,
    window,
    writeTextFile,
} from 'herdr';

import { busyCounts, busyHint, dotsOf } from './busy.js';
import { rowDetails, rowFacts } from './details.js';
import { createListDrag } from './drag-view.js';
import { emoji, loadEmoji } from './emoji.js';
import { HOT_HOURS_ROW_HEIGHT, hotHoursRow } from './hot-hours.js';
import { contextBar } from './meter.js';
import {
    afterTabMove,
    heirs,
    loadPins,
    movedInGroup,
    nextOrder,
    pinHeirs,
    savePins,
    syncedOrder,
    tabMoveFor,
    tabsFirst,
    toggledPin,
} from './order.js';
import { keyCaps, stateStrip } from './parts.js';
import { createPopupToggle, popupClosed } from './popup-toggle.js';
import {
    MINI_HEIGHT,
    isMiniRow,
    miniBody,
    rowBody,
    rowHeightOf,
} from './row-view.js';
import { antennaRows, stopOf, tabStops } from './rows.js';
import {
    ANTENNA_KNOBS,
    antennaSettings,
    antennaSettingsText,
} from './settings.js';
import { POPUP_HEIGHT, POPUP_WIDTH, settingsPopup } from './settings-view.js';
import { createTabMember } from './tab-loop.js';
import { HOT_ASK, THREADS_KEY } from './thread-facts.js';
import {
    NAMES,
    publishNames,
    publishOrder,
    readNames,
    sessionName,
} from './thread-names.js';
import { HEADER_HEIGHT, SIZE, sans } from './ui-type.js';
import { WIND, WIND_STORE, windOf } from './wind-lines.js';

/** @typedef {Record<string, import('gpui-kit').Color> & import('./drag-view.js').DragTheme} Theme */
/** @typedef {import('gpui-kit').Context} Context */
/** @typedef {import('./details.js').Facts} Facts */
/** a dragged row: its thread, and its group's addresses in drawn order, so a drop lands in that group
 * @typedef {{ address: string, pane: string, group: string, members: string[] }} Dragged */
/** @typedef {{ address: string, at: number }} PinPress */

// a thread row holds the keyboard: Tab and shift-Tab walk the one Tab loop, Enter opens the thread
const ROW_TAB = 'x_herdr_antenna_row_tab';
const ROW_BACK = 'x_herdr_antenna_row_back';
const ROW_OPEN = 'x_herdr_antenna_row_open';
const ROW_KEYS = 64;
// his pins live in antenna's store; the pin menu, a popup copy of antenna, sends its press through `shared`
const PINS = 'x-herdr-antenna.pins';
const PIN_PRESS = 'x-herdr-antenna.pinPress';

const SETTINGS = `${home()}/.claude/shelf/herdr-settings/settings.json`;
// the knobs live: the popup writes them here as it saves, so antenna and the tab bar redraw at once
export const SETTINGS_KEY = 'antenna.settings';

/** antenna's knobs as last saved, the defaults before the first read */
const settingsNow = () =>
    /** @type {Record<string, unknown>} */ (
        shared(SETTINGS_KEY) ?? antennaSettings(null)
    );

/** @param {string} text */
function isJson(text) {
    try {
        JSON.parse(text);
        return true;
    } catch {
        return false;
    }
}

/** knobs' changes saved beside every other row: the write holds only against the text it read, so one retry
 * @param {Record<string, unknown>} changes */
async function saveSettings(changes) {
    await exec('mkdir', ['-p', SETTINGS.slice(0, SETTINGS.lastIndexOf('/'))]);
    for (const _ of [1, 2]) {
        const text = await readTextFile(SETTINGS);
        // a file that does not parse holds his other rows: antenna never writes over it
        if (text !== null && !isJson(text)) return;
        const next = antennaSettingsText(text, changes);
        try {
            await writeTextFile(SETTINGS, next, text);
            setShared(SETTINGS_KEY, antennaSettings(next));
            return;
        } catch {}
    }
}

// orbit reads each thread's state file and publishes its facts by pid (THREADS_KEY); a 🔥 press is orbit's to write:
// antenna asks it under HOT_ASK, {at, on, sid}
// a press shows at once and holds as long as orbit waits on the thread (its PENDING_MS, 20 s) and one redraw more
const HOT_PENDING_MS = 21_000;

/** @param {number | null | undefined} pid */
const factsOf = (pid) => {
    const deck = /** @type {{ threads?: Record<string, any> } | null} */ (
        shared(THREADS_KEY)
    );
    return pid == null ? null : rowFacts(deck?.threads?.[String(pid)]);
};

/** @param {any} node @param {string} id @returns {any} */
function find(node, id) {
    if (node?.id === id) return node;
    for (const child of node?.children ?? []) {
        const found = find(child, id);
        if (found) return found;
    }
    return null;
}

// the sidebar's rail goes by its width, not a flag: dragging its edge narrows it too
const narrow = () => (find(layout(), 'sidebar')?.size?.px ?? Infinity) < 160;

function toggleSidebar() {
    const width = find(layout(), 'sidebar')?.size?.px;
    if (!narrow()) setShared('sidebar.width', width);
    setShared('sidebar.collapsed', !narrow());
    run('layout.resize', {
        id: 'sidebar',
        px: narrow()
            ? (shared('sidebar.width') ?? 268)
            : window()?.platform === 'macos'
              ? 76
              : 44,
    });
}

/** @param {string} key @param {unknown} fallback */
function stored(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
    } catch {
        return fallback;
    }
}

/**
 * keep hot before the thread's state is read, as T7 draws it: a dashed 24 px square, a faint 🔥, struck through
 * @param {Record<string, any>} t
 */
function unreadHot(t) {
    return div()
        .relative()
        .size(24)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(8)
        .border_1()
        .border_dashed()
        .border_color(t.input)
        .text_size(SIZE.small + 1)
        .tooltip('keep hot: not read yet')
        .child(div().opacity(0.25).child(emoji('keep-hot')))
        .child(
            // herdr's paint door is the runtime's global window; this file's `window` is herdr's window facts
            globalThis.window
                .paint_path(
                    PathBuilder.stroke(1.6)
                        .move_to('0%', '100%')
                        .line_to('100%', '0%')
                        .build(),
                    t.input,
                )
                .absolute()
                .top(0)
                .left(0)
                .size_full(),
        );
}

// the settings icon toggles (dima, 11 Dec): the shared popup toggle
const SETTINGS_CLOSED_AT = 'antenna.settings.closedAt';
const settingsToggle = createPopupToggle(SETTINGS_CLOSED_AT);
const pressSettings = () =>
    settingsToggle.press(() => ({
        height: POPUP_HEIGHT,
        kind: 'popup',
        mod: 'x-herdr-antenna',
        props: { settings: true },
        width: POPUP_WIDTH,
    }));

export default class Antenna extends View {
    // the settings popup says when it goes, so the icon's next press opens it again
    async close() {
        if (this.isPopup) popupClosed(SETTINGS_CLOSED_AT);
    }

    /** @param {unknown} _props @param {import('gpui-kit').Context} cx */
    init(_props, cx) {
        cx.timer.after(0, (later) => loadEmoji().then(() => later.notify()));
        this.isPopup = Boolean(props()?.settings);
        if (this.isPopup) return;
        if (props()?.pinMenu) {
            this.menuKeys = cx.focus_handle();
            this.menuKeys.focus();
            return;
        }
        cx.bind_keys([
            { action: ROW_TAB, context: 'XAntennaRow', keystroke: 'tab' },
            {
                action: ROW_BACK,
                context: 'XAntennaRow',
                keystroke: 'shift-tab',
            },
            { action: ROW_OPEN, context: 'XAntennaRow', keystroke: 'enter' },
        ]);
        this.tab = createTabMember('x-herdr-antenna', {
            layout,
            setShared,
            shared,
        });
        /** @type {Map<string, import('gpui-kit').FocusHandle>} each thread row's keyboard handle */
        this.rowKeys = new Map();
        // a handle cannot be made while drawing, so a pool made here hands one to each new row; past it, a row has none
        this.spareKeys = Array.from({ length: ROW_KEYS }, () =>
            cx.focus_handle(),
        );
        /** @type {Map<string, { at: number, on: boolean }>} his 🔥 presses by sid, shown until the deck reads them */
        this.hotPressed = new Map();
        /** @type {string | null} the stop that held the keyboard at the last draw */
        this.heldStop = null;
        // one drag; it lives on the view, so a status redraw mid-drag keeps it (FRM-664)
        this.listKeys = cx.focus_handle();
        this.drag = createListDrag({
            axis: 'y',
            focus: () => this.listKeys,
            gap: 4,
            onClick: (/** @type {Dragged} */ item) =>
                run('pane.focus', { pane: item.pane }),
            onMove: (/** @type {Dragged} */ item, _from, to) => {
                const target = item.members[to];
                if (!target) return;
                if (settingsNow()['antenna.syncTabOrder'] !== true)
                    return this.setOrder(
                        movedInGroup(
                            this.order,
                            item.members,
                            item.address,
                            target,
                        ),
                    );
                // the switch on: his drag moves the tab, and antenna draws the order herdr's tabs answer with
                const list = agents();
                const tabOf = (/** @type {string} */ address) =>
                    list.find((a) => a.address === address)?.tab ?? '';
                const move = tabMoveFor(
                    spaces(),
                    tabOf(item.address),
                    tabOf(target),
                );
                if (!move) return;
                const order = tabsFirst(
                    this.order,
                    afterTabMove(list, spaces(), move),
                );
                this.pending = { at: Date.now(), order };
                this.setOrder(order);
                run('tab.move', move);
            },
        });
        /** @type {import('./order.js').PendingMove | null} his drag's order until herdr's tabs show it */
        this.pending = null;
        cx.spawn(async (cx) => {
            const values = antennaSettings(await readTextFile(SETTINGS));
            if (JSON.stringify(shared(SETTINGS_KEY)) !== JSON.stringify(values))
                setShared(SETTINGS_KEY, values);
            cx.notify();
        });
        /** @type {string[]} his pinned addresses, a set beside the order */
        this.pins = loadPins(localStorage);
        setShared(PINS, this.pins);
        // a press made before this copy started (a reload) is not his press now
        this.pinSeen =
            /** @type {PinPress | null} */ (shared(PIN_PRESS))?.at ?? 0;
        cx.spawn(async (cx) => {
            for (;;) {
                if ((await nextCommand()) === 'pin')
                    this.togglePin(this.pinTarget());
                cx.notify();
            }
        });
        /** @type {string[]} his order of addresses, antenna's own; a first run seeds it */
        this.order = stored('order', []);
        /** @type {Record<string, string>} each ordered address's thread name, kept after its terminal goes */
        this.orderNames = stored('orderNames', {});
        // the flag, not an empty order, marks a first run: an order he holds is never started over
        if (stored('seeded', false) !== true) this.seed();
        // the second wind's two lines, so the context meter turns where the wind fires
        this.wind = WIND;
        const names = (/** @type {import('gpui-kit').Context} */ cx) =>
            cx.spawn(async (cx) => {
                this.wind = windOf(
                    await readTextFile(`${home()}/${WIND_STORE}`).catch(
                        () => /** @type {string | null} */ (null),
                    ),
                );
                await readNames(agents());
                publishNames();
                cx.notify();
            });
        names(cx);
        cx.timer.every(5000, names);
    }

    // a first run, before any drag can be made: his order starts as herdr lists the threads
    seed() {
        this.setOrder(agents().map((a) => a.address));
        localStorage.setItem('seeded', 'true');
    }

    /** @param {string[]} order */
    setOrder(order) {
        this.order = order;
        localStorage.setItem('order', JSON.stringify(order));
    }

    /** @param {import('herdr').AgentInfo[]} list @param {boolean} isSynced the switch «Sync order with tabs» */
    keepOrder(list, isSynced) {
        const live = new Set(
            terminals()
                .filter((t) => t.state === 'live')
                .map((t) => t.address),
        );
        let isNamed = false;
        for (const a of list) {
            const name = sessionName(a.address);
            if (!name || this.orderNames[a.address] === name) continue;
            this.orderNames[a.address] = name;
            isNamed = true;
        }
        if (isNamed)
            localStorage.setItem('orderNames', JSON.stringify(this.orderNames));
        let order = heirs(
            nextOrder(
                this.order,
                list.map((a) => a.address),
                live,
            ),
            this.orderNames,
            live,
        );
        if (isSynced) {
            const synced = syncedOrder(
                order,
                list.map((a) => a.address),
                this.pending,
                Date.now(),
            );
            this.pending = synced.pending;
            order = synced.order;
        }
        if (JSON.stringify(order) !== JSON.stringify(this.order))
            this.setOrder(order);
        // a pin whose terminal left his order (past its cap) leaves too, or no row could ever unpin it
        const pins = pinHeirs(this.pins, this.orderNames, live).filter((a) =>
            order.includes(a),
        );
        if (JSON.stringify(pins) !== JSON.stringify(this.pins))
            this.setPins(pins);
        return order;
    }

    /** @param {string[]} pins */
    setPins(pins) {
        this.pins = pins;
        savePins(localStorage, pins);
        setShared(PINS, pins);
    }

    /** @param {string | null} address */
    togglePin(address) {
        if (address) this.setPins(toggledPin(this.pins, address));
    }

    /** ⌘⌥P's row: the one holding the keyboard, else the thread he has open */
    pinTarget() {
        for (const [address, key] of this.rowKeys)
            if (key.is_focused()) return address;
        return agents().find((a) => a.focused)?.address ?? null;
    }

    /** @param {string} address @param {Context} cx */
    openPinMenu(address, cx) {
        cx.stop_propagation();
        // a thread kept hot adds its own cool-off row (FRM-729 slice H)
        const f = this.facts?.get(address);
        const hot =
            f?.isHot && f.sid
                ? { hours: f.hotHours, isOwn: f.isHotOwn, sid: f.sid }
                : null;
        openOverlay({
            height: 41 + (hot ? HOT_HOURS_ROW_HEIGHT : 0),
            kind: 'popup',
            mod: 'x-herdr-antenna',
            props: { pinMenu: { address, hot } },
            // keep hot's row is the ⚙️ popup's choice row, so the menu takes the popup's width
            width: hot ? POPUP_WIDTH : 180,
        });
    }

    /** the pinned group's head @param {Theme} t */
    pinsHeader(t) {
        return h_flex()
            .id('an-pins')
            .px(8)
            .pt(8)
            .h(30)
            .gap(6)
            .flex_none()
            .items_center()
            .text_size(SIZE.label)
            .font_medium()
            .text_color(t.dim)
            .child(svg('mods/workspace-chrome/pin.svg').size(11).flex_none())
            .child(div().child('pinned'));
    }

    /** the line under the pinned group, when no space header follows it @param {Theme} t @param {boolean} isNarrow */
    pinsBreak(t, isNarrow) {
        return div()
            .id('an-pins-break')
            .flex_none()
            .mx(isNarrow ? 8 : 10)
            .my(6)
            .h(1)
            .bg(t.border);
    }

    /** the pin menu, a popup at the pointer: one item, Enter picks it, Escape closes @param {Theme} t */
    pinMenu(t) {
        const { address, hot } = props().pinMenu;
        const { overlay } = props();
        const isPinned = /** @type {string[]} */ (shared(PINS) ?? []).includes(
            address,
        );
        const pick = () => {
            setShared(PIN_PRESS, { address, at: Date.now() });
            closeOverlay(overlay);
        };
        return v_flex()
            .id('an-pin-menu')
            .track_focus(this.menuKeys)
            .w_full()
            .p(5)
            .bg(t.popover)
            .text_size(SIZE.secondary)
            .on_key_down((/** @type {{ key: string }} */ e) => {
                if (e.key === 'enter') pick();
                else if (e.key === 'escape') closeOverlay(overlay);
            })
            .child(
                h_flex()
                    .id('an-pin-item')
                    .h(31)
                    .px(8)
                    .gap(9)
                    .rounded(7)
                    .items_center()
                    .bg(t.selected)
                    .hover((s) => s.bg(t.hover))
                    .cursor_pointer()
                    .text_color(t.foreground)
                    .on_click(pick)
                    .child(
                        svg(
                            `mods/workspace-chrome/${isPinned ? 'pin-off' : 'pin'}.svg`,
                        )
                            .size(14)
                            .flex_none()
                            .text_color(t.muted),
                    )
                    .child(
                        div()
                            .flex_1()
                            .child(isPinned ? 'unpin' : 'pin'),
                    )
                    .child(keyCaps(t, ['⌘', '⌥', 'P'])),
            )
            .when(Boolean(hot), (el) =>
                el.child(
                    hotHoursRow(
                        t,
                        {
                            ...hot,
                            ...this.hotShown,
                        },
                        (shown) => {
                            this.hotShown = shown;
                        },
                        setShared,
                    ),
                ),
            );
    }

    /** keep hot for a row's thread, the deck's own 🔥: filled while on; its press is the deck's to write
     * @param {Theme} t @param {Facts} f */
    hotButton(t, f) {
        const own = this.hotPressed.get(f.sid);
        const isPending =
            own != null &&
            own.on !== f.isHot &&
            Date.now() - own.at < HOT_PENDING_MS;
        const isOn = isPending ? own.on : f.isHot;
        // T7: a 24 px square, an ink edge and white ground while on, a faint edge and a faded 🔥 while off
        return div()
            .id(`hot-${f.sid}`)
            .size(24)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(8)
            .border(isOn ? 1.5 : 1)
            .border_color(
                isOn
                    ? t.foreground
                    : /** @type {import('gpui-kit').Color} */ (
                          `${t.foreground}29`
                      ),
            )
            .when(isOn, (el) => el.bg(t.raised))
            .text_size(SIZE.small + 1)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .tooltip(isOn ? 'keep hot: on' : 'keep hot')
            .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => {
                cx.stop_propagation();
                const at = Date.now();
                this.hotPressed.set(f.sid, { at, on: !isOn });
                setShared(HOT_ASK, { at, on: !isOn, sid: f.sid });
            })
            .child(
                div()
                    .opacity(isOn ? 1 : 0.45)
                    .child(emoji('keep-hot')),
            );
    }

    /** @param {string} address @returns {import('gpui-kit').FocusHandle | null} */
    rowKey(address) {
        const kept = this.rowKeys.get(address);
        if (kept) return kept;
        const made = this.spareKeys.pop() ?? null;
        if (made) this.rowKeys.set(address, made);
        return made;
    }

    /** a handle of a row no longer drawn goes back to the pool @param {string[]} addresses */
    freeRowKeys(addresses) {
        const drawn = new Set(addresses);
        // a handle still holding the keyboard waits: handed to a new row, Enter there would open a thread he never picked
        for (const [a, key] of this.rowKeys)
            if (!drawn.has(a) && !key.is_focused()) {
                this.rowKeys.delete(a);
                this.spareKeys.push(key);
            }
    }

    /** the Tab loop's turn: publish this draw's stops, take the stop it names, and keep the hold in step with focus
     * @param {string[]} addresses the thread rows in drawn order @param {string[]} stops the ones that are Tab stops
     * @param {Context} cx */
    joinTabLoop(addresses, stops, cx) {
        /** @param {() => void} run */
        const later = (run) => cx.timer.after(0, run);
        const to = this.tab.draw(stops, later);
        const toAddress = to && addresses.find((a) => stopOf(a) === to);
        // a focus move redraws nothing by itself: without the notify the ring waited for the next shared write, so
        // every other Tab drew none (dima, 18:18)
        if (toAddress)
            cx.timer.after(0, (after) => {
                this.rowKey(toAddress)?.focus();
                after.notify();
            });
        const holding = addresses.find((a) =>
            this.rowKeys.get(a)?.is_focused(),
        );
        const now = holding ? stopOf(holding) : null;
        if (now === this.heldStop) return;
        const was = this.heldStop;
        this.heldStop = now;
        if (was) this.tab.left(was, later);
        if (now) later(() => this.tab.held(now));
    }

    /** @param {Context} cx */
    render(cx) {
        return this.draw(cx).font_family(sans());
    }

    /** @param {Context} cx */
    draw(cx) {
        const t = /** @type {Theme} */ (theme());
        const knobs = settingsNow();
        if (this.isPopup)
            return settingsPopup(
                t,
                knobs,
                (key, value) => saveSettings({ [key]: value }),
                () =>
                    saveSettings(
                        Object.fromEntries(
                            ANTENNA_KNOBS.map((k) => [k.key, k.default]),
                        ),
                    ),
            );
        if (props()?.pinMenu) return this.pinMenu(t);
        const press = /** @type {PinPress | null} */ (shared(PIN_PRESS));
        if (press && press.at > this.pinSeen) {
            this.pinSeen = press.at;
            this.togglePin(press.address);
        }
        const isNarrow = narrow();
        const list = agents();
        const now = Date.now();
        const order = this.keepOrder(
            list,
            knobs['antenna.syncTabOrder'] === true,
        );
        publishOrder(
            order,
            list.map((a) => a.address),
        );
        const byAddress = new Map(list.map((a) => [a.address, a]));
        const names = Object.fromEntries(
            list.map((a) => [a.address, sessionName(a.address) ?? a.title]),
        );
        const rows = antennaRows(list, {
            isGrouped: !isNarrow && knobs['antenna.groupBySpace'] === true,
            names,
            order,
            pins: this.pins,
        });
        // each thread row's group, in drawn order: a drag moves a row within its group, so a space header never sits
        // between a row and its slot, and the slots stay one row tall
        /** @type {Map<string, { group: string, members: string[] }>} */
        const groupOf = new Map();
        let group = { group: 'all', members: /** @type {string[]} */ ([]) };
        for (const r of rows)
            if (r.kind === 'space') group = { group: r.space, members: [] };
            else if (r.kind === 'pins') group = { group: 'pins', members: [] };
            else if (r.kind === 'unpinned')
                group = { group: 'all', members: [] };
            else {
                group.members.push(r.address);
                groupOf.set(r.address, group);
            }
        const addresses = rows.flatMap((r) =>
            r.kind === 'thread' ? [r.address] : [],
        );
        // ⌘] and ⌘[ walk the rows as he sees them, pins and groups included (his tick, 10 Dec 13:10)
        setAgentOrder(addresses);
        this.freeRowKeys(addresses);
        this.joinTabLoop(
            addresses,
            tabStops(addresses, {
                hasKey: (a) => Boolean(this.rowKey(a)),
                isNarrow,
            }),
            cx,
        );
        const facts = new Map(
            list.map((a) => [a.address, factsOf(NAMES.get(a.address)?.pid)]),
        );
        // the row menu reads the facts of the last draw, never a second read
        this.facts = facts;
        // the dot and the time come from the thread's state file, herdr's own status only for a permission prompt
        const dots = dotsOf(
            list,
            (address) => facts.get(address)?.activity ?? null,
            now,
        );
        const busy = busyCounts(list, dots);
        // with the wait line on every row is two lines tall, so a drag's slots match the rows
        const hasWaitLine = knobs['antenna.details.wait'] === true;
        const rowHeight = rowHeightOf(hasWaitLine, true);
        // «rows»: whole, mini, or auto, which folds to mini once the threads pass what whole rows hold (FRM-591 C)
        const threadCount = rows.filter((r) => r.kind === 'thread').length;
        /** @param {string | undefined} dot */
        const isMiniOf = (dot) =>
            isMiniRow(knobs['antenna.rows'], threadCount, dot);
        const drawn = rows.map((r) => {
            if (r.kind === 'pins') return isNarrow ? null : this.pinsHeader(t);
            if (r.kind === 'unpinned') return this.pinsBreak(t, isNarrow);
            if (r.kind === 'space')
                return h_flex()
                    .id(`sp-${r.space}`)
                    .px(8)
                    .pt(8)
                    .h(30)
                    .flex_none()
                    .items_center()
                    .text_size(SIZE.label)
                    .font_medium()
                    .gap(6)
                    .text_color(t.dim)
                    .child(div().min_w(0).truncate().child(r.name))
                    .child(
                        div()
                            .flex_none()
                            .child(busy.spaces.get(r.space) ?? ''),
                    );
            const a = byAddress.get(r.address);
            const state = facts.get(r.address) ?? null;
            const shown = dots.get(r.address);
            // the rail under 160 px: one line a row, its strip, the name cut, a blocked thread's orange dot, the
            // context (FRM-591 C, decision 7)
            if (isNarrow)
                return h_flex()
                    .id(`an-${r.address}`)
                    .flex_none()
                    .items_center()
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover))
                    .on_click(() => run('pane.focus', { pane: a.pane }))
                    .on_mouse_down('right', (_e, cx) =>
                        this.openPinMenu(r.address, cx),
                    )
                    .tooltip(r.name)
                    .h(26)
                    .pl(4)
                    .pr(6)
                    .gap(5)
                    .rounded(4)
                    .when(a.focused, (el) => el.bg(t.selected))
                    .child(
                        stateStrip(t, shown.dot, {
                            height: 16,
                            isOnSelected: a.focused,
                        }),
                    )
                    .child(
                        div()
                            .flex_1()
                            .min_w(0)
                            .truncate()
                            .text_size(SIZE.secondary)
                            .font_family(sans())
                            .font_semibold()
                            .text_color(
                                shown.dot === 'idle' && !a.focused
                                    ? t.muted
                                    : t.foreground,
                            )
                            .child(r.name),
                    )
                    .when(shown.dot === 'blocked', (el) =>
                        el.child(
                            div().size(7).flex_none().rounded(4).bg(t.blocked),
                        ),
                    )
                    .when(typeof state?.context === 'number', (el) =>
                        el.child(
                            div()
                                .flex_none()
                                .text_size(SIZE.label)
                                // dim reads 3.5:1 on the focused row's wash in dark
                                .text_color(a.focused ? t.muted : t.dim)
                                .child(`${state?.context}%`),
                        ),
                    );
            const isQuiet = shown.dot === 'idle' && !a.focused;
            const isMini = isMiniOf(shown.dot);
            const context =
                typeof state?.context === 'number' ? state.context : null;
            const more = rowDetails(knobs, state, shown.time);
            const { group, members } = groupOf.get(r.address);
            const at = members.indexOf(r.address);
            const key = this.rowKey(r.address);
            const isHeld = key?.is_focused() ?? false;
            // the row's content, drawn the same in the row and in its drag ghost, so a lifted row never collapses to its
            // name (dima, 18:39; the tab pills' `look`)
            const body = isMini
                ? miniBody({
                      context,
                      idle: shown.time,
                      isQuiet,
                      name: r.name,
                      state: shown.dot,
                      t,
                      wind: this.wind,
                  })
                : rowBody({
                      effort: state?.effort ?? null,
                      foot: () => contextBar(t, context, this.wind),
                      hasWaitLine,
                      hot:
                          knobs['antenna.details.hot'] === true
                              ? state?.sid
                                  ? () => this.hotButton(t, state)
                                  : () => unreadHot(t)
                              : null,
                      isQuiet,
                      model: state?.model ?? null,
                      more,
                      name: r.name,
                      state: shown.dot,
                      t,
                      tail: (line) => line,
                  });
            return body(
                this.drag
                    .item(
                        h_flex(),
                        {
                            from: at,
                            item: {
                                address: r.address,
                                group,
                                members,
                                pane: a.pane,
                            },
                            key: r.address,
                            label: r.name,
                            // the row as it was at mouse-down: a drag lasts a second, so a status flip mid-drag can wait
                            look: () =>
                                body(
                                    h_flex()
                                        .size_full()
                                        .min_w(0)
                                        .px(8)
                                        .gap(9)
                                        .items_center(),
                                ),
                            places: members.length,
                            // mini rows and the whole rows of threads that need him differ, so each place keeps its own
                            sizes: () =>
                                members.map((m) =>
                                    isMiniOf(dots.get(m)?.dot)
                                        ? MINI_HEIGHT
                                        : rowHeight,
                                ),
                            targetFor: (/** @type {Dragged} */ held) =>
                                held.group === group ? at : null,
                        },
                        t,
                    )
                    .id(`an-${r.address}`)
                    .flex_none()
                    .items_center()
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover))
                    .when(Boolean(key), (el) => el.track_focus(key))
                    .key_context('XAntennaRow')
                    .on_action(ROW_TAB, () =>
                        this.tab.ask(stopOf(r.address), false),
                    )
                    .on_action(ROW_BACK, () =>
                        this.tab.ask(stopOf(r.address), true),
                    )
                    .on_action(ROW_OPEN, () =>
                        run('pane.focus', { pane: a.pane }),
                    )
                    .on_mouse_down('right', (_e, cx) =>
                        this.openPinMenu(r.address, cx),
                    )
                    // T7: the open thread's row is lifted, white with a faint ink edge; the keyboard's row an ink edge.
                    // the edge is the row's first child, so the strip lies over it and the padding counts from the row's
                    // own edge, as T7's inset edge does: a border would clip the strip and push the words 1 px in
                    .when(isHeld || a.focused, (el) =>
                        el.relative().child(
                            div()
                                .absolute()
                                .top(0)
                                .left(0)
                                .size_full()
                                .rounded(8)
                                .border_1()
                                .border_color(
                                    isHeld
                                        ? t.accent
                                        : /** @type {import('gpui-kit').Color} */ (
                                              `${t.foreground}3d`
                                          ),
                                ),
                        ),
                    )
                    .h(isMini ? MINI_HEIGHT : rowHeight)
                    .when(isMini, (el) => el.px(8).gap(9))
                    .when(!isMini, (el) => el.pl(14).pr(10).pt(7).pb(8))
                    .rounded(8)
                    .when(a.focused, (el) => el.bg(t.raised)),
            );
        });
        // empty space keeps the arrow: with no cursor of its own the block showed the I-beam (dima, 17:57); a row's
        // pointer and a drag's grab set their own
        return (
            v_flex()
                .id('x-herdr-antenna')
                .cursor_default()
                .size_full()
                .min_h(0)
                // inside the column's 1 px white edge and 12 px corner (T7): a square ground would poke past the curve
                .rounded_t(11)
                .bg(t.chrome)
                .text_size(SIZE.secondary)
                .when(!isNarrow, (el) =>
                    el.child(
                        h_flex()
                            .px(12)
                            .h(HEADER_HEIGHT)
                            // T7: the list opens 8 px under the head's line
                            .mb(8)
                            .border_b_1()
                            // T7: ink at 12 % over the glass
                            .border_color(
                                /** @type {import('gpui-kit').Color} */ (
                                    `${t.foreground}1f`
                                ),
                            )
                            .flex_none()
                            .items_center()
                            .gap(8)
                            // T7: the 17 px emoji, 8 px, then the 16 px semibold word
                            .child(
                                div()
                                    .flex_none()
                                    .text_size(17)
                                    .line_height('17px')
                                    .child('📡'),
                            )
                            .child(
                                div()
                                    .flex_1()
                                    .min_w(0)
                                    .truncate()
                                    .text_size(SIZE.heading - 1)
                                    .font_family(sans())
                                    .font_semibold()
                                    .text_color(t.foreground)
                                    .child('antenna'),
                            )
                            .when(busy.all !== null, (head) =>
                                head.child(
                                    div()
                                        .id('an-busy')
                                        .flex_none()
                                        .px(7)
                                        .h(20)
                                        .flex()
                                        .items_center()
                                        .rounded(4)
                                        .bg(t.foreground)
                                        .font_semibold()
                                        .text_size(SIZE.small)
                                        .whitespace_nowrap()
                                        .text_color(t.solid_foreground)
                                        .tooltip(busyHint(busy.all ?? ''))
                                        .child(busy.all ?? ''),
                                ),
                            )
                            .child(
                                div()
                                    .id('an-settings')
                                    // T20's bare icon: a 28 px square in ink, tinted 6 % under the pointer, 12 % pressed
                                    .size(28)
                                    .flex()
                                    .flex_none()
                                    .items_center()
                                    .justify_center()
                                    .rounded(6)
                                    .text_color(t.foreground)
                                    .cursor_pointer()
                                    .hover((s) =>
                                        s.bg(
                                            /** @type {import('gpui-kit').Color} */ (
                                                `${t.foreground}0f`
                                            ),
                                        ),
                                    )
                                    .active((s) =>
                                        s.bg(
                                            /** @type {import('gpui-kit').Color} */ (
                                                `${t.foreground}1f`
                                            ),
                                        ),
                                    )
                                    .tooltip('antenna settings')
                                    .on_click(() => pressSettings())
                                    .child(
                                        svg(
                                            'mods/x-herdr-antenna/sliders.svg',
                                        ).size(16),
                                    ),
                            ),
                    ),
                )
                .when(list.length === 0 && !isNarrow, (el) =>
                    el.child(
                        div()
                            .px(16)
                            .text_size(SIZE.small)
                            .text_color(t.dim)
                            .child(
                                'no threads yet. a thread shows here once it reports its status.',
                            ),
                    ),
                )
                .child(
                    this.drag
                        .zone(
                            v_flex()
                                .id('an-zone')
                                .relative()
                                .flex_1()
                                .min_h(0)
                                .cursor_default(),
                        )
                        .child(
                            v_flex()
                                .id('an-list')
                                .cursor_default()
                                .flex_1()
                                .min_h(0)
                                .px(isNarrow ? 0 : 8)
                                .when(!isNarrow, (el) => el.gap(4))
                                .overflow_y_scrollbar()
                                .children(drawn.filter(Boolean)),
                        )
                        .children([this.drag.ghost(t)].filter(Boolean)),
                )
                .when(isNarrow, (el) =>
                    el.child(
                        h_flex()
                            .h(28)
                            .items_center()
                            .justify_center()
                            .child(
                                div()
                                    .id('an-widen')
                                    .text_size(SIZE.secondary)
                                    .text_color(t.dim)
                                    .cursor_pointer()
                                    .hover((s) => s.text_color(t.foreground))
                                    .tooltip('widen the sidebar')
                                    .on_click(toggleSidebar)
                                    .child('»'),
                            ),
                    ),
                )
        );
    }
}
