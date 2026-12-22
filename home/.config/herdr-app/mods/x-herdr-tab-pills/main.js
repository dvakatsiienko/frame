// x-herdr-tab-pills: the top bar's tabs as pills, a clone of herdr's `terminals-bar` (0.1.16). a pill shows its tab's
// program tile with a status dot, the thread's own name (as the agents list publishes it) or the tab's, and its folder;
// the banner opens our copy of herdr's picker. changed from the original: every colour comes from theme() (the layout's
// `colors` block sets `chrome`, `selected` and `input` for the tray, the shown pill and its edge), a × that asks before
// it ends something, no window buttons, no palette button, no + (it lives in x-herdr-chat-header).

import { TextView, h_flex } from 'gpui-base';
import { View, div, image, svg } from 'gpui-kit';
import {
    closeOverlay,
    focused,
    hc,
    home,
    nextCommand,
    openOverlay,
    panes,
    props,
    readTextFile,
    run,
    shared,
    spaces,
    theme,
    watchFolder,
} from 'herdr';

import { banner, lineTrout } from './banner.js';
import { askDialog } from './close-ask.js';
import {
    closePressAfter,
    closePressedAt,
    confirmClose,
} from './close-press.js';
import {
    closeEndingThreads,
    isClosing,
    resumeCloses,
} from './close-threads.js';
import { createListDrag } from './drag-view.js';
import { focusedLine } from './focused-line.js';
import { groundFollow } from './ground.js';
import { hinted } from './hint.js';
import { itemMenu, menuHeight } from './item-menu.js';
import { cornerStrip, keyHint, stateColor, stateStrip } from './parts.js';
import { Picker } from './picker.js';
import {
    ASK_CONTEXT,
    ASK_KEYS,
    PIDS_KEY,
    askAction,
    askBegin,
    askEnd,
    askFocusFirst,
    closeCommand,
    closeOrAsk,
    closeWords,
    dialogActs,
    leadPane,
    pillName,
    swallow,
    tabState,
} from './pills.js';
import { SETTINGS_DIR, SETTINGS_FILE } from './settings-file.js';
import { tabDrops } from './tab-drops.js';
import { tabItems } from './tab-menu.js';
import {
    CARD_WIDTHS,
    leadEmoji,
    nextChange,
    tabEmojiIn,
    tabLookIn,
    tabSizeIn,
    tabStatusIn,
} from './tab-status.js';
import { THREADS_KEY } from './thread-facts.js';
import { NAMES_KEY } from './thread-keys.js';
import { isDark } from './tint.js';
import { SIZE, sans } from './ui-type.js';

// antenna's knobs as it saves them; «show tabs» off draws the focused thread in place of the pills
const ANTENNA_SETTINGS = 'antenna.settings';

/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {Record<string, Color>} Theme */
/** @typedef {import('herdr').PaneInfo} PaneInfo */

/** @param {string | null | undefined} cwd */
function folder(cwd) {
    if (!cwd) return '';
    const h = home();
    return cwd === h
        ? '~'
        : cwd.startsWith(`${h}/`)
          ? `~${cwd.slice(h.length)}`
          : cwd;
}

// The program's tile from the app's table: its color, its glyph (or logo) on it; the dot says working, blocked or done.
/** @param {Theme} t @param {PaneInfo | undefined} p @param {string} state */
function tile(t, p, state) {
    const g = p?.program;
    const dot = state === 'idle' ? null : stateColor(t, state);
    return div()
        .relative()
        .flex_none()
        .w(26)
        .h(26)
        .rounded(7)
        .border_1()
        .border_color(t.border)
        .bg(/** @type {Color | null} */ (g?.tile) ?? t.raised)
        .flex()
        .items_center()
        .justify_center()
        .when(Boolean(g?.icon), (el) =>
            el.child(
                g.tint
                    ? svg(g.icon)
                          .size(15)
                          .text_color(
                              /** @type {Color | null} */ (g.color) ??
                                  t.foreground,
                          )
                    : image(g.icon).w(15).h(15),
            ),
        )
        .when(Boolean(dot), (el) =>
            el.child(
                div()
                    .absolute()
                    .top(-4)
                    .right(-4)
                    .w(11)
                    .h(11)
                    .rounded_full()
                    .border_2()
                    .border_color(t.chrome)
                    .bg(dot),
            ),
        );
}

