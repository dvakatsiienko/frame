// text and type: what words can look like, and the rich text herdr lays out itself
import { TextView, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { settings } from 'herdr';

import { SIZE } from './look.js';
import { tint } from './tint.js';

/** @typedef {import('./deck-types.js').Theme} Theme */

const RICH = [
    '### A heading',
    'Words in **bold**, in *italics*, in `code`, and [a link](https://herdr.dev).',
    '- a list line\n- [x] a ticked one',
    '> a quote',
    '```js\nconst answer = 42; // code, in one colour\n```',
    '| part | drawn |\n| --- | --- |\n| a table | yes |',
].join('\n\n');
const MARKED = 'Any words of a rich text can carry a colour behind them.';
/** @param {string} word @returns {[number, number]} */
const placeOf = (word) => {
    const at = MARKED.indexOf(word);
    return [at, at + word.length];
};
const LONG = '/Users/dima/frame/home/.config/herdr-app/mods/x-herdr-playground';

export function createText() {
    return {
        id: 'text',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: [
                    v_flex()
                        .gap(4)
                        .children(
                            Object.entries(SIZE)
                                .sort(([, a], [, b]) => b - a)
                                .map(([name, size]) =>
                                    div()
                                        .text_size(size)
                                        .child(`${name}, ${size}`),
                                ),
                        ),
                ],
                name: 'Size',
                what: 'any size; these five are the ones our panels use',
            },
            {
                live: [
                    div().font_light().child('light'),
                    div().child('regular'),
                    div().font_medium().child('medium'),
                    div().font_semibold().child('semibold'),
                    div().font_bold().child('bold'),
                    div().font_black().child('black'),
                    div().font_family('Georgia').italic().child('italic'),
                ],
                name: 'Weight',
                what: 'nine weights and italics, as far as the font has them: ours, Barlow, has no italics',
            },
            {
                live: [
                    div().child('the window’s font'),
                    div()
                        .font_family(String(settings().font_family ?? 'Menlo'))
                        .child('the terminal’s font'),
                    div().font_family('Georgia').child('any font on the mac'),
                ],
                name: 'Font',
                what: 'one per piece of text',
            },
            {
                live: [
                    div().underline().child('underlined'),
                    div()
                        .underline()
                        .text_decoration_wavy()
                        .child('a wavy line'),
                    div().line_through().child('struck out'),
                    div().text_color(t.accent).child('coloured'),
                    div().text_bg(tint(t.ansi3, '55')).child('marked'),
                ],
                name: 'Colour and lines',
                what: 'a colour, a colour behind the words, a line under or through them',
            },
            {
                live: [
                    v_flex()
                        .w_full()
                        .gap(4)
                        .children([
                            div().w(240).truncate().child(LONG),
                            div()
                                .w(240)
                                .whitespace_nowrap()
                                .overflow_hidden()
                                .text_ellipsis_middle()
                                .child(LONG),
                            div()
                                .w(240)
                                .whitespace_nowrap()
                                .overflow_hidden()
                                .text_ellipsis_start()
                                .child(LONG),
                        ]),
                ],
                name: 'Cut to fit',
                what: 'a long line gets its «…» at the end, in the middle or at the start',
            },
            {
                live: [
                    v_flex()
                        .w_full()
                        .gap(4)
                        .children([
                            div().w_full().text_left().child('left'),
                            div().w_full().text_center().child('centre'),
                            div().w_full().text_right().child('right'),
                        ]),
                ],
                name: 'Side',
                what: 'left, centre or right',
            },
            {
                isWide: true,
                live: [
                    TextView.markdown('rich', RICH)
                        .selectable()
                        .w_full()
                        .text_size(SIZE.main),
                ],
                name: 'Rich text',
                what: 'markdown laid out by herdr: headings, lists, quotes, code, tables, links; its words can be selected and copied',
            },
            {
                live: [
                    TextView.markdown('marked', MARKED)
                        .selectable()
                        .highlight_range(
                            ...placeOf('words'),
                            tint(t.ansi2, '55'),
                        )
                        .highlight_range(
                            ...placeOf('colour'),
                            tint(t.ansi4, '55'),
                        )
                        .w_full()
                        .text_size(SIZE.main),
                ],
                name: 'Marked words',
                what: 'a colour behind chosen words of a rich text, as the chat’s annotations',
            },
            {
                live: [
                    TextView.html(
                        'html',
                        '<p>Simple <b>html</b> text, with <i>no css</i>.</p><ul><li>one</li><li>two</li></ul>',
                    )
                        .selectable()
                        .w_full()
                        .text_size(SIZE.main),
                ],
                name: 'Html text',
                what: 'the plain tags of text only: no css, no scripts, no web page',
            },
        ],
        title: 'Text and type',
    };
}
