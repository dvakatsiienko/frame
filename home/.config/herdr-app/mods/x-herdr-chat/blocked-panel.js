// the blocked panel: a thread waiting on a permission, what it asks and one button per answer, over the quill (FRM-591:W78),
// drawn as the «claude is asking» board: the orange strip, «needs you», the answers as key caps that a digit presses

import { TextView, h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { hc, props, run as runCommand, settings } from 'herdr';

import { answeredLine, asWritten, toolFields } from './blocked-look.js';
import { createBlockedState } from './blocked-state.js';
import { ICONS } from './icons.js';
import { tint } from './tint.js';
import { SIZE } from './ui-type.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./blocked.js').Ask} Ask */

/** the answers claude code numbers, one digit each */
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const answerAction = (/** @type {string} */ digit) =>
    `x_herdr_chat_answer_${digit}`;
/** a tool's own words fold to two lines of 20 px until he opens them; opened they scroll inside the card at four */
const ABOUT_SHUT = 40;
const ABOUT_OPEN = 80;
/** past this many characters the words likely pass two lines at the card's width, so «show all» is offered */
const ABOUT_LONG = 160;

/**
 * @param {{ address: () => string | null, isBlocked: () => boolean, tab: { ask: (from: string, isBack: boolean) => void } }}
 *   deps the shown thread, whether it waits on a permission, the Tab loop
 */
