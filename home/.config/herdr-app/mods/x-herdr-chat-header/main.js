// x-herdr-chat-header: a thread's top row, one mod for both views. above the chat (layout props { view: 'chat', stack,
// other }) it shows the thread the chat shows; as a Terminal pane's header (herdr's props { pane, terminal }, the
// layout's { view: 'terminal', stack, other }) it shows that pane. `tabButtons: true` draws + Files Changes, for a
// layout with no tab bar of its own. its rules live in header-model.js, drawn here
import { h_flex } from 'gpui-base';
import { View, div, svg } from 'gpui-kit';
import {
    home,
    layout,
    openOverlay,
    panes,
    props,
    run,
    setShared,
    shared,
    theme,
} from 'herdr';

import { CHAT_ASK, CHAT_DROP, CHAT_SHOWN, chatShownOf } from './chat-asks.js';
import { pressClose } from './close-press.js';
import {
    hasNode,
    headerOf,
    panelsEnabled,
    pressOf,
    shownPanelIn,
} from './header-model.js';
import { hinted } from './hint.js';
import { createPopupToggle } from './popup-toggle.js';
import { SIZE, sans } from './ui-type.js';

// each popup a header button opens closes on that button's next press; herdr's own new-tab menu writes no close time,
// so after Esc it takes one extra press
/** @type {Record<string, ReturnType<typeof createPopupToggle>>} */
const popupToggles = {};

// T7 opens the header with these at its left; the rest sit at its right
/** @type {readonly string[]} */
const LEFT_KINDS = ['new-tab', 'files', 'changes'];

/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {Record<'background' | 'blocked' | 'border' | 'dim' | 'done' | 'foreground' | 'hover' | 'input' | 'muted' | 'selected' | 'solid' | 'solid_foreground' | 'surface', Color>} Theme */
/** @typedef {import('./header-model.js').PaneLike & { tab: string, program?: import('herdr').Program }} Pane */
/** @typedef {import('./header-model.js').Control} Control */
/** @typedef {import('./header-model.js').PressKind} PressKind */

export default class ChatHeader extends View {
    init() {
        this.isHovered = false;
    }

    /** the pane this row is about: its own in the Terminal view, the chat's thread above the chat @returns {Pane | null} */
    thread() {
        const p = props() ?? {};
        const all = /** @type {Pane[]} */ (panes());
        if (p.view === 'chat') {
            const { address } = chatShownOf(shared(CHAT_SHOWN));
            return all.find((x) => address && x.terminal === address) ?? null;
        }
        return all.find((x) => x.pane === p.pane) ?? null;
    }

    /** @param {PressKind} kind @param {Pane | null} pane @param {boolean} isFindOpen */
    press(kind, pane, isFindOpen) {
        const { stack, other } = props() ?? {};
        const effects = pressOf(kind, {
            isFindOpen,
            other,
            pane,
            shownPanel: shownPanelIn(layout()),
            stack,
        });
        for (const e of effects) {
            if ('run' in e) run(...e.run);
            else if ('overlay' in e) {
                const spec = e.overlay;
                popupToggles[spec.mod] ??= createPopupToggle(
                    `popup.${spec.mod}.closedAt`,
                );
                popupToggles[spec.mod]?.press(() => spec);
            } else if ('closePane' in e) pressClose({ pane: e.closePane });
            else setShared(CHAT_ASK[e.ask], Date.now());
        }
    }

    render() {
        return this.draw().font_family(sans());
    }

    draw() {
        const t = /** @type {Theme} */ (theme());
        const { view = 'terminal', stack, tabButtons } = props() ?? {};
        const row = h_flex()
            .id('chat-header')
            .size_full()
            .px(10)
            .gap(4)
            .items_center()
            // inside the column's 1 px white edge and 12 px corner (T7): a square ground would poke past the curve
            .rounded_t(11)
            .bg(
                /** @type {Record<string, any>} */ (t).chat_glass ??
                    t.background,
            )
            .border_b(1)
            // T7: ink at 12 % over the glass
            .border_color(
                /** @type {import('gpui-kit').Color} */ (`${t.foreground}1f`),
            )
            .text_size(SIZE.small);
        const pane = this.thread();
        const tree = layout();
        const { isFindOpen } = chatShownOf(shared(CHAT_SHOWN));
        const head = headerOf({
            hasTabButtons: tabButtons === true,
            hasViews: hasNode(tree, stack),
            home: home(),
            isFindOpen,
            isFirstOfTab: pane ? isTabLead(pane) : true,
            pane,
            panels: panelsEnabled(shared('workspace.panels')),
            shownPanel: shownPanelIn(tree),
            view,
        });
        const paneId = pane?.pane ?? 'none';
        const shown = head.controls.filter(
            (c) => !c.isHoverOnly || this.isHovered,
        );
        /** @param {PressKind} kind */
        const onPress =
            (kind) => (/** @type {any} */ _e, /** @type {any} */ cx) => {
                cx.stop_propagation();
                this.press(kind, pane, isFindOpen);
            };
        return (
            row
                .on_hover((isHovered, cx) => {
                    this.isHovered = isHovered;
                    cx.notify();
                })
                // over the chat a file dropped on its header joins its quill
                .when(view === 'chat' && Boolean(pane?.terminal), (el) =>
                    el.on_drop((e) =>
                        setShared(CHAT_DROP, {
                            address: pane?.terminal,
                            paths: e?.paths ?? [],
                            time: Date.now(),
                        }),
                    ),
                )
                .when(view === 'terminal' && Boolean(pane), (el) =>
                    el.on_click(() => run('pane.focus', { pane: pane?.pane })),
                )
                // T7: a new tab and the side panels open the row at its left, 4 px apart
                .children(
                    shown
                        .filter((c) => LEFT_KINDS.includes(c.kind))
                        .map((c) =>
                            controlButton(t, c, paneId, onPress(c.kind)),
                        ),
                )
                // no name or folder: the antenna and the tab already say both (dima, 8 Dec 23:32)
                .child(div().flex_1())
                .when(head.status !== null, (el) =>
                    el.child(statusMark(t, head.status)),
                )
                // the rest close it at its right, 6 px apart, the switch last
                .child(
                    h_flex()
                        .flex_none()
                        .gap(6)
                        .items_center()
                        .children(
                            shown
                                .filter((c) => !LEFT_KINDS.includes(c.kind))
                                .map((c) =>
                                    controlButton(
                                        t,
                                        c,
                                        paneId,
                                        onPress(c.kind),
                                    ),
                                ),
                        )
                        .when(head.hasSwitch, (el) =>
                            el.child(
                                viewSwitch(
                                    t,
                                    view === 'chat' ? 'chat' : 'terminal',
                                    paneId,
                                    onPress('switch'),
                                ),
                            ),
                        ),
                )
        );
    }
}