// A control in the draggable bar: the press is its own, never the window's (a drag on a pill must not move the
// window, and a right press there would open the system's window menu).
/** @param {ReturnType<typeof div>} el */
function own(el) {
    return el.on_mouse_down('left', swallow).on_mouse_down('right', swallow);
}

export default class TabPills extends View {
    /** @param {unknown} _props @param {import('gpui-kit').Context} cx */
    init(_props, cx) {
        // a copy opened as the close dialog draws only the dialog
        /** @type {import('./close-ask.js').CloseAsk | null} */
        this.ask = props()?.closeAsk ?? null;
        // the dialog's keys, bound in its own context, once for every copy of the mod
        cx.bind_keys(
            ASK_KEYS.map((key) => ({
                action: askAction(key),
                context: ASK_CONTEXT,
                keystroke: key,
            })),
        );
        if (this.ask) {
            /** @type {import('./pills.js').AskButton} */
            this.askFocus = askFocusFirst();
            this.askActs = dialogActs(this.ask, props().overlay, {
                closeOverlay,
                closeTarget: confirmClose,
            });
            this.handle = cx.focus_handle();
            this.handle.focus();
            return;
        }
        const { overlay, tabMenu: target } = props() ?? {};
        if (target) {
            this.menu = tabItems(target, overlay);
            this.menuAt = 0;
            this.handle = cx.focus_handle();
            this.handle.focus();
            return;
        }
        // any other overlay of this mod is the picker, as `mod.open` opens it by mod.json's `overlay`
        if (overlay) {
            this.picker = new Picker();
            this.picker.init(null, cx);
            return;
        }
        /** @type {number} the last close pressed elsewhere that this bar took up */
        this.closeSeen = closePressedAt();
        cx.timer.after(0, (cx) => cx.spawn(() => resumeCloses()));
        // ⌘W's command and ⇧⌘W's: the focused tab, or the focused pane alone, closes by the ×'s rule
        cx.spawn(async (cx) => {
            for (;;) {
                const command = await nextCommand();
                const at = focused();
                if (command === 'close') this.closeTab(at?.tab, cx);
                if (command === 'closepane') this.closePane(at?.pane, cx);
            }
        });
        // a press lifts a pill, a drag reorders the tabs, a click selects (FRM-664)
        this.tabKeys = cx.focus_handle();
        // his «general › tab status» from x-herdr-settings' file, read again on each change to it (FRM-664:W6)
        /** @type {import('./tab-status.js').TabStatus} */
        this.tabStatus = 'visible';
        /** @type {import('./tab-status.js').TabLook} */
        this.tabLook = 'cards';
        /** @type {import('./tab-status.js').TabEmoji} */
        this.tabEmoji = 'drawn';
        /** @type {import('./tab-status.js').TabSize} */
        this.tabSize = 'hug';
        cx.spawn(async (cx) => {
            for (;;) {
                const text = await readTextFile(
                    `${home()}/${SETTINGS_FILE}`,
                ).catch(() => /** @type {string | null} */ (null));
                const status = tabStatusIn(text);
                const look = tabLookIn(text);
                const emoji = tabEmojiIn(text);
                const size = tabSizeIn(text);
                if (
                    status !== this.tabStatus ||
                    look !== this.tabLook ||
                    emoji !== this.tabEmoji ||
                    size !== this.tabSize
                ) {
                    this.tabStatus = status;
                    this.tabLook = look;
                    this.tabEmoji = emoji;
                    this.tabSize = size;
                    cx.notify();
                }
                // a folder not made yet is asked again later, so its first write is still read
                await nextChange(
                    () => watchFolder(`${home()}/${SETTINGS_DIR}`),
                    () =>
                        new Promise((done) =>
                            cx.timer.after(5000, () => done(null)),
                        ),
                );
            }
        });
        this.drag = createListDrag({
            axis: 'x',
            focus: () => this.tabKeys,
            gap: 3,
            ...tabDrops,
        });
        /** @type {string | null} the pill under the pointer: its × shows */
        this.hovered = null;
        /** @type {string | null} the pill whose × the pointer is on: its name's tooltip gives way to the ×'s */
        this.overClose = null;
    }

