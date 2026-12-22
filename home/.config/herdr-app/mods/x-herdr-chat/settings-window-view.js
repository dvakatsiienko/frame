// the settings window as drawn: the card, its head over both columns, the page list, a page's rows
import { h_flex, v_flex } from 'gpui-base';
import { div, image, svg } from 'gpui-kit';

import { hinted } from './hint.js';
import { ICONS } from './icons.js';
import { pages, rowWords } from './settings-model.js';
import { escapeAct } from './settings-page.js';
import { control, noteBox } from './settings-window-control.js';
import { keysPage } from './settings-window-keys.js';
import { TEXT, heading, ink } from './settings-window-look.js';

/** @typedef {import('./settings-model.js').Page} Page */
/** @typedef {import('./settings-model.js').Row} Row */
/** @typedef {import('./settings-window.js').WindowState} WindowState */

const CARD_MAX_H = 852;
// the board's head: 56 of row and its 1 px hairline
const HEAD_H = 57;
const NAV_W = 220;
const PAGE_X = 28;

/** @param {any} t @param {WindowState} w */
export function settingsWindow(t, w) {
    const page =
        pages.find((p) => p.id === w.page) ?? /** @type {Page} */ (pages[0]);
    const card = v_flex()
        .id('chat-settings')
        .w_full()
        .h_full()
        .max_h(CARD_MAX_H)
        .min_h(0)
        .rounded(14)
        .border_1()
        .border_color(ink(t, '2e'))
        .bg(t.popover)
        .shadow_lg()
        .overflow_hidden()
        // a click inside stays inside: only one beside the card closes it. one that lands off a box takes the keyboard
        // back, so Esc closes again after a click elsewhere in herdr took it (FRM-753, his wisp 16:29)
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
            cx.stop_propagation();
            if (!w.heldBox() && !w.recording) w.windowKeys.focus();
        })
        .child(head(t, w, page))
        .child(
            h_flex()
                .w_full()
                .flex_1()
                .min_h(0)
                .items_start()
                .child(nav(t, w, page.id))
                .child(content(t, w, page)),
        );
    return w.tab.window(
        div()
            .id('chat-settings-root')
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .track_focus(w.windowKeys)
            // a window drags by any press it does not stop: this card never moves under a click
            .on_mouse_down(
                'left',
                (/** @type {any} */ _e, /** @type {any} */ cx) =>
                    cx.stop_propagation(),
            )
            .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
                if (e.keystroke !== 'escape') return;
                if (escapeAct(w.recording) === 'close') w.close();
                else w.recordKey('escape', cx);
                cx.stop_propagation();
            })
            .on_click(() => w.close())
            .child(card),
    );
}

/** the one head over both columns: it never scrolls, so ✕ is always in reach @param {any} t @param {WindowState} w @param {Page} page */
function head(t, w, page) {
    /** @param {string} text */
    const word = (text) =>
        div()
            .text_size(16)
            .font_semibold()
            .text_color(t.foreground)
            .child(text);
    return h_flex()
        .w_full()
        .h(HEAD_H)
        .flex_none()
        .child(
            h_flex()
                .w(NAV_W)
                .h_full()
                .flex_none()
                .items_center()
                .px(16)
                .gap(10)
                .bg(ink(t, '09'))
                .border_r(1)
                .border_color(ink(t, '1f'))
                .child(
                    image('mods/x-herdr-chat/settings-mark.svg')
                        .size(22)
                        .flex_none(),
                )
                .child(word('settings')),
        )
        .child(
            h_flex()
                .flex_1()
                .min_w(0)
                .h_full()
                .items_center()
                .border_b(1)
                .border_color(ink(t, '1f'))
                .child(
                    div().flex_1().min_w(0).px(PAGE_X).child(word(page.title)),
                )
                .child(
                    hinted(
                        t,
                        'chat-settings-close-hint',
                        div()
                            .id('chat-settings-close')
                            .size(28)
                            .mr(16)
                            .flex_none()
                            .flex()
                            .items_center()
                            .justify_center()
                            .rounded(6)
                            .text_color(t.muted)
                            .cursor_pointer()
                            .hover((/** @type {any} */ x) =>
                                x.bg(t.hover).text_color(t.foreground),
                            )
                            .on_click(() => w.close())
                            .child(svg(ICONS.close).size(15)),
                        ['close', ['esc']],
                    ),
                ),
        );
}

