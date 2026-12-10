// inputs: everything he types into or drags. each keeps its text or value itself, so it is made once, at the start
import {
    Button,
    Editor,
    EditorState,
    Input,
    InputState,
    NumberInput,
    OtpInput,
    OtpState,
    Slider,
    SliderIndicator,
    SliderState,
    SliderThumb,
    SliderTrack,
    Textarea,
    TextareaState,
} from 'gpui-base';
import { div } from 'gpui-kit';
import { settings, theme } from 'herdr';

import { SIZE } from './look.js';
import { stateWords } from './part-card.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').NativeElement} NativeElement */

const CODE = `// a small editor
export function greet(name) {
    if (!name) return 'hello';
    return \`hello, \${name}\`;
}`;

/** @param {Theme} t @param {NativeElement} el @param {boolean} hasKeyboard */
const field = (t, el, hasKeyboard) =>
    el
        .w_full()
        .px(10)
        .rounded(6)
        .border_1()
        .border_color(hasKeyboard ? t.accent : t.input)
        .bg(t.background)
        .text_size(SIZE.main);

/** @param {Theme} t @param {import('gpui-base').SliderState} state @param {number} thumbs */
const slider = (t, state, thumbs) =>
    Slider.new(state)
        .w(220)
        .child(
            SliderTrack.new(state)
                .flex()
                .items_center()
                .h(24)
                .w_full()
                .cursor_pointer()
                .child(
                    SliderIndicator.new(state)
                        .relative()
                        .w_full()
                        .h(6)
                        .rounded(3)
                        .bg(t.border)
                        .range_style((fill) => fill.rounded(3).bg(t.accent))
                        .children(
                            Array.from({ length: thumbs }, (_, i) =>
                                SliderThumb.new(state)
                                    .start(thumbs === 2 && i === 0)
                                    .size(16)
                                    .rounded(8)
                                    .bg(t.background)
                                    .border(2)
                                    .border_color(t.accent)
                                    .ml(-8)
                                    .mt(-5)
                                    .cursor_grab(),
                            ),
                        ),
                ),
        );

export function createInputs() {
    const colors = /** @type {Theme} */ (theme());
    const text = InputState.new({ placeholder: 'type here' });
    const secret = InputState.new({ value: 'a secret' });
    secret.set_masked(true);
    const number = InputState.new({ value: '4' });
    number.set_step(1);
    number.set_min(0);
    number.set_max(10);
    const area = TextareaState.new({
        placeholder: 'several lines; it grows from two to six',
    });
    area.set_auto_grow(2, 6);
    const editor = EditorState.new({
        font_family: String(settings().font_family ?? 'Menlo'),
        font_size: 13,
        language: 'javascript',
        syntax: {
            comment: colors.dim,
            function: colors.ansi4,
            keyword: colors.ansi5,
            string: colors.ansi2,
        },
        tab_size: 4,
        value: CODE,
    });
    const volume = SliderState.new({ value: 40 });
    const range = SliderState.new({ value: [20, 70] });
    const code = OtpState.new(6, { value: '12' });
    let typed = '';
    text.on('change', (_e, cx) => {
        typed = text.value();
        cx.notify();
    });
    /** the field that holds the keyboard, drawn with the accent's edge @type {unknown} */
    let held = null;
    for (const state of [text, secret, area]) {
        state.on('focus', (_e, cx) => {
            held = state;
            cx.notify();
        });
        state.on('blur', (_e, cx) => {
            if (held === state) held = null;
            cx.notify();
        });
    }
    volume.on('change', (_v, cx) => cx.notify());
    range.on('change', (_v, cx) => cx.notify());

    /** @param {Theme} t @param {string} id @param {string} sign */
    const stepButton = (t, id, sign) =>
        Button.new(id)
            .w(30)
            .h(32)
            .flex()
            .items_center()
            .justify_center()
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .child(sign);

    return {
        id: 'inputs',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: [
                    field(t, Input.new(text), held === text).h(34),
                    stateWords(
                        t,
                        typed ? `it holds «${typed}»` : 'nothing typed yet',
                    ),
                ],
                name: 'Text field',
                what: 'one line of text',
            },
            {
                live: [field(t, Input.new(secret), held === secret).h(34)],
                name: 'Secret field',
                what: 'the same field, its letters hidden',
            },
            {
                live: [
                    NumberInput.new(number)
                        .flex()
                        .items_center()
                        .w(150)
                        .rounded(6)
                        .border_1()
                        .border_color(t.input)
                        .input(
                            Input.new(number)
                                .flex_1()
                                .min_w(0)
                                .px(8)
                                .text_center(),
                        )
                        .decrement_button(stepButton(t, 'less', '−'))
                        .increment_button(stepButton(t, 'more', '+')),
                    stateWords(t, '0 to 10; ↑ and ↓ work too'),
                ],
                name: 'Number field',
                what: 'a number with its steps and limits',
            },
            {
                live: [field(t, Textarea.new(area), held === area).py(6)],
                name: 'Text box',
                what: 'several lines, growing with the words',
            },
            {
                live: [
                    slider(t, volume, 1),
                    stateWords(t, String(volume.value())),
                ],
                name: 'Slider',
                what: 'a value set by a drag or a press',
            },
            {
                live: [
                    slider(t, range, 2),
                    stateWords(t, String(range.value()).replace(',', ' to ')),
                ],
                name: 'Range slider',
                what: 'two ends on one line',
            },
            {
                live: [
                    OtpInput.new(code)
                        .flex()
                        .gap(8)
                        .cell_style((cell) =>
                            cell
                                .size(40)
                                .flex()
                                .items_center()
                                .justify_center()
                                .rounded(6)
                                .border_1()
                                .border_color(t.input),
                        )
                        .cell_active_style((cell) =>
                            cell.border_color(t.accent),
                        )
                        .caret_style((caret) =>
                            caret.w(2).h(18).bg(t.foreground),
                        ),
                ],
                name: 'Code field',
                what: 'a short code, a box a digit',
            },
            {
                isWide: true,
                live: [
                    div()
                        .w_full()
                        .h(150)
                        .rounded(6)
                        .overflow_hidden()
                        .border_1()
                        .border_color(t.border)
                        .child(Editor.new(editor).size_full()),
                ],
                name: 'Code editor',
                what: 'code in colours, with line numbers and folding; can be read-only',
            },
        ],
        title: 'Inputs',
    };
}