export function createBlockedPanel({ address, isBlocked, tab }) {
    const state = createBlockedState({
        address,
        hc: (args) => hc(args),
        isBlocked,
    });
    /** the card's keyboard: a click or Tab gives it, then a digit answers; made in the view's init @type {import('gpui-kit').FocusHandle | null} */
    let keys = null;
    let isAboutOpen = false;

    /** the card takes the keyboard (the Tab loop's «ask» stop); herdr sends no focus event, so its ink edge draws now @param {Context} cx */
    const focus = (cx) => {
        keys?.focus();
        cx.notify();
    };

    /** @param {Context} cx */
    function start(cx) {
        keys = cx.focus_handle();
        cx.bind_keys([
            ...DIGITS.map((digit) => ({
                action: answerAction(digit),
                context: 'ChatAsk',
                keystroke: digit,
            })),
            {
                action: 'x_herdr_chat_ask_tab',
                context: 'ChatAsk',
                keystroke: 'tab',
            },
            {
                action: 'x_herdr_chat_ask_back',
                context: 'ChatAsk',
                keystroke: 'shift-tab',
            },
        ]);
    }

    /** @param {Theme} t */
    function view(t) {
        const shown = state.shown();
        const ask = shown.kind === 'ask' ? shown.ask : null;
        const pressed = state.pressed();
        const isFocused = Boolean(keys?.is_focused());
        const body = v_flex()
            .gap(10)
            .pt(12)
            .pr(14)
            .pb(14)
            // the board's 18 px from the edge, the 4 px strip inside it
            .pl(14)
            .rounded(11)
            .border_l(4)
            .border_color(t.blocked)
            .bg(t.raised)
            .child(head(t, ask));
        if (ask)
            askParts(body, ask, t, isAboutOpen, (cx) => {
                isAboutOpen = !isAboutOpen;
                cx.notify();
            });
        if (shown.kind === 'text')
            body.child(codeBox('chat-blocked-text', shown.text, t)).child(
                quiet(
                    'chat-blocked-unread',
                    'its answers could not be read here. answer it in the terminal.',
                    t.muted,
                ),
            );
        if (shown.kind === 'reading')
            body.child(
                quiet('chat-blocked-reading', 'reading its question…', t.dim),
            );
        if (shown.kind === 'failed')
            body.child(
                quiet(
                    'chat-blocked-failed',
                    'its question could not be read here. answer it in the terminal.',
                    t.muted,
                ),
            );
        const note = state.note();
        if (note)
            body.child(
                div()
                    .text_size(SIZE.secondary)
                    .text_color(t.foreground)
                    .child(note),
            );
        const answers = ask?.answers ?? [];
        body.child(
            h_flex()
                .gap(8)
                .items_center()
                .flex_wrap()
                .children(
                    answers.map((answer, i) =>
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
        const card = div()
            .id('chat-blocked')
            .key_context('ChatAsk')
            .mx(32)
            .mb(8)
            .rounded(12)
            .border(1)
            // the board's edge lies over the card's own white, never over the chat's ground
            .bg(t.raised)
            // holding the keyboard, its edge turns ink: a digit answers now
            .border_color(isFocused ? t.foreground : tint(t.foreground, '33'))
            .on_mouse_down('left', (_e, cx) => focus(cx))
            .on_action('x_herdr_chat_ask_tab', () => tab.ask('chat-ask', false))
            .on_action('x_herdr_chat_ask_back', () => tab.ask('chat-ask', true))
            .child(body);
        // a digit with no answer is claimed and does nothing: herdr answers a key no handler claims with an error
        for (const digit of DIGITS)
            card.on_action(answerAction(digit), (_e, cx) => {
                if (answers.some((a) => a.key === digit))
                    state.press(digit, cx);
            });
        return keys ? card.track_focus(keys) : card;
    }

    /** the card folded to one line once his answer went: what claude asked, what he said, when @param {Theme} t */
    function answeredView(t) {
        const answered = state.answered();
        if (!answered) return null;
        const { asked, code } = answeredLine(answered.ask);
        return div()
            .id('chat-answered')
            .mx(32)
            .mb(8)
            .rounded(10)
            .border(1)
            .border_color(tint(t.foreground, '1f'))
            .child(
                h_flex()
                    .h(38)
                    .pl(14)
                    .pr(12)
                    .gap(8)
                    .items_center()
                    .rounded(9)
                    .border_l(4)
                    .border_color(t.idle)
                    .bg(tint(t.raised, 'b3'))
                    .text_size(SIZE.secondary)
                    .text_color(t.muted)
                    .child(div().flex_none().child(asked))
                    .when(Boolean(code), (el) =>
                        el.child(
                            div()
                                .min_w(0)
                                .overflow_hidden()
                                .whitespace_nowrap()
                                .text_ellipsis()
                                .font_family(mono())
                                .text_color(t.foreground)
                                .child(code),
                        ),
                    )
                    .child(
                        h_flex()
                            .ml_auto()
                            .flex_none()
                            .gap(6)
                            .items_center()
                            .text_color(t.foreground)
                            .child('you said')
                            .child(div().font_semibold().child(answered.text))
                            .child(
                                div()
                                    .w(18)
                                    .flex()
                                    .justify_center()
                                    .tooltip('a turn took it')
                                    .child(
                                        svg(ICONS.checkTaken)
                                            .size(15)
                                            .text_color(t.ansi2),
                                    ),
                            )
                            .child(
                                div()
                                    .text_size(SIZE.small)
                                    .text_color(t.dim)
                                    .child(answered.clock),
                            ),
                    ),
            );
    }

    return {
        answeredView,
        clear: state.clear,
        focus,
        /** the card still holds the keyboard: once it is gone, the quill takes it back */
        holdsKeys: () => Boolean(keys?.is_focused()),
        /** the card holds an answerable ask, so it is a Tab stop */
        isAsking: () => state.shown().kind === 'ask',
        read: state.read,
        start,
        view,
    };
}

/** the board's head: «needs you», what claude wants, a tool's server beside it @param {Theme} t @param {Ask | null} ask */
function head(t, ask) {
    const isTool = Boolean(ask?.lead.startsWith('a tool of '));
    return h_flex()
        .min_h(22)
        .gap(8)
        .items_center()
        .child(
            div()
                .flex_none()
                .h(20)
                .px(6)
                .flex()
                .items_center()
                .rounded(10)
                .bg(t.needs_you)
                .border(1)
                .border_color(t.blocked)
                .text_size(SIZE.small)
                .font_semibold()
                .text_color(t.foreground)
                .whitespace_nowrap()
                .child('needs you'),
        )
        .child(
            div()
                .min_w(0)
                .text_size(14)
                .font_semibold()
                .text_color(t.foreground)
                .child(ask?.title ?? 'claude is asking'),
        )
        .when(isTool, (el) =>
            el.child(
                div()
                    .flex_none()
                    .text_size(SIZE.small)
                    .text_color(t.dim)
                    .child(ask?.lead ?? ''),
            ),
        );
}

/**
 * what claude wants: its line, the command or a tool's fields, its warnings, the tool's own words folded to two lines
 * @param {any} card @param {Ask} ask @param {Theme} t @param {boolean} isAboutOpen @param {(cx: Context) => void} toggleAbout
 */
function askParts(card, ask, t, isAboutOpen, toggleAbout) {
    if (ask.lead && !ask.lead.startsWith('a tool of '))
        card.child(quiet('chat-blocked-lead', ask.lead, t.muted));
    if (ask.above)
        card.child(
            quiet(
                'chat-blocked-above',
                `${ask.above} more lines above these: the terminal has them`,
                t.muted,
            ),
        );
    const fields = ask.lead.startsWith('a tool of ')
        ? toolFields(ask.body)
        : null;
    if (fields) card.child(fieldsBox(fields, t));
    else if (ask.body) card.child(codeBox('chat-blocked-body', ask.body, t));
    if (ask.notes)
        card.child(
            div()
                .text_size(SIZE.secondary)
                .line_height('20px')
                .text_color(t.foreground)
                .child(ask.notes),
        );
    if (ask.about) {
        const isLong = ask.about.length > ABOUT_LONG;
        card.child(
            v_flex()
                .child(
                    div()
                        .id('chat-blocked-about')
                        .max_h(isAboutOpen ? ABOUT_OPEN : ABOUT_SHUT)
                        .when(isAboutOpen, (el) => el.overflow_y_scroll())
                        .when(!isAboutOpen, (el) => el.overflow_hidden())
                        .child(
                            quiet(
                                'chat-blocked-about-text',
                                ask.about,
                                t.muted,
                            ),
                        ),
                )
                .when(isLong, (el) =>
                    el.child(
                        div()
                            .id('chat-blocked-about-more')
                            .text_size(SIZE.small)
                            .text_color(t.muted)
                            .underline()
                            .cursor_pointer()
                            .on_click((_e, cx) => toggleAbout(cx))
                            .child(isAboutOpen ? 'show less' : 'show all'),
                    ),
                ),
        );
    }
}

/** the terminal's font, the board's mono */
const mono = () => String(settings().font_family ?? 'JetBrains Mono');

/** the command as it is, to select and copy: a fence longer than any in it, on the board's ink-6 % ground @param {string} id @param {string} text @param {Theme} t */
function codeBox(id, text, t) {
    return div()
        .id(`${id}-box`)
        .max_h(200)
        .overflow_y_scroll()
        .py(8)
        .px(12)
        .rounded(8)
        .bg(tint(t.foreground, '0f'))
        .text_size(SIZE.secondary)
        .line_height('20px')
        .font_family(mono())
        .text_color(t.foreground)
        .child(TextView.markdown(id, asWritten(text)).selectable(true));
}

/** a tool's fields, one row each: the name in a 52 px column, the value wrapping where it must @param {[string, string][]} fields @param {Theme} t */
function fieldsBox(fields, t) {
    return v_flex()
        .id('chat-blocked-fields')
        .max_h(200)
        .overflow_y_scroll()
        .py(8)
        .px(12)
        .rounded(8)
        .bg(tint(t.foreground, '0f'))
        .text_size(SIZE.secondary)
        .line_height('20px')
        .font_family(mono())
        .text_color(t.foreground)
        .children(
            fields.map(([name, value], i) =>
                h_flex()
                    .gap(12)
                    .items_start()
                    .child(
                        div().w(52).flex_none().text_color(t.dim).child(name),
                    )
                    .child(
                        div()
                            .min_w(0)
                            .flex_1()
                            .child(
                                TextView.markdown(
                                    `chat-blocked-field-${i}`,
                                    asWritten(value),
                                ).selectable(true),
                            ),
                    ),
            ),
        );
}

/** @param {string} id @param {string} text @param {import('gpui-kit').Color} color */
const quiet = (id, text, color) =>
    div()
        .id(id)
        .text_size(SIZE.secondary)
        .line_height('20px')
        .text_color(color)
        .child(text);

/** the Terminal view on this thread: the stack shows its other child, the thread's pane takes the keyboard @param {string} address */
function toTerminal(address) {
    const { stack, other } = props() ?? {};
    if (stack && other) runCommand('layout.select', { child: other, stack });
    if (address) runCommand('pane.focus', { terminal: address });
}

/** an underlined word beside the answers; the strong button where the terminal is the only way to answer
 * @param {Theme} t @param {boolean} isStrong @param {() => void} open */
function terminalButton(t, isStrong, open) {
    const button = div()
        .id('chat-to-terminal')
        .h(30)
        .flex()
        .items_center()
        .text_size(SIZE.secondary)
        .cursor_pointer()
        .on_click(open)
        .child('open terminal');
    return isStrong
        ? button
              .px(14)
              .rounded(8)
              .bg(t.solid)
              .font_semibold()
              .text_color(t.solid_foreground)
              .hover((s) => s.opacity(0.85))
        : button
              .ml_auto()
              .px(4)
              .underline()
              .text_color(t.muted)
              .hover((s) => s.text_color(t.foreground));
}

/**
 * an answer: its number as a key cap, then its words, on as many lines as they take. once one is pressed all stay, still
 * @param {import('./blocked.js').Answer} answer @param {Theme} t
 * @param {{ isStrong: boolean, isPressed: boolean, isTaken: boolean, press: (cx: Context) => void }} at
 */
function answerButton(
    { key, text },
    t,
    { isPressed, isStrong, isTaken, press },
) {
    const cap = div()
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
        .text_size(SIZE.small)
        .map((el) =>
            isStrong
                ? el
                      .border_color(tint(t.solid_foreground, '80'))
                      .text_color(t.solid_foreground)
                : el
                      .border_color(tint(t.foreground, '4d'))
                      .bg(tint(t.raised, 'b3'))
                      .text_color(t.muted),
        )
        .child(key);
    return (
        h_flex()
            .id(`chat-answer-${key}`)
            .max_w('100%')
            // the board's 30 px: a 20 px line inside 4 px and the edge, the cap 6 px down
            .min_h(30)
            .pl(6)
            .pr(12)
            .py(4)
            .line_height('20px')
            .gap(8)
            .items_center()
            .rounded(8)
            .border(1)
            .border_color(isStrong ? t.solid : t.input)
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
            .child(cap)
            .child(div().min_w(0).whitespace_normal().child(text))
    );
}
