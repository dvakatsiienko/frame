// the find bar (⌘F): his query over the chat, «n / N», the steps and ✕. it owns the search state the rows draw their
// marks from; the search rules live in find.js

import { Input, InputState, h_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';

import { FIND_SETTLE_MS, createFind, findCount, hitShare } from './find.js';
import { hinted } from './hint.js';
import { ICONS } from './icons.js';
import { tint } from './tint.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./row-model.js').Row} Row */

/**
 * @param {{ rows: () => readonly Row[], show: (id: string, share: number) => void, isAllLoaded: () => boolean, focusQuill: () => void }}
 *   deps the rows shown, a hit's row brought in with how far down it the match sits (`hitShare`), whether the thread's first line is loaded, the quill
 *   taking the keyboard back
 */
export function createFindBar({ rows, show, isAllLoaded, focusQuill }) {
    const find = createFind();
    /** a search waits this typing's serial out: a newer key wins */
    let typed = 0;
    /** made in the view's init, where herdr allows an input's state, and again at each reset @type {import('gpui-base').InputState | null} */
    let box = null;

    /** a hit's row scrolls in, a tall one at its match @param {string | null} id @param {Context} cx */
    function showHit(id, cx) {
        const hit = find.currentHit();
        const row = rows().find((r) => r.id === id);
        if (id) show(id, row && hit ? hitShare(row, find.state.q, hit.n) : 0);
        cx.notify();
    }

    /** the bar's box, empty: each close leaves a new one, so a reopened bar starts blank (dima, 18:11) */
    function newBox() {
        const input = InputState.new({ placeholder: 'Find in this chat' });
        input.on('change', (_event, cx) => {
            const at = ++typed;
            cx.timer.after(FIND_SETTLE_MS, (later) => {
                if (typed !== at) return;
                find.search(rows(), input.value());
                showHit(find.current(), later);
            });
        });
        input.on('submit', (event, cx) =>
            showHit(find.step(event.shift ? 'newer' : 'older'), cx),
        );
        return input;
    }

    /** the bar shut and blank: at the view's init, and for a thread no longer shown, with no keyboard to hand back */
    function reset() {
        find.close();
        typed += 1;
        box = newBox();
    }

    /** ⌘F: the bar opens with the keyboard in it @param {Context} cx */
    function open(cx) {
        find.open();
        cx.timer.after(16, () => box?.focus());
        cx.notify();
    }

    /** @param {Context} cx */
    function close(cx) {
        if (!find.state.isOpen) return;
        reset();
        focusQuill();
        cx.notify();
    }

    /** the bar over the chat, the board's field: an ink edge and its ring, the steps as key caps @param {Theme} t */
    function view(t) {
        const count = findCount(find.state);
        /** a key cap that also takes a press @param {string} id @param {string} key @param {(string | string[])[]} hint @param {(cx: Context) => void} act */
        const cap = (id, key, hint, act) =>
            hinted(
                t,
                `${id}-hint`,
                div()
                    .id(id)
                    .flex_none()
                    .ml(2)
                    .min_w(18)
                    .h(18)
                    .px(4)
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(5)
                    .border(1)
                    .border_color(tint(t.foreground, '4d'))
                    .bg(tint(t.raised, 'b3'))
                    .text_size(SIZE.small)
                    .text_color(t.muted)
                    .cursor_pointer()
                    .on_click((_e, cx) => act(cx))
                    .child(key),
                hint,
            );
        /** @param {import('gpui-kit').Element[]} caps @param {string} word */
        const keys = (caps, word) =>
            h_flex()
                .flex_none()
                .gap(4)
                .items_center()
                .text_size(SIZE.small)
                .text_color(t.dim)
                .children(caps)
                .child(word);
        const bar = h_flex()
            .h(36)
            .pl(10)
            .pr(8)
            .gap(8)
            .items_center()
            .rounded(12)
            .bg(t.raised)
            .border(1)
            .border_color(t.foreground)
            .child(svg(ICONS.find).flex_none().size(14).text_color(t.dim))
            .child(
                Input.new(/** @type {import('gpui-base').InputState} */ (box))
                    .flex_1()
                    .h(34)
                    .px(0)
                    .border_0()
                    .bg(tint(t.raised, '00'))
                    .text_size(14)
                    .text_color(t.foreground),
            )
            .when(Boolean(count), (el) =>
                el.child(
                    div()
                        .id('find-count')
                        .flex_none()
                        .text_size(SIZE.small)
                        .text_color(t.dim)
                        .when(!isAllLoaded(), (el) =>
                            el.tooltip(
                                'counts the history loaded so far: scroll up for older',
                            ),
                        )
                        .child(count),
                ),
            )
            .child(
                div().flex_none().w(1).h(16).mx(4).bg(tint(t.foreground, '1f')),
            )
            .child(
                keys(
                    [
                        cap(
                            'chat-find-newer',
                            '↑',
                            ['newer match', ['↑'], 'or', ['⇧', '⏎']],
                            (cx) => showHit(find.step('newer'), cx),
                        ),
                        cap(
                            'chat-find-older',
                            '↓',
                            ['older match', ['↓'], 'or', ['⏎']],
                            (cx) => showHit(find.step('older'), cx),
                        ),
                    ],
                    'step',
                ),
            )
            .child(
                keys(
                    [
                        cap(
                            'chat-find-close',
                            'esc',
                            ['close', ['esc']],
                            (cx) => close(cx),
                        ),
                    ],
                    'close',
                ),
            );
        return (
            div()
                .id('chat-find')
                .key_context('ChatFind')
                // a press anywhere else closes it (dima, 21:04)
                .on_mouse_down_out((_e, cx) => close(cx))
                .on_action('x_herdr_chat_find_newer', (_e, cx) =>
                    showHit(find.step('newer'), cx),
                )
                .on_action('x_herdr_chat_find_older', (_e, cx) =>
                    showHit(find.step('older'), cx),
                )
                .absolute()
                .top(7)
                .right(17)
                .w(466)
                // the field's ring: 3 px of ink at 8 % round the edge, as the board's box-shadow draws it
                .rounded(15)
                .border(3)
                .border_color(tint(t.foreground, '14'))
                // a press on the bar stays on it: the list under it never takes the click
                .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
                .child(bar)
        );
    }

    /** find: ⌘F opens its bar; in the bar Enter or ↓ steps older, ⇧Enter or ↑ newer, Esc closes @param {Context} cx */
    function start(cx) {
        reset();
        cx.bind_keys([
            {
                action: 'x_herdr_chat_find_newer',
                context: 'ChatFind > Input',
                keystroke: 'up',
            },
            {
                action: 'x_herdr_chat_find_older',
                context: 'ChatFind > Input',
                keystroke: 'down',
            },
            // the bar's Esc from wherever the keyboard sits in the chat; a box deeper down keeps its own Esc
            {
                action: 'x_herdr_chat_find_close',
                context: 'XChat',
                keystroke: 'escape',
            },
            {
                action: 'x_herdr_chat_find',
                context: 'XChat',
                keystroke: 'cmd-f',
            },
            {
                action: 'x_herdr_chat_find_close',
                context: 'ChatFind',
                keystroke: 'escape',
            },
            // the find box's own Esc comes first unless ours sits on the box itself
            {
                action: 'x_herdr_chat_find_close',
                context: 'ChatFind > Input',
                keystroke: 'escape',
            },
        ]);
    }

    return { close, find, open, reset, start, view };
}
