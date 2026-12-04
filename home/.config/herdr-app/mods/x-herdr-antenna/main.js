// x-herdr-antenna (FRM-618): every thread once, in his order, grouped under its space or not, each row its name and a
// still status dot; the look is herdr's own agents list, calmer: no spinner, no sort, no sound

import { h_flex, v_flex } from 'gpui-base';
import { View, div, svg } from 'gpui-kit';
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
import { rowDetails, rowFacts, waitRuns, windOf } from './details.js';
import { createListDrag } from './drag-view.js';
import { contextMeter } from './meter.js';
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
import { antennaRows, stopOf, tabStops } from './rows.js';
import { antennaSettings, antennaSettingsText } from './settings.js';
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
// the second wind's lines, his own from the chat settings the stash reads, so the meter turns where the wind fires
const windLines = () => windOf(shared('chat.settings'));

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

/** a knob's change saved beside every other row: the write holds only against the text it read, so one retry @param {string} key @param {unknown} value */
async function saveSetting(key, value) {
    await exec('mkdir', ['-p', SETTINGS.slice(0, SETTINGS.lastIndexOf('/'))]);
    for (const _ of [1, 2]) {
        const text = await readTextFile(SETTINGS);
        // a file that does not parse holds his other rows: antenna never writes over it
        if (text !== null && !isJson(text)) return;
        const next = antennaSettingsText(text, { [key]: value });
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

export default class Antenna extends View {
    /** @param {unknown} _props @param {import('gpui-kit').Context} cx */
    init(_props, cx) {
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
        const names = (/** @type {import('gpui-kit').Context} */ cx) =>
            cx.spawn(async (cx) => {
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
        openOverlay({
            height: 41,
            kind: 'popup',
            mod: 'x-herdr-antenna',
            props: { pinMenu: { address } },
            width: 180,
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
            .text_size(11)
            .font_medium()
            .text_color(t.dim)
            .child(svg('mods/workspace-chrome/pin.svg').size(11).flex_none())
            .child(div().child('Pinned'));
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
        const { address } = props().pinMenu;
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
            .text_size(12.8)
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
                            .child(isPinned ? 'Unpin' : 'Pin'),
                    )
                    .child(div().text_size(11).text_color(t.dim).child('⌘⌥P')),
            );
    }

    /** a still dot: blocked asks for him, working and unread fill, idle is a ring; the rail has no room for the pill, so
     * blocked is a dot in its own colour there @param {Theme} t @param {string} status @param {boolean} [isRail] */
    dot(t, status, isRail = false) {
        if (status === 'blocked' && !isRail)
            return div()
                .flex_none()
                .px(6)
                .h(18)
                .rounded(5)
                .bg(/** @type {import('gpui-kit').Color} */ (`${t.blocked}26`))
                .text_size(10.5)
                .font_semibold()
                .text_color(t.blocked)
                .flex()
                .items_center()
                .child('Needs you');
        if (status === 'idle')
            return div()
                .size(7)
                .mx(3)
                .flex_none()
                .rounded(4)
                .border(1.5)
                .border_color(t.idle ?? t.dim);
        // working breathes, a calm pulse in place, never a spin (dima, 16:23: «slightly more alive»); waiting holds still
        // in its own colour, so a thread that only waits never reads active (FRM-618 slice D)
        return div()
            .size(7)
            .mx(3)
            .flex_none()
            .rounded(4)
            .bg((status === 'waiting' ? t.done : t[status]) ?? t.dim)
            .when(status === 'working', (el) =>
                el.loop('opacity', { from: 0.3, period: 2000, to: 1 }),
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
        return div()
            .id(`hot-${f.sid}`)
            .size(20)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(10)
            .border_1()
            .border_color(isOn ? t.solid : t.border)
            .bg(isOn ? t.solid : t.surface)
            .text_size(11)
            .cursor_pointer()
            .hover((s) => s.opacity(0.85))
            .tooltip(isOn ? 'keep hot: on' : 'keep hot')
            .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => {
                cx.stop_propagation();
                const at = Date.now();
                this.hotPressed.set(f.sid, { at, on: !isOn });
                setShared(HOT_ASK, { at, on: !isOn, sid: f.sid });
            })
            .child('🔥');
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
        const t = /** @type {Theme} */ (theme());
        const knobs = settingsNow();
        if (this.isPopup) return settingsPopup(t, knobs, saveSetting);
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
        setAgentOrder(order.filter((a) => list.some((x) => x.address === a)));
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
        // the dot and the time come from the thread's state file, herdr's own status only for a permission prompt
        const dots = dotsOf(
            list,
            (address) => facts.get(address)?.activity ?? null,
            now,
        );
        const busy = busyCounts(list, dots);
        const isCompact = knobs['antenna.rowHeight'] === 'compact';
        // with the wait line on every row is two lines tall, so a drag's slots match the rows
        const rowHeight =
            (isCompact ? 26 : 30) + (knobs['antenna.details.wait'] ? 16 : 0);
        let n = 0;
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
                    .text_size(11)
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
            n += 1;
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
                    .h(26)
                    .px(8)
                    .gap(4)
                    .when(a.focused, (el) => el.bg(t.selected))
                    .child(
                        div()
                            .flex_1()
                            .min_w(0)
                            .text_right()
                            .text_color(t.muted)
                            .child(String(n)),
                    )
                    .child(
                        h_flex()
                            .w(14)
                            .flex_none()
                            .justify_center()
                            .child(this.dot(t, shown.dot, true)),
                    );
            const isQuiet = shown.dot === 'idle' && !a.focused;
            const more = rowDetails(knobs, state, shown.time);
            const { group, members } = groupOf.get(r.address);
            const at = members.indexOf(r.address);
            const key = this.rowKey(r.address);
            const isHeld = key?.is_focused() ?? false;
            // the row's content, drawn the same in the row and in its drag ghost, so a lifted row never collapses to its
            // name (dima, 18:39; the tab pills' `look`)
            /** @param {import('gpui-kit').NativeElement} el */
            const body = (el) =>
                el
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w(0)
                            .child(
                                div()
                                    .truncate()
                                    .text_color(
                                        isQuiet ? t.muted : t.foreground,
                                    )
                                    .child(r.name),
                            )
                            .when(Boolean(more.wait), (el) =>
                                // plain runs, a fleet name bold (W41), one line, clipped: a row is clicked and dragged,
                                // never selected, so no text view and no I-beam here (dima, 18:34 and 18:51); a
                                // `selectable(false)` text view took the I-beam from the whole app (18:47)
                                el.child(
                                    h_flex()
                                        .h(16)
                                        .items_center()
                                        .overflow_hidden()
                                        .whitespace_nowrap()
                                        // herdr's UI font ships one face, so bold drew flat in it
                                        .font_family('.AppleSystemUIFont')
                                        .text_size(11)
                                        .text_color(t.dim)
                                        // 🔭 leads the wait as in the chat and the band, at the row's emoji size (4f)
                                        .gap(3)
                                        .child(
                                            div()
                                                .flex_none()
                                                .text_size(13)
                                                .child('🔭'),
                                        )
                                        .children(
                                            waitRuns(more.wait ?? '').map(
                                                (run) =>
                                                    div()
                                                        .flex_none()
                                                        .when(run.isBold, (b) =>
                                                            b.font_semibold(),
                                                        )
                                                        .child(run.text),
                                            ),
                                        ),
                                ),
                            ),
                    )
                    // the time comes and goes, so it leads: the columns right of it keep their place in every row
                    .when(Boolean(more.idle), (el) =>
                        el.child(
                            div()
                                .flex_none()
                                .text_size(11)
                                .text_color(t.dim)
                                .child(more.idle ?? ''),
                        ),
                    )
                    .when(Boolean(more.model), (el) =>
                        el.child(
                            v_flex()
                                .flex_none()
                                .items_end()
                                .text_size(11)
                                .text_color(t.dim)
                                .children(
                                    (more.model ?? []).map((part) =>
                                        div().h(16).child(part),
                                    ),
                                ),
                        ),
                    )
                    .when(knobs['antenna.details.context'] === true, (el) =>
                        el.child(
                            contextMeter(
                                t,
                                more.context ? state.context : null,
                                knobs['antenna.details.meter'],
                                windLines(),
                            ),
                        ),
                    )
                    .when(knobs['antenna.details.hot'] === true, (el) =>
                        el.child(
                            state?.sid
                                ? this.hotButton(t, state)
                                : div().size(20).flex_none(),
                        ),
                    )
                    .child(this.dot(t, shown.dot));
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
                    .border_1()
                    .border_color(isHeld ? t.accent : '#00000000')
                    .h(rowHeight)
                    .px(8)
                    .gap(9)
                    .rounded(8)
                    .when(a.focused, (el) => el.bg(t.selected)),
            );
        });
        // empty space keeps the arrow: with no cursor of its own the block showed the I-beam (dima, 17:57); a row's
        // pointer and a drag's grab set their own
        return v_flex()
            .id('x-herdr-antenna')
            .cursor_default()
            .size_full()
            .min_h(0)
            .bg(t.chrome)
            .border_t(1)
            .border_color(t.border)
            .text_size(13)
            .when(!isNarrow, (el) =>
                el.child(
                    h_flex()
                        .px(16)
                        .h(41)
                        .pt(14)
                        .pb(5)
                        .flex_none()
                        .items_center()
                        .gap(8)
                        .child(
                            div()
                                .flex_1()
                                .min_w(0)
                                .truncate()
                                .text_size(11.5)
                                .font_medium()
                                .text_color(t.dim)
                                .child('Antenna'),
                        )
                        .when(busy.all !== null, (head) =>
                            head.child(
                                div()
                                    .id('an-busy')
                                    .flex_none()
                                    .px(7)
                                    .rounded(9)
                                    .border_1()
                                    .border_color(t.border)
                                    .text_size(12)
                                    .line_height('17px')
                                    .whitespace_nowrap()
                                    .text_color(t.muted)
                                    .tooltip(busyHint(busy.all ?? ''))
                                    .child(busy.all ?? ''),
                            ),
                        )
                        .child(
                            div()
                                .id('an-settings')
                                .mr(-4)
                                .p(4)
                                .rounded(5)
                                .text_color(t.dim)
                                .cursor_pointer()
                                .hover((s) =>
                                    s.bg(t.hover).text_color(t.foreground),
                                )
                                .tooltip('Antenna settings')
                                .on_click(() =>
                                    openOverlay({
                                        height: POPUP_HEIGHT,
                                        kind: 'popup',
                                        mod: 'x-herdr-antenna',
                                        props: { settings: true },
                                        width: POPUP_WIDTH,
                                    }),
                                )
                                .child(
                                    svg(
                                        'mods/workspace-chrome/settings.svg',
                                    ).size(14),
                                ),
                        ),
                ),
            )
            .when(list.length === 0 && !isNarrow, (el) =>
                el.child(
                    div()
                        .px(16)
                        .text_size(12)
                        .text_color(t.dim)
                        .child(
                            'No threads yet. A thread shows here once it reports its status.',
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
                                .text_size(13)
                                .text_color(t.dim)
                                .cursor_pointer()
                                .hover((s) => s.text_color(t.foreground))
                                .tooltip('Widen the sidebar')
                                .on_click(toggleSidebar)
                                .child('»'),
                        ),
                ),
            );
    }
}
