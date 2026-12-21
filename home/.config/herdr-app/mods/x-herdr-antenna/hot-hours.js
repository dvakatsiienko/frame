// a thread's own keep-hot cool-off, set from its row's menu (FRM-729 slice H): how many hours of pings only before keep
// hot stops for it; none set, its seat's default holds (the settings row, Clio's seats 24 h), which the stash publishes

import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { emoji } from './emoji-names.js';
import { stepper } from './parts.js';
import { HOT_ASK } from './thread-facts.js';

/** @typedef {import('herdr').Theme} Theme */
/** @typedef {{ hours: number | null, isOwn: boolean }} HotHours `hours`: what the stash counts; null before it says */

// the steps − and + walk, from the hours the thread counts now
const STEPS = [1, 2, 3, 5, 8, 12, 24, 48, 72, 168];
// the stash's own default, for a thread whose stash has not published its hours yet
const UNREAD = 5;
// T11's choice row: the 34 px switch, 2 px over it and 4 under, the row's own 2 above and below
export const HOT_HOURS_ROW_HEIGHT = 44;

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
 * the menu's keep-hot row, drawn only for a thread kept hot, as the ⚙️ popup draws a choice row (T11): its label, then
 * the stepper; − and + ask orbit to write the press, an own value's click gives the thread back to its seat's default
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
    /** @param {-1 | 1} way */
    const press = (way) => {
        const next = hoursStep(hot.hours, way);
        return next === hot.hours ? null : () => ask(next);
    };
    return h_flex()
        .id('an-hot-hours')
        .h(HOT_HOURS_ROW_HEIGHT)
        .pl(10)
        .pr(4)
        .py(2)
        .gap(10)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .child(
            div()
                .flex_none()
                .child(`${emoji('keep-hot')} stops after`),
        )
        .child(
            h_flex()
                .flex_1()
                .min_w(0)
                .mt(2)
                .mb(4)
                .mx(4)
                .justify_end()
                .child(
                    stepper(t, 'an-hot', {
                        isLifted: hot.isOwn,
                        less: press(-1),
                        more: press(1),
                        tips: ['shorter', 'longer'],
                        valuePress: hot.isOwn ? () => ask(null) : undefined,
                        valueTip: hot.isOwn
                            ? 'its own; click for the seat default'
                            : 'the seat default: the settings row, Clio 24 h',
                        word: hoursWord(hot),
                    }),
                ),
        );
}
