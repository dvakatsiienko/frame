// a «You should know» note's bubble (FRM-717): folded, one line; open, a head that folds it back over the note's words,
// which wrap inside the bubble (W8, W9). the head is a stop in the chat's Tab ring: Enter and Space fold and open it as
// a press does
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { tint } from './tint.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').Element} Element */
/** @typedef {import('gpui-kit').FocusHandle} FocusHandle */

// a press on an open note's head, the one place that folds it: a press in its words selects them
export const SIDE_FOLD = 'side-fold';
const SIDE_KEYS = 'XChatSideNote';
const PRESS = 'x_herdr_chat_side_press';
const TAB = 'x_herdr_chat_side_tab';
const BACK = 'x_herdr_chat_side_back';
const STOP = 'side:';

/** a note's stop in the Tab ring @param {string} id its row's id */
export const sideStop = (id) => `${STOP}${id}`;
/** the note row a stop names, null for any other stop @param {string | null} stop */
export const sideOfStop = (stop) =>
    stop?.startsWith(STOP) ? stop.slice(STOP.length) : null;

/** @param {import('gpui-kit').Context} cx */
export function bindSideKeys(cx) {
    cx.bind_keys([
        { action: PRESS, context: SIDE_KEYS, keystroke: 'enter' },
        { action: PRESS, context: SIDE_KEYS, keystroke: 'space' },
        { action: TAB, context: SIDE_KEYS, keystroke: 'tab' },
        { action: BACK, context: SIDE_KEYS, keystroke: 'shift-tab' },
    ]);
}

// the most notes near the view that are Tab stops at once; their handles are made at start, never in a draw or a timer
const STOPS_MAX = 12;

/** the notes near the view, each with a focus handle its head tracks, in the list's order */
export function createSideKeys() {
    /** the handles no note holds @type {FocusHandle[]} */
    let free = [];
    /** each note's own handle while it stays near the view, so the keyboard never moves to another note @type {Map<string, FocusHandle>} */
    const held = new Map();
    /** @type {string[]} */
    let order = [];
    return {
        clear() {
            free.push(...held.values());
            held.clear();
            order = [];
        },
        /** a note that left the view hands its handle back; one that came takes a free one; past the pool a note is no
         * stop @param {readonly string[]} ids */
        keep(ids) {
            const near = new Set(ids);
            for (const [id, handle] of held)
                if (!near.has(id)) {
                    held.delete(id);
                    free.push(handle);
                }
            for (const id of ids) {
                const handle = held.has(id) ? null : free.shift();
                if (handle) held.set(id, handle);
            }
            order = ids.filter((id) => held.has(id));
        },
        /** @param {string} id */
        of: (id) => held.get(id) ?? null,
        /** @param {import('gpui-kit').Context} cx */
        start(cx) {
            free = Array.from({ length: STOPS_MAX }, () => cx.focus_handle());
        },
        /** their stops in the Tab ring, top to bottom */
        stops: () => order.map(sideStop),
    };
}

/**
 * the head with its keys: Enter and Space toggle the note, Tab and shift-Tab ask the ring for the next stop
 * @param {Element} head @param {FocusHandle | null} handle
 * @param {{ toggle: (cx: import('gpui-kit').Context) => void, tab: (isBack: boolean) => void }} on
 */
export const sideKeyed = (head, handle, on) =>
    handle
        ? head
              .key_context(SIDE_KEYS)
              .track_focus(handle)
              .on_action(PRESS, (_e, cx) => on.toggle(cx))
              .on_action(TAB, () => on.tab(false))
              .on_action(BACK, () => on.tab(true))
        : head;

/**
 * what the bubble holds: folded, its mark, tag and line on one line; open, a head that folds it over its words
 * @param {Row} row @param {Theme} t @param {Element | null} words its text views, open only
 * @param {(head: Element) => Element} keyed the head as he presses it @param {boolean} [isFocused] his keyboard is on it
 */
export function sideFace(row, t, words, keyed, isFocused = false) {
    const hue = t.working;
    const head = h_flex()
        .w_full()
        .min_w(0)
        .gap(6)
        .items_center()
        .px(2)
        .rounded(6)
        .border(2)
        .border_color(isFocused ? t.accent : tint(t.background, '00'))
        .cursor_pointer()
        .text_size(12)
        .text_color(t.muted)
        .child('💡')
        .child(
            div()
                .flex_none()
                .text_color(hue)
                .child(row.side?.tag ?? 'Heads up'),
        );
    if (!words)
        return keyed(
            head.child(div().min_w(0).truncate().child(`· ${row.text}`)),
        );
    return v_flex()
        .w_full()
        .min_w(0)
        .gap(6)
        .child(keyed(head.child(div().text_color(t.dim).child('▴'))))
        .child(words);
}

/**
 * the bubble: open, a column whose words wrap inside its right edge, never a row that lets them run past it (W8)
 * @param {Row} row @param {Theme} t @param {number} most the widest a bubble may be
 * @param {Element | import('gpui-kit').Entity} inside
 */
export function sideFrame(row, t, most, inside) {
    const hue = t.working;
    const isOpen = row.look !== 'fold';
    return (
        (isOpen ? v_flex() : h_flex())
            .max_w(most)
            .min_w(0)
            .rounded(8)
            .bg(tint(hue, '14'))
            .border_l_3()
            .border_color(tint(hue, 'b3'))
            // open, a set width: sized by its words alone, the bubble took their one-line width and clipped them (W10)
            .when(isOpen, (el) => el.w_full().px(10).py(6))
            .when(!isOpen, (el) =>
                el
                    .px(8)
                    .py(1)
                    .hover((st) => st.bg(tint(hue, '24'))),
            )
            .child(inside)
    );
}
