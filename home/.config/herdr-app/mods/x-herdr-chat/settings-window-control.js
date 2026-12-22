// the control at the right of a settings row, one per kind, and a note's box under its row
import { Input, Textarea, h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { focusBorder } from './focus-ring.js';
import { stepper } from './parts.js';
import { pressButton } from './press-button.js';
import { nextStep, noteHint, noteStored } from './settings-store.js';
import { TEXT, ink } from './settings-window-look.js';

/** @typedef {import('./settings-model.js').Row} Row */
/** @typedef {import('./settings-window.js').WindowState} WindowState */

/** @param {any} t @param {WindowState} w @param {Row} r */
export function control(t, w, r) {
    const value = w.values[r.key] ?? r.default;
    const c = r.control;
    const word = w.wordBoxes.get(r.key);
    if (c.kind === 'word' && word)
        return (
            div()
                .id(`chat-settings-${r.key}`)
                .w(240)
                // the board's 30 for one line; a long text grows the box, never spills over the rows under it
                .min_h(30)
                .py(3)
                .px(10)
                .flex()
                .flex_col()
                .justify_center()
                .rounded(8)
                .border_1()
                .border_color(focusBorder(w.boxFocus === word, t, t.input))
                .bg(t.popover)
                .text_size(TEXT.body)
                .child(Input.new(word))
        );
    // the word box's shape, as wide as its longest number, its unit beside it
    if (c.kind === 'number' && word)
        return h_flex()
            .gap(8)
            .items_center()
            .text_size(TEXT.body)
            .child(
                div()
                    .id(`chat-settings-${r.key}`)
                    .w(56)
                    .h(30)
                    .px(10)
                    .flex()
                    .flex_col()
                    .justify_center()
                    .rounded(8)
                    .border_1()
                    .border_color(focusBorder(w.boxFocus === word, t, t.input))
                    .bg(t.popover)
                    .cursor_text()
                    .tooltip(
                        `${c.min}–${c.max} ${c.unit}, default ${r.default}; Enter keeps it`,
                    )
                    .child(Input.new(word)),
            )
            .child(div().text_color(t.muted).child(c.unit));
    if (c.kind === 'emoji' && word)
        return div()
            .id(`chat-settings-${r.key}`)
            .w(56)
            .px(8)
            .py(4)
            .rounded(6)
            .border_1()
            .border_color(focusBorder(w.boxFocus === word, t, t.input))
            .bg(t.popover)
            .text_size(TEXT.heading)
            .tooltip('one emoji; Enter keeps it, empty brings the default back')
            .child(Input.new(word));
    if (c.kind === 'toggle') {
        const isOn = value === true;
        // shepherdr's switch: the accent track with the knob at the right when on
        return div()
            .id(`chat-settings-${r.key}`)
            .w(36)
            .h(20)
            .flex_none()
            .rounded(10)
            .p(2)
            .flex()
            .bg(isOn ? t.accent : ink(t, '29'))
            .when(isOn, (/** @type {any} */ el) => el.justify_end())
            .cursor_pointer()
            .tooltip(isOn ? 'on · press to turn off' : 'off · press to turn on')
            .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
                cx.stop_propagation();
                w.change(r.key, !isOn, cx);
            })
            .child(
                div()
                    .w(16)
                    .h(16)
                    .rounded(8)
                    .bg(isOn ? t.accent_foreground : t.popover)
                    .when(!isOn, (/** @type {any} */ el) =>
                        el.border_1().border_color(ink(t, '4d')),
                    ),
            );
    }
    if (c.kind === 'choice')
        // shepherdr's segmented control: each option as wide as its words, the picked one lifted
        // each option's 1.5 ring sits outside its 26 px fill, as the board's box-shadow: the padding and gap give it back
        return h_flex()
            .h(32)
            .flex_none()
            .p(1.5)
            .gap(1)
            .rounded(9)
            .bg(ink(t, '12'))
            .children(
                c.options.map((o) => {
                    const isOn = o.value === value;
                    return h_flex()
                        .id(`chat-settings-${r.key}-${o.label}`)
                        .h_full()
                        .px(10)
                        .flex_none()
                        .items_center()
                        .justify_center()
                        .rounded(7.5)
                        .border(1.5)
                        .whitespace_nowrap()
                        .text_size(TEXT.body)
                        .when(isOn, (/** @type {any} */ el) =>
                            el
                                .bg(t.popover)
                                .border_color(t.foreground)
                                .text_color(t.foreground)
                                .font_semibold(),
                        )
                        .when(!isOn, (/** @type {any} */ el) =>
                            el
                                .border_color('#00000000')
                                .text_color(t.muted)
                                .cursor_pointer()
                                .hover((/** @type {any} */ x) =>
                                    x.text_color(t.foreground),
                                )
                                .on_click(
                                    (
                                        /** @type {any} */ _e,
                                        /** @type {any} */ cx,
                                    ) => {
                                        cx.stop_propagation();
                                        w.change(r.key, o.value, cx);
                                    },
                                ),
                        )
                        .when(Boolean(o.swatch), (/** @type {any} */ el) =>
                            el.gap(6).child(
                                div()
                                    .size(10)
                                    .rounded(5)
                                    .bg(t[/** @type {string} */ (o.swatch)]),
                            ),
                        )
                        .child(o.label);
                }),
            );
    if (c.kind !== 'stepper') return div();
    const n = Number(value);
    /** @param {1 | -1} way */
    const press = (way) => {
        const next = nextStep(c, n, way);
        return next < c.min || next > c.max
            ? null
            : (/** @type {any} */ cx) => w.change(r.key, next, cx);
    };
    // the antenna's keep-hot row's part (T11's switch, T20's tint squares), so a number steps alike in both places
    return stepper(t, `chat-settings-${r.key}`, {
        isLifted: true,
        less: press(-1),
        more: press(1),
        tips: ['less', 'more'],
        valueTip: `${c.min}–${c.max} ${c.unit}, default ${r.default} ${c.unit}`,
        word: `${n} ${c.unit}`,
    });
}

