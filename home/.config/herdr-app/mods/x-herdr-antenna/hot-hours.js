// a thread's own keep-hot cool-off, set from its row's menu (FRM-729 slice H): how many hours of pings only before keep
// hot stops for it; none set, its seat's default holds (the settings row, Clio's seats 24 h), which the stash publishes

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { HOT_ASK } from './thread-facts.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('herdr').Theme} Theme */
/** @typedef {{ hours: number | null, isOwn: boolean }} HotHours `hours`: what the stash counts; null before it says */

// the steps − and + walk, from the hours the thread counts now
const STEPS = [1, 2, 3, 5, 8, 12, 24, 48, 72, 168];
// the stash's own default, for a thread whose stash has not published its hours yet
const UNREAD = 5;
export const HOT_HOURS_ROW_HEIGHT = 31;

/** the next own value one step shorter or longer; the ends hold @param {number | null} hours @param {-1 | 1} way */
export function hoursStep(hours, way) {
    const from = hours ?? UNREAD;
    const next =
        way > 0 ? STEPS.find((h) => h > from) : STEPS.findLast((h) => h < from);
    return next ?? from;
}

/** the value the row shows @param {HotHours} hot */
export const hoursWord = ({ hours, isOwn }) =>
    hours === null ? '…' : isOwn ? `${hours} h` : `${hours} h default`;

/**
 * the menu's keep-hot row, drawn only for a thread kept hot: − and + ask orbit to write the press; an own value's click
 * gives the thread back to its seat's default
 * @param {Theme} t
 * @param {HotHours & { sid: string }} hot
 * @param {(shown: HotHours) => void} shown what the row shows until the menu closes
 * @param {(key: string, value: unknown) => void} setShared
 */
export function hotHoursRow(t, hot, shown, setShared) {
    /** @param {number | null} hours null: back to the seat's default */
    const ask = (hours) => {
        shown(
            hours === null
                ? { hours: null, isOwn: false }
                : { hours, isOwn: true },
        );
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
                .when(!hot.isOwn, (el) => el.text_color(t.muted))
                .when(hot.isOwn, (el) =>
                    el
                        .cursor_pointer()
                        .hover((s) => s.text_color(t.muted))
                        .on_click((_e, cx) => {
                            cx.stop_propagation();
                            ask(null);
                        }),
                )
                .tooltip(
                    hot.isOwn
                        ? 'its own; click for the seat default'
                        : 'the seat default: the settings row, Clio 24 h',
                )
                .child(hoursWord(hot)),
        )
        .child(
            button('an-hot-more', '+', 'longer', () =>
                ask(hoursStep(hot.hours, 1)),
            ),
        );
}