/** @param {any} t @param {WindowState} w @param {string} at */
function nav(t, w, at) {
    return (
        v_flex()
            .flex_none()
            .w(NAV_W)
            .h_full()
            // each item carries a 1.5 ring outside its 32 px fill, as the board's box-shadow: the padding and gap give it back
            .px(8.5)
            .pt(1.5)
            .pb(14)
            .gap(1)
            .bg(ink(t, '09'))
            .border_r(1)
            .border_color(ink(t, '1f'))
            .children(
                pages.map((p) => {
                    const isOn = p.id === at;
                    return h_flex()
                        .id(`chat-settings-nav-${p.id}`)
                        .h(35)
                        .gap(10)
                        .px(10)
                        .flex_none()
                        .items_center()
                        .rounded(9.5)
                        .border(1.5)
                        .border_color(isOn ? t.foreground : '#00000000')
                        .bg(isOn ? t.popover : '#00000000')
                        .when(!isOn, (/** @type {any} */ el) =>
                            el
                                .cursor_pointer()
                                .hover((/** @type {any} */ x) => x.bg(t.hover)),
                        )
                        .on_click(
                            (/** @type {any} */ _e, /** @type {any} */ cx) =>
                                w.pickPage(p.id, cx),
                        )
                        .child(
                            // the board's 15 px emoji draws 14 wide in a 19 advance; herdr draws emoji larger, so 11.3 matches its glyph
                            div()
                                .w(19)
                                .flex_none()
                                .text_size(11.3)
                                .child(p.icon),
                        )
                        .child(
                            div()
                                .flex_1()
                                .text_size(14)
                                .line_height('17px')
                                .text_color(isOn ? t.foreground : t.muted)
                                .when(isOn, (/** @type {any} */ el) =>
                                    el.font_semibold(),
                                )
                                .child(p.title),
                        );
                }),
            )
            // T9's and T22's foot: orbit's line trout over its waves, facing left as the boards draw it, 168 wide in ink at 26 %
            .child(
                div()
                    .mt_auto()
                    .flex()
                    .justify_center()
                    .child(
                        svg('mods/x-herdr-chat/settings-trout.svg')
                            .w(168)
                            .h(120)
                            .text_color(t.foreground)
                            .opacity(0.26),
                    ),
            )
    );
}

/** @param {any} t @param {WindowState} w @param {Page} page */
function content(t, w, page) {
    const body =
        page.id === 'keys'
            ? keysPage(t, w)
            : page.groups.flatMap((g, i) => [
                  heading(t, g.heading, i === 0),
                  ...g.rows.map((r) => row(t, w, r)),
              ]);
    return div()
        .relative()
        .flex_1()
        .min_w(0)
        .h_full()
        .child(
            v_flex()
                .id(`chat-settings-body-${page.id}`)
                .size_full()
                .overflow_y_scroll()
                .track_scroll(/** @type {any} */ (w.scrolls.get(page.id)))
                .px(PAGE_X)
                .pb(22)
                .children(body),
        );
}

/** one setting: its name and its line, when it has one, on the left, the control on the right; a note box under all of it
 * @param {any} t @param {WindowState} w @param {Row} r */
function row(t, w, r) {
    const words = rowWords(r, w.values);
    // a change that was not saved says why, in place of the row's line
    const note = w.notes[r.key];
    const line = note ?? words.why;
    const isText = r.control.kind === 'text';
    return (
        v_flex()
            .w_full()
            .gap(10)
            .py(12)
            // a set min height drops the row's own content floor: without flex_none the list shrinks long rows into each other
            .flex_none()
            .min_h(65)
            .justify_center()
            .border_b(1)
            .border_color(ink(t, '1f'))
            .child(
                h_flex()
                    .w_full()
                    .gap(16)
                    .items_center()
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w(0)
                            .gap(2)
                            .child(
                                div()
                                    .text_size(14)
                                    .line_height('17px')
                                    .font_medium()
                                    .text_color(t.foreground)
                                    .child(words.title),
                            )
                            .when(Boolean(line), (/** @type {any} */ el) =>
                                el.child(
                                    div()
                                        .text_size(TEXT.label)
                                        .line_height('18px')
                                        .text_color(note ? t.blocked : t.dim)
                                        .when(
                                            Boolean(note),
                                            (/** @type {any} */ x) =>
                                                x.font_semibold(),
                                        )
                                        .child(line ?? ''),
                                ),
                            ),
                    )
                    .when(!isText, (/** @type {any} */ el) =>
                        el.child(
                            w.tab.stop(
                                div()
                                    .id(`chat-settings-stop-${r.key}`)
                                    .relative()
                                    .flex_none()
                                    .child(control(t, w, r)),
                                tabRing(t),
                                r,
                            ),
                        ),
                    ),
            )
            .when(isText, (/** @type {any} */ el) =>
                el.child(
                    noteBox(
                        t,
                        w,
                        r,
                        r.control.kind === 'text' ? r.control.needs : [],
                    ),
                ),
            )
    );
}

/** the ring on a control Tab landed on, 3 px clear of it @param {any} t */
const tabRing = (t) =>
    div()
        .absolute()
        .top(-4.5)
        .right(-4.5)
        .bottom(-4.5)
        .left(-4.5)
        .rounded(12)
        .border(1.5)
        .border_color(t.foreground);
