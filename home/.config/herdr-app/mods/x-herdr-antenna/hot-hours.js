// a thread's own keep-hot cool-off, set from its row's menu (FRM-729 slice H): how many hours of pings only before keep
// hot stops for it; none set, its seat's default holds (5 h, Clio's seats 24 h, both in the stash's settings)

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { HOT_ASK } from './thread-facts.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('herdr').Theme} Theme */

// the steps − and + walk; a first press starts from the stash's own default, 5 h
const STEPS = [1, 2, 3, 5, 8, 12, 24, 48, 72, 168];
const START = 5;
export const HOT_HOURS_ROW_HEIGHT = 31;

/** the next own value one step shorter or longer; the ends hold @param {number | null} hours @param {-1 | 1} way */
export function hoursStep(hours, way) {
    const from = hours ?? START;
    const next =
        way > 0 ? STEPS.find((h) => h > from) : STEPS.findLast((h) => h < from);
    return next ?? from;
}

/** the value the row shows @param {number | null} hours */
export const hoursWord = (hours) => (hours === null ? 'default' : `${hours} h`);

/**
 * the menu's keep-hot row, drawn only for a thread kept hot: − and + ask orbit to write the press, the value resets
 * @param {Theme} t
 * @param {{ sid: string, hours: number | null }} hot
 * @param {(hours: number | null) => void} shown what the row shows until the menu closes
 * @param {(key: string, value: unknown) => void} setShared
 */
export function hotHoursRow(t, hot, shown, setShared) {
    /** @param {number | null} hours */
    const ask = (hours) => {
        shown(hours);
        setShared(HOT_ASK, { at: Date.now(), hours, on: true, sid: hot.sid });
    };
    /** @param {string} id @param {string} label @param {string} tip @param {() => void} press */
    const button = (id, label, tip, press) =>
        div()
            .id(id)
            .size(22)
            .flex()
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(6)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .tooltip(tip)
            .on_click((_e, cx) => {
                cx.stop_propagation();
                press();
            })
            .child(label);
    return h_flex()
        .id('an-hot-hours')
        .h(HOT_HOURS_ROW_HEIGHT)
        .px(8)
        .gap(6)
        .items_center()
        .text_color(t.foreground)
        .child(div().flex_none().child('🔥'))
        .child(div().flex_1().text_color(t.muted).child('stops after'))
        .child(
            button('an-hot-less', '−', 'shorter', () =>
                ask(hoursStep(hot.hours, -1)),
            ),
        )
        .child(
            div()
                .id('an-hot-value')
                .min_w(48)
                .flex()
                .justify_center()
                .text_size(SIZE.label)
                .when(hot.hours !== null, (el) =>
                    el
                        .cursor_pointer()
                        .hover((s) => s.text_color(t.muted))
                        .on_click((_e, cx) => {
                            cx.stop_propagation();
                            ask(null);
                        }),
                )
                .tooltip(
                    hot.hours === null
                        ? 'the default from settings, Clio 24 h'
                        : 'back to the seat default',
                )
                .child(hoursWord(hot.hours)),
        )
        .child(
            button('an-hot-more', '+', 'longer', () =>
                ask(hoursStep(hot.hours, 1)),
            ),
        );
}
