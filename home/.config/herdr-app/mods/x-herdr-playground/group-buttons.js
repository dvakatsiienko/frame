// buttons and toggles: everything he presses. herdr gives each its press, its keyboard and its on or off; the look is
// drawn here
import {
    Button,
    Checkbox,
    Link,
    Radio,
    RadioGroup,
    Switch,
    Toggle,
    ToggleGroup,
    h_flex,
} from 'gpui-base';
import { div } from 'gpui-kit';

import { emoji } from './emoji-names.js';
import { SIZE } from './look.js';
import { stateWords } from './part-card.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').NativeElement} NativeElement */

const SIZES = ['small', 'medium', 'large'];
const STYLES = ['bold', 'italic', 'underline'];

/** @param {Theme} t @param {NativeElement} el */
const shaped = (t, el) =>
    el
        .h(30)
        .px(12)
        .flex()
        .items_center()
        .rounded(6)
        .border_1()
        .border_color(t.border)
        .text_size(SIZE.secondary);

/** @param {Theme} t @param {NativeElement} el */
const pressable = (t, el) =>
    el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .active((s) => s.bg(t.selected))
        .focus((s) => s.border_color(t.accent));

export function createButtons() {
    let presses = 0;
    let isChecked = true;
    let isOn = false;
    let size = 'medium';
    /** @type {Set<string>} */
    const styles = new Set(['bold']);

    /** @param {Theme} t */
    const button = (t) => [
        shaped(t, Button.new('primary'))
            .bg(t.solid)
            .border_color(t.solid)
            .text_color(t.solid_foreground)
            .font_semibold()
            .cursor_pointer()
            .hover((s) => s.opacity(0.85))
            .active((s) => s.opacity(0.7))
            .focus((s) => s.border_color(t.accent))
            .on_click((_e, cx) => {
                presses += 1;
                cx.notify();
            })
            .child('solid'),
        pressable(t, shaped(t, Button.new('outline')))
            .on_click((_e, cx) => {
                presses += 1;
                cx.notify();
            })
            .child('outline'),
        pressable(t, shaped(t, Button.new('icon')))
            .px(8)
            .accessibility_label('a button with a picture')
            .tooltip('a short hint')
            .on_click((_e, cx) => {
                presses += 1;
                cx.notify();
            })
            .child(emoji('tick')),
        shaped(t, Button.new('off')).disabled(true).opacity(0.5).child('off'),
        stateWords(t, `pressed ${presses} times`),
    ];

    /** @param {Theme} t */
    const checkbox = (t) => [
        Checkbox.new('checkbox')
            .checked(isChecked)
            .on_change((next, cx) => {
                isChecked = next;
                cx.notify();
            })
            .flex()
            .items_center()
            .gap(8)
            .cursor_pointer()
            .text_size(SIZE.secondary)
            .child(
                div()
                    .w(18)
                    .h(18)
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(4)
                    .border_1()
                    .border_color(isChecked ? t.accent : t.input)
                    .when(isChecked, (el) =>
                        el.bg(t.accent).text_color(t.accent_foreground),
                    )
                    .child(isChecked ? '✓' : ''),
            )
            .child(isChecked ? 'ticked' : 'not ticked'),
    ];

    /** the knob slides by herdr's own motion @param {Theme} t */
    const toggleSwitch = (t) => [
        Switch.new('switch')
            .checked(isOn)
            .on_change((next, cx) => {
                isOn = next;
                cx.notify();
            })
            .accessibility_label('a switch')
            .relative()
            .w(40)
            .h(24)
            .rounded_full()
            .cursor_pointer()
            .bg(isOn ? t.accent : t.input)
            .child(
                div()
                    .absolute()
                    .top(3)
                    .left(isOn ? 19 : 3)
                    .w(18)
                    .h(18)
                    .rounded_full()
                    .bg(t.background)
                    .transition('left', 150),
            ),
        stateWords(t, isOn ? 'on' : 'off'),
    ];

    /** @param {Theme} t */
    const radio = (t) => [
        RadioGroup.new('sizes')
            .flex()
            .gap(16)
            .children(
                SIZES.map((name) =>
                    Radio.new(`size-${name}`)
                        .checked(size === name)
                        .on_change((_on, cx) => {
                            size = name;
                            cx.notify();
                        })
                        .flex()
                        .items_center()
                        .gap(6)
                        .cursor_pointer()
                        .text_size(SIZE.secondary)
                        .child(
                            div()
                                .w(16)
                                .h(16)
                                .flex()
                                .items_center()
                                .justify_center()
                                .rounded_full()
                                .border_1()
                                .border_color(
                                    size === name ? t.accent : t.input,
                                )
                                .when(size === name, (el) =>
                                    el.child(
                                        div()
                                            .w(8)
                                            .h(8)
                                            .rounded_full()
                                            .bg(t.accent),
                                    ),
                                ),
                        )
                        .child(name),
                ),
            ),
    ];

    /** @param {Theme} t */
    const toggles = (t) => [
        ToggleGroup.new('styles')
            .flex()
            .gap(6)
            .children(
                STYLES.map((name) =>
                    pressable(t, shaped(t, Toggle.new(`style-${name}`)))
                        .pressed(styles.has(name))
                        .when(styles.has(name), (el) =>
                            el.bg(t.selected).font_semibold(),
                        )
                        .on_change((next, cx) => {
                            if (next) styles.add(name);
                            else styles.delete(name);
                            cx.notify();
                        })
                        .child(name),
                ),
            ),
    ];

    /** @param {Theme} t */
    const link = (t) => [
        h_flex().child(
            Link.new('link')
                .href('https://herdr.dev')
                .cursor_pointer()
                .text_size(SIZE.secondary)
                .text_color(t.accent)
                .hover((s) => s.opacity(0.8))
                .child('opens herdr.dev in the browser'),
        ),
    ];

    return {
        id: 'buttons',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: button(t),
                name: 'Button',
                what: 'rest, hover, pressed, with a hint, switched off',
            },
            {
                live: checkbox(t),
                name: 'Checkbox',
                what: 'ticked or not; the box and the mark are drawn by us',
            },
            {
                live: toggleSwitch(t),
                name: 'Switch',
                what: 'on or off, the knob slides',
            },
            {
                live: radio(t),
                name: 'Radio group',
                what: 'one of a few',
            },
            {
                live: toggles(t),
                name: 'Toggle group',
                what: 'buttons that stay down, any number at once',
            },
            {
                live: link(t),
                name: 'Link',
                what: 'a press opens a web page',
            },
        ],
        title: 'Buttons and toggles',
    };
}
