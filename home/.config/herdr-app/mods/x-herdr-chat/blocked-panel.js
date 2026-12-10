// the blocked panel: a thread waiting on a permission, what it asks and one button per answer, over the quill (FRM-591:W78)

import { TextView, h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { hc, props, run as runCommand, settings } from 'herdr';

import { createBlockedState } from './blocked-state.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./blocked.js').Ask} Ask */

/**
 * @param {{ address: () => string | null, isBlocked: () => boolean }} deps the shown thread, and whether it waits on
 *   a permission
 */
export function createBlockedPanel({ address, isBlocked }) {
    const state = createBlockedState({
        address,
        hc: (args) => hc(args),
        isBlocked,
    });

    /** @param {Theme} t */
    function view(t) {
        const shown = state.shown();
        const ask = shown.kind === 'ask' ? shown.ask : null;
        const card = v_flex()
            .id('chat-blocked')
            .mx(32)
            .mb(8)
            .gap(10)
            .p(12)
            .rounded(8)
            .bg(t.raised)
            .border_1()
            .border_color(t.blocked)
            .child(
                h_flex()
                    .gap(8)
                    .items_center()
                    .child(div().flex_none().size(8).rounded(4).bg(t.blocked))
                    .child(
                        div()
                            .flex_1()
                            .min_w(0)
                            .text_size(SIZE.main)
                            .font_semibold()
                            .text_color(t.foreground)
                            .child(ask?.title ?? 'claude is asking'),
                    ),
            );
        if (ask) askParts(card, ask, t);
        if (shown.kind === 'text')
            card.child(codeBox('chat-blocked-text', shown.text, t)).child(
                quiet(
                    'chat-blocked-unread',
                    'its answers could not be read here. answer it in the terminal.',
                    t,
                ),
            );
        if (shown.kind === 'reading')
            card.child(
                quiet('chat-blocked-reading', 'reading its question…', t),
            );
        if (shown.kind === 'failed')
            card.child(
                quiet(
                    'chat-blocked-failed',
                    'its question could not be read here. answer it in the terminal.',
                    t,
                ),
            );
        const note = state.note();
        if (note)
            card.child(
                div()
                    .text_size(SIZE.secondary)
                    .text_color(t.foreground)
                    .child(note),
            );
        const pressed = state.pressed();
        return card.child(
            h_flex()
                .gap(8)
                .items_center()
                .flex_wrap()
                .children(
                    (ask?.answers ?? []).map((answer, i) =>
                        answerButton(answer, t, {
                            isPressed: pressed === answer.key,
                            isStrong: i === 0,
                            isTaken: pressed !== null,
                            press: (cx) => state.press(answer.key, cx),
                        }),
                    ),
                )
                .child(
                    terminalButton(
                        t,
                        shown.kind === 'text' || shown.kind === 'failed',
                        () => toTerminal(address() ?? ''),
                    ),
                ),
        );
    }

    return { clear: state.clear, read: state.read, view };
}

/** what claude wants: its line, the command or fields, its warnings, the tool's own words @param {any} card @param {Ask} ask @param {Theme} t */
function askParts(card, ask, t) {
    if (ask.lead) card.child(quiet('chat-blocked-lead', ask.lead, t));
    if (ask.above)
        card.child(
            quiet(
                'chat-blocked-above',
                `${ask.above} more lines above these: the terminal has them`,
                t,
            ),
        );
    if (ask.body) card.child(codeBox('chat-blocked-body', ask.body, t));
    if (ask.notes)
        card.child(
            div()
                .text_size(SIZE.secondary)
                .text_color(t.foreground)
                .child(ask.notes),
        );
    if (ask.about)
        card.child(
            div()
                .id('chat-blocked-about')
                .max_h(60)
                .overflow_y_scroll()
                .child(quiet('chat-blocked-about-text', ask.about, t)),
        );
}

/** the words as they are, to select and copy: a fence longer than any in them @param {string} id @param {string} text @param {Theme} t */
function codeBox(id, text, t) {
    const ticks = Math.max(
        2,
        ...(text.match(/`+/g) ?? []).map((run) => run.length),
    );
    const fence = '`'.repeat(ticks + 1);
    return div()
        .id(`${id}-box`)
        .max_h(200)
        .overflow_y_scroll()
        .rounded(6)
        .text_size(SIZE.small)
        .font_family(String(settings().font_family ?? 'JetBrains Mono'))
        .text_color(t.foreground)
        .child(
            TextView.markdown(id, `${fence}\n${text}\n${fence}`).selectable(
                true,
            ),
        );
}

/** @param {string} id @param {string} text @param {Theme} t */
const quiet = (id, text, t) =>
    div().id(id).text_size(SIZE.secondary).text_color(t.muted).child(text);

/** the Terminal view on this thread: the stack shows its other child, the thread's pane takes the keyboard @param {string} address */
function toTerminal(address) {
    const { stack, other } = props() ?? {};
    if (stack && other) runCommand('layout.select', { child: other, stack });
    if (address) runCommand('pane.focus', { terminal: address });
}

/** a quiet link beside the answers; the strong button where the terminal is the only way to answer
 * @param {Theme} t @param {boolean} isStrong @param {() => void} open */
function terminalButton(t, isStrong, open) {
    const button = div()
        .id('chat-to-terminal')
        .py(5)
        .rounded(6)
        .text_size(SIZE.secondary)
        .cursor_pointer()
        .on_click(open)
        .child('open terminal');
    return isStrong
        ? button
              .px(12)
              .bg(t.solid)
              .font_semibold()
              .text_color(t.solid_foreground)
              .hover((s) => s.opacity(0.85))
        : button
              .ml_auto()
              .px(6)
              .underline()
              .text_color(t.muted)
              .hover((s) => s.bg(t.hover).text_color(t.foreground));
}

/**
 * an answer: claude's number, then its words, on as many lines as they take. once one is pressed all stay, still
 * @param {import('./blocked.js').Answer} answer @param {Theme} t
 * @param {{ isStrong: boolean, isPressed: boolean, isTaken: boolean, press: (cx: Context) => void }} at
 */
function answerButton(
    { key, text },
    t,
    { isPressed, isStrong, isTaken, press },
) {
    return h_flex()
        .id(`chat-answer-${key}`)
        .max_w('100%')
        .min_h(30)
        .px(12)
        .py(5)
        .gap(8)
        .items_start()
        .rounded(6)
        .border_1()
        .border_color(isStrong ? t.solid : t.border)
        .bg(isStrong ? t.solid : t.raised)
        .text_size(SIZE.secondary)
        .text_color(isStrong ? t.solid_foreground : t.foreground)
        .when(isStrong, (el) => el.font_semibold())
        .when(isTaken && !isPressed, (el) => el.opacity(0.4))
        .when(!isTaken, (el) =>
            el
                .cursor_pointer()
                .hover((s) => (isStrong ? s.opacity(0.85) : s.bg(t.hover)))
                .on_click((_e, cx) => press(cx)),
        )
        .child(div().flex_none().opacity(0.6).child(key))
        .child(div().min_w(0).whitespace_normal().child(text));
}