/** the pane that draws its tab's buttons: the zoomed one while a pane is zoomed, else the tab's first @param {Pane} pane */
function isTabLead(pane) {
    const tab = panes().filter((x) => x.tab === pane.tab);
    return (tab.find((x) => x.zoomed) ?? tab[0])?.pane === pane.pane;
}

/** blocked asks for him, done is a dot until he looks @param {Theme} t @param {'blocked' | 'done' | null} status */
function statusMark(t, status) {
    if (status === 'blocked')
        return div()
            .flex_none()
            .px(6)
            .h(18)
            .flex()
            .items_center()
            .rounded(5)
            .bg(/** @type {Color} */ (`${t.blocked}26`))
            .text_size(SIZE.label)
            .font_semibold()
            .text_color(t.blocked)
            .child('needs you');
    return div().size(7).flex_none().rounded(4).bg(t.done);
}

/**
 * an icon button, or an icon with its word for a side panel; on shows as selected
 * @param {Theme} t @param {Control} c @param {string} paneId @param {(e: any, cx: any) => void} onClick
 */
function controlButton(t, c, paneId, onClick) {
    const button = h_flex()
        .id(`head-${c.kind}-${paneId}`)
        .h(26)
        .when(c.hasText, (el) => el.px(8).gap(6).text_size(SIZE.secondary))
        .when(!c.hasText, (el) => el.w(26).justify_center())
        .flex_none()
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .text_color(c.isOn ? t.foreground : t.muted)
        .when(c.isOn, (el) => el.bg(t.selected))
        .hover((s) =>
            s.bg(c.isOn ? t.selected : t.hover).text_color(t.foreground),
        )
        .when(!c.hasText && !c.keys, (el) => el.tooltip(c.label))
        // search acts on the press, while the chat's find, closing on that same press outside it, still reads open:
        // a click would land after the close and open it again
        .when(c.kind === 'search', (el) => el.on_mouse_down('left', onClick))
        .when(c.kind !== 'search', (el) => el.on_click(onClick))
        .child(svg(c.icon).size(15))
        .when(c.hasText, (el) => el.child(c.label));
    // a hint with its hotkey is our card, the key as caps (FRM-591, exit line 4)
    return c.keys && !c.hasText
        ? hinted(t, `head-${c.kind}-${paneId}-hint`, button, [c.label, c.keys])
        : button;
}

/**
 * the Chat | Terminal switch: the view shown reads selected, the other one is the press
 * @param {Theme} t @param {'chat' | 'terminal'} here @param {string} paneId @param {(e: any, cx: any) => void} onFlip
 */
function viewSwitch(t, here, paneId, onFlip) {
    /** @param {'chat' | 'terminal'} id @param {string} label */
    const seg = (id, label) =>
        div()
            .id(`head-view-${id}-${paneId}`)
            .px(10)
            .h(22)
            .flex()
            .items_center()
            .rounded(8)
            .text_size(SIZE.small)
            .when(id === here, (el) =>
                el.font_semibold().bg(t.solid).text_color(t.solid_foreground),
            )
            .when(id !== here, (el) =>
                el
                    .text_color(t.muted)
                    .cursor_pointer()
                    .hover((s) => s.text_color(t.foreground))
                    .on_click(onFlip),
            )
            .child(label);
    return h_flex()
        .flex_none()
        .p(2)
        .gap(2)
        .rounded(10)
        .border(1)
        .border_color(t.input)
        .child(seg('chat', 'chat'))
        .child(seg('terminal', 'terminal'));
}
