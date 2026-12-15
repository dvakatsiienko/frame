// x-antenna-settings, the cog's small popup: one row per knob, a switch or a pair of choices; a press saves at once and
// antenna redraws beside it while the popup stays open

import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import {
    POPUP_HEAD_HEIGHT,
    popupHead,
    popupHeadAction,
    segmented,
} from './parts.js';
import { ANTENNA_KNOBS } from './settings.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./main.js').Theme} Theme */

// «Context meter» and its four choices on one row
export const POPUP_WIDTH = 300;
// a switch's row, and a choice's row: T11's switch 34 px tall, 2 px over it and 4 under, the row's own 2 above and below
const SWITCH_ROW = 32;
const CHOICE_ROW = 44;
// the head, every knob's row and the padding: the popup fits its rows exactly
export const POPUP_HEIGHT =
    6 +
    POPUP_HEAD_HEIGHT +
    ANTENNA_KNOBS.reduce(
        (sum, k) => sum + (k.choices ? CHOICE_ROW : SWITCH_ROW),
        0,
    ) +
    6;

/** @param {Theme} t @param {boolean} isOn */
const knobSwitch = (t, isOn) =>
    div()
        .w(26)
        .h(15)
        .flex_none()
        .rounded(8)
        .p(2)
        .flex()
        .items_center()
        .when(isOn, (el) => el.justify_end())
        .bg(isOn ? t.accent : t.input)
        .child(div().size(11).rounded(6).bg(t.background));

/**
 * @param {Theme} t
 * @param {Record<string, unknown>} values
 * @param {(key: string, value: unknown) => void} change
 * @param {() => void} reset every knob back to its default
 */
export function settingsPopup(t, values, change, reset) {
    return v_flex()
        .w_full()
        .p(6)
        .bg(t.popover)
        .text_size(SIZE.secondary)
        .child(
            popupHead(
                t,
                'antenna',
                popupHeadAction(t, 'antenna-reset', 'reset', () => reset()),
            ),
        )
        .children(
            ANTENNA_KNOBS.map((k) => {
                const value = values[k.key];
                const row = h_flex()
                    .id(`knob-${k.key}`)
                    .pl(10)
                    .gap(10)
                    .rounded(7)
                    .items_center()
                    .text_color(t.foreground)
                    .child(div().flex_none().child(k.label));
                if (!k.choices)
                    return row
                        .h(SWITCH_ROW)
                        .pr(8)
                        .cursor_pointer()
                        .hover((el) => el.bg(t.hover))
                        .on_click(() => change(k.key, !value))
                        .child(div().flex_1())
                        .child(knobSwitch(t, value === true));
                // T11's antenna settings: the label, then the switch of its choices filling the row
                return row
                    .h(CHOICE_ROW)
                    .pr(4)
                    .py(2)
                    .child(
                        h_flex()
                            .flex_1()
                            .min_w(0)
                            .mt(2)
                            .mb(4)
                            .mx(4)
                            .child(
                                segmented(
                                    t,
                                    `knob-${k.key}`,
                                    k.choices.map((c) => [c.value, c.label]),
                                    String(value),
                                    (picked) => change(k.key, picked),
                                ),
                            ),
                    );
            }),
        );
}
