// a reply's code block as the «code» board draws it: a quiet head with the language and copy over herdr's own read-only
// editor, line numbers and four colours; a shell command with its output on a faint ground (FRM-591 F, tilde's call a)
// an editor's state is made only outside a render (herdr's rule), so a block first draws as plain text of the same
// height, and the editor takes its place one frame later; states are kept per block and the oldest let go past a cap

import { Editor, EditorState, h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { settings } from 'herdr';

import { tint } from './tint.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */

/** the board's code line, px */
const CODE_LINE = 20;
/** the board's room above and below the lines, px */
const CODE_PAD = 10;
/** the board's head, px */
const HEAD = 34;
/** editors kept at once: a long thread's oldest blocks let theirs go */
const KEPT = 120;
/** the kinds of word herdr's editor colours on its own; the board keeps them in the ink */
const INK_KINDS = [
    'boolean',
    'constant',
    'number',
    'operator',
    'punctuation',
    'string.escape',
    'type',
    'variable',
];
const SHELLS = new Set(['', 'sh', 'bash', 'zsh', 'shell', 'console']);

/** the terminal's font, the board's mono */
const mono = () => String(settings().font_family ?? 'JetBrains Mono');

/**
 * a shell block that opens on a `$ ` line: the command and the lines it printed, drawn as the board's command block
 * @param {string} lang @param {string} text
 */
export const isCommand = (lang, text) =>
    SHELLS.has(lang.toLowerCase()) && text.startsWith('$ ');

/** the board's small pill: the language, or copy with its emoji @param {Theme} t @param {string} label @param {string} [emoji] */
const pill = (t, label, emoji = '') =>
    h_flex()
        .flex_none()
        .h(20)
        .px(6)
        .gap(4)
        .items_center()
        .rounded(5)
        .border(1)
        .border_color(tint(t.foreground, '38'))
        .bg(tint(t.raised, '99'))
        .text_size(SIZE.small)
        .text_color(t.muted)
        .whitespace_nowrap()
        // herdr draws an emoji a fifth larger than a browser: 10 draws the board's 12
        .when(Boolean(emoji), (el) =>
            el.child(div().text_size(10).child(emoji)),
        )
        .child(label);

/** @param {Theme} t @param {string} id @param {string} text */
const copyPill = (t, id, text) =>
    pill(t, 'copy', '📋')
        .id(id)
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .tooltip('Copy the block')
        .on_click((_e, cx) => cx.write_to_clipboard(text));

export function createCodeBlocks() {
    /** @type {Map<string, { state: import('gpui-base').EditorState, text: string }>} */
    const kept = new Map();
    /** blocks seen in a render with no editor yet, or with new words @type {Map<string, { lang: string, text: string, colors: Record<string, string> }>} */
    const pending = new Map();
    /** how often each row's editors changed: a reply's body draws again only when its look moves, so this joins its look */
    const stamps = new Map();
    /** the row a block key belongs to: the key is `<row id>-<block>` @param {string} key */
    const rowOf = (key) => key.slice(0, key.lastIndexOf('-', key.indexOf('|')));
    /** @param {string} key */
    const bump = (key) =>
        stamps.set(rowOf(key), (stamps.get(rowOf(key)) ?? 0) + 1);

    /** make or refresh the editors the last render asked for: outside a render, as herdr wants @param {Context} cx */
    function prepare(cx) {
        if (!pending.size) return;
        for (const [key, { colors, lang, text }] of pending) {
            const was = kept.get(key);
            if (was) {
                was.state.set_value(text);
                was.text = text;
                bump(key);
                continue;
            }
            kept.set(key, {
                state: EditorState.new({
                    folding: false,
                    font_family: mono(),
                    font_size: 13,
                    language: lang || 'text',
                    line_numbers: true,
                    readonly: true,
                    syntax: colors,
                    value: text,
                }),
                text,
            });
            bump(key);
        }
        pending.clear();
        for (const key of [...kept.keys()].slice(
            0,
            Math.max(0, kept.size - KEPT),
        )) {
            kept.get(key)?.state.release();
            kept.delete(key);
            bump(key);
        }
        cx.notify();
    }

    /**
     * a code block, its head over its lines; `isPlain` draws the lines as one-colour text, which find and notes can mark
     * @param {{ lang: string, text: string }} block @param {string} key the block's own, kept across renders
     * @param {Theme} t @param {{ isPlain: boolean, lines: import('gpui-kit').Element }} drawn the text view of its lines
     */
    function view({ lang, text }, key, t, { isPlain, lines }) {
        if (isCommand(lang, text))
            return commandView(text, key, t, isPlain ? lines : null);
        // the board's four colours at most: every other kind of word stays in the ink, never herdr's own dark palette
        const colors = {
            ...Object.fromEntries(
                INK_KINDS.map((kind) => [kind, t.foreground]),
            ),
            comment: t.dim,
            function: t.code_function,
            keyword: t.code_keyword,
            string: t.code_string,
        };
        const themed = `${key}|${lang}|${JSON.stringify(colors)}`;
        const ready = kept.get(themed);
        if (!isPlain && (!ready || ready.text !== text))
            pending.set(themed, { colors, lang, text });
        const height = text.split('\n').length * CODE_LINE;
        return v_flex()
            .id(`code-${key}`)
            .rounded(10)
            .border(1)
            .border_color(t.band_edge)
            .bg(t.raised)
            .overflow_hidden()
            .child(
                h_flex()
                    .h(HEAD)
                    .pl(12)
                    .pr(8)
                    .gap(8)
                    .items_center()
                    .bg(t.band_ground)
                    .border_b(1)
                    .border_color(t.band_edge)
                    .text_size(SIZE.secondary)
                    .text_color(t.foreground)
                    .when(Boolean(lang), (el) => el.child(pill(t, lang)))
                    .child(div().flex_1())
                    .child(copyPill(t, `code-copy-${key}`, text)),
            )
            .child(
                div()
                    .py(CODE_PAD)
                    .px(12)
                    .text_size(SIZE.secondary)
                    .line_height('20px')
                    .font_family(mono())
                    .text_color(t.foreground)
                    // one height whichever draws it, so the measured copy and the list agree
                    .h(height + CODE_PAD * 2)
                    .overflow_hidden()
                    .map((el) =>
                        !isPlain && ready
                            ? el.child(Editor.new(ready.state).size_full())
                            : el.child(lines),
                    ),
            );
    }

    /** the board's command block: «$ » dim before the command, what it printed muted under it, copy at the right @param {string} text @param {string} key @param {Theme} t @param {import('gpui-kit').Element | null} marked the text view find or a note marks, drawn in place of the two colours */
    function commandView(text, key, t, marked) {
        const [first = '', ...rest] = text.split('\n');
        return h_flex()
            .id(`code-${key}`)
            .items_start()
            .gap(10)
            .pt(8)
            .pr(8)
            .pb(8)
            .pl(12)
            .rounded(8)
            .bg(tint(t.foreground, '0f'))
            .child(
                v_flex()
                    .flex_1()
                    .min_w(0)
                    // one height whichever draws it, so the measured copy and the list agree
                    .h(text.split('\n').length * CODE_LINE)
                    .overflow_hidden()
                    .text_size(SIZE.secondary)
                    .line_height('20px')
                    .font_family(mono())
                    .when(Boolean(marked), (el) =>
                        el.child(
                            /** @type {import('gpui-kit').Element} */ (marked),
                        ),
                    )
                    .when(!marked, (el) =>
                        el
                            .child(
                                h_flex()
                                    .child(
                                        div()
                                            .flex_none()
                                            .text_color(t.dim)
                                            .child('$ '),
                                    )
                                    .child(
                                        div()
                                            .min_w(0)
                                            .text_color(t.foreground)
                                            .child(first.slice(2)),
                                    ),
                            )
                            .when(rest.length > 0, (el) =>
                                el.child(
                                    div()
                                        .text_color(t.muted)
                                        .child(rest.join('\n')),
                                ),
                            ),
                    ),
            )
            .child(copyPill(t, `code-copy-${key}`, first.slice(2)));
    }

    return {
        prepare,
        /** a row's editors, made or let go: part of its body's look @param {string} rowId */
        stampOf: (rowId) => stamps.get(rowId) ?? 0,
        view,
    };
}