    // a tab named by its id, captured at the press, called in the ask as its pill is
    /** @param {string | null | undefined} id @param {import('gpui-kit').Context} cx */
    closeTab(id, cx) {
        const tab = spaces()
            .flatMap((s) => s.tabs)
            .find((c) => c.id === id);
        if (!tab || isClosing({ tab: tab.id })) return;
        const mine = panes().filter((p) => p.tab === id);
        const lead = leadPane(mine, id);
        const others = mine.filter((p) => p !== lead).map((p) => p.terminal);
        const name = this.nameOf(tab.name, [lead?.terminal, ...others]);
        const space = spaces().find((s) => s.tabs.some((c) => c.id === id));
        const left = space?.tabs.filter((c) => !isClosing({ tab: c.id }));
        this.closeAsking({ tab: id }, mine, name, cx, left?.length === 1);
    }

    // one pane of a split; a tab's only pane is the tab. with no pane (the tray's terminal holds the keyboard) nothing closes
    /** @param {string | null | undefined} id @param {import('gpui-kit').Context} cx */
    closePane(id, cx) {
        const all = panes();
        const pane = all.find((p) => p.pane === id);
        if (!pane || isClosing({ pane: pane.pane })) return;
        if (isClosing({ tab: pane.tab })) return;
        if (all.filter((p) => p.tab === pane.tab).length === 1)
            return this.closeTab(pane.tab, cx);
        const own = pane.name ?? pane.program?.name ?? pane.title;
        const name = this.nameOf(own, [pane.terminal]);
        this.closeAsking({ pane: id }, [pane], name, cx);
    }

    /** @param {string} name @param {(string | null | undefined)[]} terminals */
    nameOf(name, terminals) {
        const names = /** @type {Record<string, string> | null} */ (
            shared(NAMES_KEY)
        );
        return pillName({ name }, terminals, names).label;
    }

    // Every close of ours: what would end an agent or a running program asks first in the keep-first dialog; an idle
    // shell closes at once. A read that fails asks: the safe side. One ask at a time: a press while one is checked or
    // shown does nothing.
    /** @param {import('./close-press.js').CloseTarget} target @param {PaneInfo[]} mine @param {string} name
     * @param {import('gpui-kit').Context} cx @param {boolean} [isLastTab] its close takes the space along */
    closeAsking(target, mine, name, cx, isLastTab = false) {
        if (!askBegin()) return;
        // a copy that closes mid-read (a layout switch) gives the ask back in close(), and its check then opens nothing
        this.isChecking = true;
        const agentCount = mine.filter((p) => p.program?.agent).length;
        const what = 'pane' in target ? 'pane' : 'tab';
        this.hovered = null;
        cx.spawn(async () => {
            await closeOrAsk({
                ask: (isRunning) =>
                    openOverlay({
                        height: 180,
                        kind: 'dialog',
                        mod: 'x-herdr-tab-pills',
                        props: {
                            closeAsk: {
                                ...target,
                                ...closeWords(
                                    name,
                                    agentCount,
                                    what,
                                    isLastTab,
                                    isRunning,
                                ),
                            },
                        },
                        width: 440,
                    }),
                close: () => run(...closeCommand(target)),
                isGone: () => this.isClosed,
                isLastTab,
                panes: mine,
                read: (terminal) => hc(['get', terminal, '--json']),
            }).catch(() => {});
            this.isChecking = false;
        });
    }

