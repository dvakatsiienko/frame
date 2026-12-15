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
/** the board's line-number column and the room after it, px */
const GUTTER = 18;
const GUTTER_GAP = 14;
/** the room herdr's editor keeps before its words, px */
const EDITOR_INSET = 6;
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

/** @typedef {{ start: number, end: number, color: Theme['dim'] }} Paint a ground behind words, by place in the block's text */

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

/**
 * a line's words, cut where a paint starts or ends, each piece over its paint; of two, the later one wins
 * @param {string} line @param {number} from the line's place in its block @param {Paint[]} paints
 */
function paintedPieces(line, from, paints) {
    const cuts = new Set([0, line.length]);
    for (const { end, start } of paints)
        for (const at of [start - from, end - from])
            if (at > 0 && at < line.length) cuts.add(at);
    const at = [...cuts].sort((a, b) => a - b);
    return at.slice(1).map((end, i) => {
        const start = at[i] ?? 0;
        const over = paints.filter(
            (p) => p.start <= from + start && p.end >= from + end,
        );
        const piece = div().flex_none().child(line.slice(start, end));
        const paint = over.at(-1);
        return paint ? piece.bg(paint.color) : piece;
    });
}

/**
 * a block's lines as rows of the board's height that never wrap, each in its ink, the paints behind their words
 * @param {string} text @param {Paint[]} paints @param {Theme} t
 * @param {(row: number) => Theme['dim']} inkOf @param {(row: number) => string} [leadOf] dim words before a row
 */
function paintedRows(text, paints, t, inkOf, leadOf = () => '') {
    let from = 0;
    return text.split('\n').map((line, i) => {
        const lead = leadOf(i);
        const row = h_flex()
            .h(CODE_LINE)
            .whitespace_nowrap()
            .text_color(inkOf(i))
            .when(Boolean(lead), (el) =>
                el.child(div().flex_none().text_color(t.dim).child(lead)),
            )
            .children(
                paintedPieces(
                    line.slice(lead.length),
                    from + lead.length,
                    paints,
                ),
            );
        from += line.length + 1;
        return row;
    });
}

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
                    // the board's own gutter is drawn beside it: herdr's is wider and set in its own ink
                    line_numbers: false,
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
     * a code block, its head over its lines; `isPlain` draws the lines as one-colour rows with find's and his notes'
     * paints behind their words, since herdr's editor takes no paint
     * @param {{ lang: string, text: string }} block @param {string} key the block's own, kept across renders
     * @param {Theme} t @param {{ isPlain: boolean, paints: Paint[] }} drawn
     */
    function view({ lang, text }, key, t, { isPlain, paints }) {
        if (isCommand(lang, text))
            return commandView(text, key, t, isPlain ? paints : []);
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
            .w_full()
            .rounded(10)
            .border(1)
            .border_color(t.band_edge)
            .bg(t.raised)
            .overflow_hidden()
            .child(
                h_flex()
                    // the board's 34 px of fill sit over its 1 px rule
                    .h(HEAD + 1)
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
                h_flex()
                    .items_start()
                    .gap(GUTTER_GAP)
                    .py(CODE_PAD)
                    .px(12)
                    .text_size(SIZE.secondary)
                    .line_height('20px')
                    .font_family(mono())
                    .text_color(t.foreground)
                    // one height whichever draws it, so the measured copy and the list agree
                    .h(height + CODE_PAD * 2)
                    .overflow_hidden()
                    .child(
                        v_flex()
                            .flex_none()
                            .w(GUTTER)
                            .items_end()
                            .text_color(t.dim)
                            .children(
                                text.split('\n').map((_, i) =>
                                    div()
                                        .h(CODE_LINE)
                                        .child(String(i + 1)),
                                ),
                            ),
                    )
                    .child(
                        v_flex()
                            .flex_1()
                            // a long line never widens the reply: it is cut at the box, as the editor scrolls it
                            .w(0)
                            .min_w(0)
                            .h_full()
                            .overflow_hidden()
                            .map((el) =>
                                !isPlain && ready
                                    ? el.child(
                                          // herdr's editor sets its words 6 px in: drawn back to the board's column
                                          div()
                                              .ml(-EDITOR_INSET)
                                              .size_full()
                                              .child(
                                                  Editor.new(
                                                      ready.state,
                                                  ).size_full(),
                                              ),
                                      )
                                    : el.children(
                                          paintedRows(
                                              text,
                                              paints,
                                              t,
                                              () => t.foreground,
                                          ),
                                      ),
                            ),
                    ),
            );
    }

    /** the board's command block: «$ » dim before the command, what it printed muted under it, copy at the right @param {string} text @param {string} key @param {Theme} t @param {Paint[]} paints */
    function commandView(text, key, t, paints) {
        const [first = ''] = text.split('\n');
        return h_flex()
            .id(`code-${key}`)
            .w_full()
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
                    .w(0)
                    .min_w(0)
                    // one height whichever draws it, so the measured copy and the list agree
                    .h(text.split('\n').length * CODE_LINE)
                    .overflow_hidden()
                    .text_size(SIZE.secondary)
                    .line_height('20px')
                    .font_family(mono())
                    .children(
                        paintedRows(
                            text,
                            paints,
                            t,
                            (row) => (row === 0 ? t.foreground : t.muted),
                            (row) => (row === 0 ? '$ ' : ''),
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
