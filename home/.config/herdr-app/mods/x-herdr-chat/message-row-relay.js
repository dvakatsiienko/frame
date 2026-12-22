// a message between threads as a row draws it: its bubble on its direction's side, folded to one line or open
import { h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';

import { ICONS } from './icons.js';
import { clockOf, firstWords } from './relay.js';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {import('./chat-types.js').Theme} Theme */

// a press on an open relay's head, the one place that folds it: a press in its words selects them
export const RELAY_FOLD = 'relay-fold';

/**
 * a message between threads (FRM-580): the special bubbles' frame in its direction's hue, on the side its words
 * say: «sent to» on the right like his own bubbles, «from» on the left like replies (his pick c, 3 Dec 19:15);
 * folded, one line; open, a head that folds it and the whole message
 * @param {Row} row @param {Theme} t @param {() => any} openView its head and words, drawn only while open
 */
export function relayRow(row, t, openView) {
    const { ground, edge, isOut } = relayLook(row, t);
    const isOpen = row.look !== 'fold';
    // T's «messages between threads»: in on the left on sky blue, out on the right on lilac, 86 % wide, one
    // folded 30 px line that opens to the whole text
    const bubble = v_flex()
        .w('86%')
        .min_w(0)
        .pl(12)
        .pr(8)
        .rounded(8)
        .bg(ground)
        .border(1)
        .border_color(edge)
        .child(isOpen ? openView() : relayHead(row, t, false));
    return h_flex()
        .w_full()
        .when(isOut, (el) => el.justify_end())
        .child(bubble);
}

/**
 * a relay's 30 px line: «from» or «to», the thread's name bold, its first words while folded, the send's state, the
 * time and a fold mark
 * @param {Row} row @param {Theme} t @param {boolean} isOpen
 */
function relayHead(row, t, isOpen) {
    const { label, name, state } = relayLook(row, t);
    return h_flex()
        .h(30)
        .gap(8)
        .items_center()
        .cursor_pointer()
        .text_size(13)
        .text_color(t.foreground)
        .child(div().flex_none().text_color(t.dim).child(label))
        .child(div().flex_none().font_semibold().child(name))
        .child(
            div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(isOpen ? '' : firstWords(row.text)),
        )
        .children(state ? [state] : [])
        .child(
            div()
                .flex_none()
                .text_size(12)
                .text_color(t.dim)
                .child(clockOf(row.at)),
        )
        .child(
            svg(isOpen ? ICONS.fold : ICONS.chevron)
                .flex_none()
                .size(13)
                .text_color(t.dim),
        );
}

/**
 * an open relay's head, which folds it, over its whole message at 14/22
 * @param {Row} row @param {Theme} t @param {any} words its text view
 * @param {import('./message-body.js').Pressing} pressing
 */
export function relayOpen(row, t, words, pressing) {
    return v_flex()
        .pb(8)
        .child(pressing(relayHead(row, t, true), RELAY_FOLD))
        .child(words);
}

/**
 * what tells a relay apart: in, «from» another thread on sky blue; out, «to» one on lilac; a send not yet answered
 * or refused says so (T's «not delivered» has no try again: herdr holds no door to send it again)
 * @param {Row} row @param {Theme} t
 */
function relayLook(row, t) {
    const relay = row.relay;
    const isOut = relay?.dir === 'out';
    const state =
        relay?.dir !== 'out' || relay.state === 'sent'
            ? null
            : relay.state === 'failed'
              ? div()
                    .flex_none()
                    .text_size(12)
                    .font_semibold()
                    .text_color(t.ansi1)
                    .child('not delivered')
              : div()
                    .flex_none()
                    .text_size(12)
                    .text_color(t.dim)
                    .child('sending');
    return {
        edge: isOut
            ? (t.band_edge ?? t.border)
            : (t.message_in_edge ?? t.border),
        ground: isOut
            ? (t.band_ground ?? t.raised)
            : (t.message_in_ground ?? t.raised),
        isOut,
        label: isOut ? 'to' : 'from',
        name: (isOut ? relay?.to : relay?.from) ?? 'another thread',
        state,
    };
}