    // the dialog copy: herdr's Esc, a click beside it, Keep and Close all end here, so the ask is given back once;
    // a pills copy closed mid-read gives back the ask it took
    async close() {
        // a check still reading sees this and opens nothing (closeOrAsk)
        this.isClosed = true;
        if (this.ask || this.isChecking) askEnd();
    }

    /** the focused thread's name and its wait line, plain text over the bar, so a press on it still moves the window
     * @param {Theme} t */
    focusedThread(t) {
        const line = focusedLine(
            focused()?.agent ?? focused()?.terminal,
            /** @type {Record<string, string> | null} */ (shared(NAMES_KEY)),
            /** @type {Record<string, number> | null} */ (shared(PIDS_KEY)),
            shared(THREADS_KEY),
            Date.now(),
        );
        return h_flex()
            .id('pills-focused')
            .flex_shrink(1)
            .min_w(0)
            .h(36)
            .px(6)
            .gap(10)
            .items_center()
            .text_size(SIZE.secondary)
            .when(Boolean(line), (el) =>
                el
                    .child(
                        div()
                            .flex_none()
                            .max_w(280)
                            .truncate()
                            .font_medium()
                            .text_color(t.foreground)
                            .child(line?.name ?? ''),
                    )
                    .when(Boolean(line?.wait), (el) =>
                        el.child(
                            div()
                                .flex_shrink(1)
                                .min_w(0)
                                .h(18)
                                .overflow_hidden()
                                .child(
                                    // markdown, its fleet names bold (FRM-618:W41)
                                    TextView.markdown(
                                        'pills-wait',
                                        line?.wait ?? '',
                                    )
                                        .font_family(sans())
                                        .text_color(t.dim),
                                ),
                        ),
                    ),
            );
    }

    /** @param {import('gpui-kit').Context} cx */
    render(cx) {
        const press = this.isBar() ? closePressAfter(this.closeSeen) : null;
        if (press) {
            this.closeSeen = press.at;
            // the question opens an overlay, so it waits for this draw to end
            cx.timer.after(0, (cx) => {
                if (press.isConfirmed)
                    cx.spawn(() => closeEndingThreads(press));
                else if ('pane' in press) this.closePane(press.pane, cx);
                else this.closeTab(press.tab, cx);
            });
        }
        const isNight = isDark(/** @type {Theme} */ (theme()));
        if (this.isBar() && isNight !== this.wasNight) {
            this.wasNight = isNight;
            // a command waits for the draw to end, as the close question's does
            cx.timer.after(0, () => groundFollow(isNight));
        }
        return this.draw().font_family(sans());
    }

    isBar() {
        return !(this.ask || this.menu || this.picker);
    }

