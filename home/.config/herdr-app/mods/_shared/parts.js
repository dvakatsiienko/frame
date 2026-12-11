// the small parts every herdr block draws the same way (FRM-591 B): the model with its effort as five dots, and a
// hotkey as key caps, a chord joined by «+» (dima, 11 Dec); colours come from theme(), sizes from ui-type
import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { SIZE, sans } from './ui-type.js';

const EFFORT_STEPS = ['low', 'medium', 'high', 'xhigh', 'max'];

/**
 * the model's name and five ink dots filled to its effort, one width at every level
 * @param {Record<string, any>} t @param {string} model @param {string | null} effort
 */
export function modelPill(t, model, effort) {
    const level = effort ? EFFORT_STEPS.indexOf(effort) + 1 : 0;
    return h_flex()
        .flex_none()
        .h(20)
        .px(8)
        .gap(6)
        .items_center()
        .rounded(10)
        .border_1()
        .border_color(t.border)
        .bg(t.raised)
        .font_family(sans())
        .text_size(SIZE.label)
        .text_color(t.muted)
        .tooltip(effort ? `${model}, ${effort} effort` : model)
        .child(model)
        .when(level > 0, (pill) =>
            pill.child(
                h_flex()
                    .gap(2)
                    .items_center()
                    .children(
                        EFFORT_STEPS.map((_, i) =>
                            div()
                                .size(5)
                                .rounded_full()
                                .bg(i < level ? t.foreground : t.border),
                        ),
                    ),
            ),
        );
}

/**
 * a hotkey as key caps: a chord's keys joined by «+», a sequence's keys side by side
 * @param {Record<string, any>} t @param {string[]} keys @param {{ isSequence?: boolean }} [opts]
 */
export function keyCaps(t, keys, { isSequence = false } = {}) {
    const cap = (/** @type {string} */ key) =>
        div()
            .flex_none()
            .min_w(20)
            .h(20)
            .px(5)
            .flex()
            .items_center()
            .justify_center()
            .rounded(5)
            .border_1()
            .border_color(t.border)
            .bg(t.raised)
            .font_family(sans())
            .text_size(SIZE.label)
            .text_color(t.foreground)
            .child(key);
    return h_flex()
        .flex_none()
        .gap(3)
        .items_center()
        .children(
            keys.flatMap((key, i) =>
                i === 0 || isSequence
                    ? [cap(key)]
                    : [
                          div()
                              .text_size(SIZE.label)
                              .text_color(t.dim)
                              .child('+'),
                          cap(key),
                      ],
            ),
        );
}