// one note in full, editable: Save writes its row, Reset brings the default back; a note that lost a word a thread
// needs to compact gets a red line under the box and still saves (a warning, never a block)
/** @param {any} t @param {WindowState} w @param {Row} r @param {string[]} needs */
export function noteBox(t, w, r, needs) {
    const box = w.noteBoxes.get(r.key);
    if (!box || !w.isNotesReady)
        return div()
            .text_size(TEXT.label)
            .text_color(t.muted)
            .child('reading the note…');
    const fallback = w.noteDefaults[r.key] ?? '';
    const text = String(box.value());
    const stored = typeof w.values[r.key] === 'string' ? w.values[r.key] : '';
    const isSaved = noteStored(text, fallback) === stored;
    const isDefault = noteStored(text, fallback) === '';
    const hint = noteHint(text, needs);
    /** @param {string} id @param {string} label @param {boolean} isLive @param {boolean} isReset @param {boolean} isPrimary */
    const act = (id, label, isLive, isReset, isPrimary) =>
        pressButton(t, {
            id: `chat-settings-${r.key}-${id}`,
            isLocked: !isLive,
            label,
            leavesFocus: true,
            onClick: (cx) => {
                cx.stop_propagation();
                w.saveNote(r.key, isReset, cx);
            },
            size: 'note',
            variant: isPrimary ? 'primary' : 'outline',
        });
    return v_flex()
        .gap(8)
        .child(
            div()
                .rounded(6)
                .border_1()
                .border_color(
                    hint
                        ? t.blocked
                        : focusBorder(w.boxFocus === box, t, t.input),
                )
                .bg(t.background)
                .p(10)
                .text_size(TEXT.body)
                .child(Textarea.new(box)),
        )
        .when(Boolean(hint), (/** @type {any} */ el) =>
            el.child(
                div()
                    .text_size(TEXT.label)
                    .text_color(t.blocked)
                    .child(hint ?? ''),
            ),
        )
        .child(
            h_flex()
                .items_center()
                .gap(8)
                .child(act('save', 'save', !isSaved, false, true))
                .child(
                    act('reset', 'reset to default', !isDefault, true, false),
                )
                .child(
                    div()
                        .text_size(TEXT.label)
                        .text_color(t.muted)
                        .child(
                            !isSaved
                                ? 'not saved yet'
                                : isDefault
                                  ? 'the default'
                                  : 'your text',
                        ),
                ),
        );
}