    draw() {
        // herdr's theme colours are hex strings; gpui-kit's style setters want its Color
        const t = /** @type {Theme} */ (theme());
        if (this.ask)
            return askDialog(t, this.ask, this.handle, this.askActs, {
                get: () => this.askFocus,
                set: (focus) => {
                    this.askFocus = focus;
                },
            });
        if (this.menu)
            return itemMenu(
                t,
                this.menu,
                this.handle,
                () => closeOverlay(props().overlay),
                {
                    get: () => this.menuAt,
                    set: (at) => {
                        this.menuAt = at;
                    },
                },
            );
        if (this.picker) return this.picker.render();
        // hidden leaves more room for the names
        const isStatusShown = this.tabStatus === 'visible';
        // his «tabs: pills / cards» row: the cards by default, the older pills a press away
        const isCards = this.tabLook === 'cards';
        // his «tab size» (FRM-753:W3): the cards hug their names, or stand wider toward the pills
        const width = CARD_WIDTHS[this.tabSize];
        const knobs = /** @type {Record<string, unknown> | null} */ (
            shared(ANTENNA_SETTINGS)
        );
        const isTabsHidden = knobs?.['antenna.showTabs'] === false;
        const dragTheme = /** @type {import('./drag-view.js').DragTheme} */ (t);
        const space = spaces().find((p) => p.active);
        if (!space) return div();
        const all = panes();
        const names = /** @type {Record<string, string> | null} */ (
            shared(NAMES_KEY)
        );

        /** @param {(typeof space.tabs)[number]} c @param {number} i */
        const pill = (c, i) => {
            const p = leadPane(all, c.id);
            const state = tabState(
                p ? [{ address: p.terminal, status: p.status }] : [],
                shared(THREADS_KEY),
                /** @type {Record<string, number> | null} */ (shared(PIDS_KEY)),
                Date.now(),
            );
            const where = folder(p?.cwd);
            const others = all
                .filter((x) => x.tab === c.id && x !== p)
                .map((x) => x.terminal);
            const name = pillName(c, [p?.terminal, ...others], names);
            const isCloseShown = c.active || this.hovered === c.id;
            // T7 sets a card's emoji in its name at the name's 15 px; herdr draws an emoji a fifth larger, so «as drawn»
            // gives it 12.5
            const lead =
                isCards && this.tabEmoji === 'drawn'
                    ? leadEmoji(name.label)
                    : null;
            const words = () =>
                // the words take the card's spare width, so in «roomy» and «fill» the × stands at the right edge
                h_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(6)
                    // no clip here: the emoji sits 3 px left and 2 px low of its box, the words cut themselves
                    .when(Boolean(lead), (el) =>
                        el.child(
                            div()
                                .flex_none()
                                // where T7's browser sets it: its ink 3 px further left and 2 px lower, the name
                                // where it was
                                .relative()
                                .top(2)
                                .ml(-3)
                                .mr(1)
                                .text_size((SIZE.main * 12.5) / 15)
                                .child(lead?.emoji ?? ''),
                        ),
                    )
                    .child(
                        div()
                            .flex_shrink(1)
                            .min_w(0)
                            .truncate()
                            .text_color(
                                c.active || isCards ? t.foreground : t.muted,
                            )
                            .child(lead ? lead.words : name.label),
                    )
                    .when(Boolean(where) && !name.isThread, (el) =>
                        el.child(
                            div().truncate().text_color(t.dim).child(where),
                        ),
                    );
            return (
                this.drag
                    .item(
                        own(h_flex()),
                        {
                            from: i,
                            item: { id: c.id },
                            key: `pill-${c.id}`,
                            label: name.label,
                            look: () =>
                                h_flex()
                                    .size_full()
                                    .min_w(0)
                                    .relative()
                                    .pl(isCards ? 18 : 5)
                                    .pr(isCards ? 15 : 6)
                                    .gap(9)
                                    .items_center()
                                    .text_size(
                                        isCards ? SIZE.main : SIZE.secondary,
                                    )
                                    .when(isCards && isStatusShown, (el) =>
                                        el.child(
                                            div()
                                                .absolute()
                                                .left(0)
                                                .top(0)
                                                .bottom(0)
                                                .child(stateStrip(t, state)),
                                        ),
                                    )
                                    .when(!isCards && isStatusShown, (el) =>
                                        el.child(tile(t, p, state)),
                                    )
                                    .child(words()),
                            places: space.tabs.length,
                            targetFor: () => i,
                        },
                        dragTheme,
                    )
                    .id(`pill-${c.id}`)
                    // the open tab shows whole; the others give way and cut their names
                    // T7: a card hugs its name; the open one never shrinks, the others cut their names when room runs out
                    .when(isCards && width.max === null, (el) =>
                        el.flex_1().min_w(c.active ? 180 : 0),
                    )
                    .when(isCards && width.max !== null && c.active, (el) =>
                        el.flex_none().min_w(width.min).max_w(360),
                    )
                    .when(isCards && width.max !== null && !c.active, (el) =>
                        el
                            .flex_shrink(1)
                            .min_w(0)
                            .when(width.min > 0, (w) => w.w(width.min))
                            .max_w(width.max),
                    )
                    .when(!isCards, (el) => el.flex_shrink(1).w(260).min_w(0))
                    .when(!(isCards && c.active), (el) => el.h_full())
                    // a card as T7 draws it: 36 px, 18 px in from its left whatever its strip, 15 px out to its right
                    // edge, 9 px between its parts; the strip lies over the left edge, never pushing the words
                    // the open card's 1.5 px ring sits outside its 36 px, as T7's box-shadow does: the box grows by the
                    // ring and gives it back in its margins, so no neighbour moves
                    // its corners 10.5 outside, so the inside of the ring keeps the 9 px curve of a 36 px card
                    .when(isCards && c.active, (el) => el.h(39).mx(-1.5))
                    .when(isCards, (el) =>
                        el
                            .relative()
                            .pl(c.active ? 19.5 : 18)
                            .pr(c.active ? 16.5 : 15)
                            .gap(9)
                            .rounded(c.active ? 10.5 : 9)
                            .overflow_hidden()
                            .bg(
                                c.active
                                    ? t.raised
                                    : (t.tab_closed ?? t.raised),
                            )
                            .text_size(SIZE.main),
                    )
                    .when(!isCards, (el) =>
                        el
                            .pl(5)
                            .pr(6)
                            .gap(9)
                            .rounded(13)
                            .text_size(SIZE.secondary),
                    )
                    .items_center()
                    .when(!(isCards && !c.active), (el) => el.border_1())
                    .cursor_pointer()
                    .when(isCards && c.active, (el) => el.font_semibold())
                    .when(this.drag.isIdle() && this.overClose !== c.id, (el) =>
                        el.tooltip(name.full),
                    )
                    .when(c.active, (el) =>
                        isCards
                            ? el.border(1.5).border_color(t.foreground)
                            : el.bg(t.selected).border_color(t.input),
                    )
                    .when(!c.active && !isCards, (el) =>
                        el.border_color(t.chrome).hover((s) => s.bg(t.hover)),
                    )
                    // a closed card's 18 % edge is its first child, so the strip lies over it and the words count 18 px
                    // from the card's own edge, as T7's inset edge does: a border would clip the strip 1 px inside
                    .when(!c.active && isCards, (el) =>
                        el
                            .hover((s) => s.bg(t.hover))
                            .child(
                                div()
                                    .absolute()
                                    .top(0)
                                    .left(0)
                                    .size_full()
                                    .rounded(9)
                                    .border_1()
                                    .border_color(
                                        /** @type {Color} */ (
                                            `${t.foreground}2e`
                                        ),
                                    ),
                            ),
                    )
                    .on_hover((isHovered, cx) => {
                        if (isHovered) this.hovered = c.id;
                        else if (this.hovered === c.id) this.hovered = null;
                        cx.notify();
                    })
                    .on_mouse_down('right', () => {
                        const tabMenu = { id: c.id, space: space.id };
                        openOverlay({
                            at: 'pointer',
                            height: menuHeight(tabItems(tabMenu)),
                            kind: 'popup',
                            mod: 'x-herdr-tab-pills',
                            props: { tabMenu },
                            width: 200,
                        });
                    })
                    .when(isCards && isStatusShown, (el) =>
                        el.child(
                            div()
                                .absolute()
                                .left(0)
                                .top(0)
                                .child(cornerStrip(t, state, 36, 9)),
                        ),
                    )
                    .when(!isCards && isStatusShown, (el) =>
                        el.child(tile(t, p, state)),
                    )
                    .child(words())
                    // T7: a card carries its × only while open, so a closed card hugs its name; a pill keeps its hover ×
                    .when(!isCards || c.active, (card) => {
                        const closeX = div()
                            .id(`pill-close-${c.id}`)
                            .size(20)
                            // T7's × is 12 px, 9 px after the name and 15 px before the edge: the 20 px press area
                            // hangs 4 px past the icon on each side
                            .when(isCards, (el) => el.mx(-4))
                            .flex()
                            .flex_none()
                            .items_center()
                            .justify_center()
                            .rounded(6)
                            .text_color(t.dim)
                            .cursor_pointer()
                            .opacity(isCloseShown ? 1 : 0)
                            .hover((s) =>
                                s.bg(t.hover).text_color(t.foreground),
                            )
                            .when(this.drag.isIdle() && !c.active, (el) =>
                                el.tooltip('close tab'),
                            )
                            // the pill's own name steps aside while the pointer is on its ×, so one hint shows
                            .on_hover((isOver, cx) => {
                                const next = isOver ? c.id : null;
                                if (isOver || this.overClose === c.id) {
                                    this.overClose = next;
                                    cx.notify();
                                }
                            })
                            // a hidden × takes no click: a press there selects the pill
                            // a shown × owns its press, so it never lifts the pill and leaves no drag armed
                            .when(isCloseShown, (el) =>
                                el
                                    .on_mouse_down('left', swallow)
                                    .on_click((_e, cx) => {
                                        cx.stop_propagation();
                                        this.closeTab(c.id, cx);
                                    }),
                            )
                            .child(
                                svg('mods/x-herdr-tab-pills/close.svg').size(
                                    12,
                                ),
                            );
                        // the key closes the shown tab, so only its × names it
                        return card.child(
                            this.drag.isIdle() && c.active
                                ? hinted(t, `pill-hint-${c.id}`, closeX, [
                                      'close tab',
                                      keyHint('x-herdr-tab-pills.close'),
                                  ])
                                : closeX,
                        );
                    })
            );
        };

        return (
            h_flex()
                .size_full()
                .gap(8)
                .items_center()
                // a wheel or a swipe over the bar is swallowed here: it never switches a tab
                .on_scroll_wheel(swallow)
                .relative()
                .rounded(12)
                .overflow_hidden()
                .bg(t.chrome)
                // T7's 1 px white edge round the bar
                .border_1()
                .border_color(
                    /** @type {Record<string, any>} */ (t).panel_edge ??
                        t.chrome,
                )
                .pr(8)
                .child(lineTrout(t))
                // the banner opens the bar; the window buttons (the layout's traffic_lights) sit over its left end
                .child(
                    own(div())
                        .id('pills-space')
                        .flex_none()
                        .cursor_pointer()
                        // this mod's own overlay (mod.json) is the picker
                        .on_click(() =>
                            run('mod.open', { name: 'x-herdr-tab-pills' }),
                        )
                        .child(banner(t)),
                )
                .when(isTabsHidden, (el) => el.child(this.focusedThread(t)))
                .when(!isTabsHidden, (el) =>
                    el.child(
                        // the drag's zone: leaving the tray springs a dragged pill home
                        this.drag
                            .zone(
                                h_flex()
                                    .id('pills-tray')
                                    .relative()
                                    .flex_shrink(1)
                                    // «fill»: the tray takes the strip's free room, so its cards have room to share
                                    .when(isCards && width.max === null, (el) =>
                                        el.flex_1(),
                                    )
                                    .min_w(0)
                                    .h(36)
                                    // T7: the first card at 365 px, 24 px past the banner, then 10 px between cards
                                    .when(isCards, (el) => el.ml(17).gap(10))
                                    .when(!isCards, (el) => el.p(3).gap(3))
                                    .rounded(isCards ? 12 : 16)
                                    .when(!isCards, (el) => el.bg(t.chrome)),
                            )
                            .children(
                                // a tab whose thread still leaves is out of the strip; the others keep their places for
                                // a drag
                                space.tabs.flatMap((c, i) =>
                                    isClosing({ tab: c.id })
                                        ? []
                                        : [pill(c, i)],
                                ),
                            )
                            .children(
                                [this.drag.ghost(dragTheme)].filter(Boolean),
                            ),
                    ),
                )
                // the free room after the cards; at «fill» the cards take it, stopping 10 px short of the line trout (27 px in,
                // 62 wide, less the bar's own 8)
                .child(
                    isCards && width.max === null
                        ? div().flex_none().w(91)
                        : div().flex_1(),
                )
        );
    }
}
