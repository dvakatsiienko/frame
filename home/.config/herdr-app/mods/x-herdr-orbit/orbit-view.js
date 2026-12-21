// orbit as drawn: each ask's card with its tick, replay and steer box, the pinned cards, each thread's section. it owns
// the widths they draw at and the id copied last; everything another view reads stays on the deck (main.js) and comes through `deps`

import { Button, h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { exec, home, settings, shared } from 'herdr';

import {
    CARD,
    COPIED_MS,
    PILL,
    areaTag,
    askMarkdown,
    askPick,
    askTitle,
    changedRanges,
    copyTexts,
    fencedParts,
    pickCommand,
    titleMarkdown,
    titleSplit,
} from './ask-card.js';
import { copyRow } from './copy-press.js';
import { SIZE, line, markdownText } from './look.js';
import { openWebLink } from './open-path.js';
import { cardPaint, cardText, tickAllTakes } from './orbit.js';
import { CARD_DEFAULTS } from './orbit-cards.js';
import { cardKind, orbitSections, orbitTabOrder } from './orbit-order.js';
import { keyCaps } from './parts.js';
import { askText } from './pictures.js';
import { createHold } from './pitcher.js';
import { pressAct, pressLabel, pressState, pushedWords } from './press.js';
import { pressButton } from './press-button.js';
import { LOCKED_TIP } from './steer-kit.js';
import { ORDER_KEY } from './thread-keys.js';
import { linkOf } from './ticket-link.js';
import { tint } from './tint.js';

// T8: a card a turn took fades to 72 %
const TAKEN_OPACITY = 0.72;
// the words a new round changed: a highlighter's yellow (FRM-753:W19, T11's ink at 10 % read as broken code spans);
// a theme with no `ask_changed` keeps the board's ink
const CHANGED_MARK = '1a';
// a quoted command's font: his terminal's, as the chat's mono look reads it
const MONO = () => String(settings().font_family ?? 'JetBrains Mono');

/** @typedef {import('./deck-types.js').AsyncContext} AsyncContext */
/** @typedef {import('./deck-types.js').Context} Context */
/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('./session-state.js').Ask} Ask */
/** @typedef {import('./shelf.js').Row} Row */

/**
 * @typedef {object} OrbitViewDeps
 * @property {(cx: Context, key: string, paths: string[]) => void} addSteerFiles files dropped on a card join its steer
 * @property {() => import('./orbit-cards.js').CardLooks} cards each card kind's emoji and colour, from his settings
 * @property {(t: Theme, key: string, isLocked: boolean) => ReturnType<typeof import('./attach-row.js').attachRow>[]} chipsOf
 * @property {() => ReturnType<typeof import('./card-files.js').createCardFiles>} files
 * @property {() => string | null} hoverSid
 * @property {() => boolean} isReduced reduce motion is on in macOS
 * @property {() => Map<string, { text: string, until: number }>} keyNotes
 * @property {() => import('./orbit-order.js').OrbitPin} pin
 * @property {(cx: AsyncContext, s: Row) => Promise<void>} pressAll
 * @property {(s: Row, id: string | null) => import('./press.js').PressRecord | undefined} recordOf his press on an ask
 * @property {(cx: Context, s: Row, ask: Ask, act: import('./presses.js').Act | null) => void} act
 * @property {() => Row[]} rows
 * @property {(sid: string | null) => void} setHoverSid
 * @property {(stops: string[]) => void} setOrbitStops
 * @property {(tabAt: Map<string, number>) => void} setTabAt
 * @property {(t: Theme, key: string, tabIndex: number, isLocked: boolean) => ReturnType<typeof import('./steer-kit.js').steerBox>} steerOf
 * @property {() => Map<string, import('gpui-base').InputState>} steers
 * @property {() => Map<string, number>} tabAt
 * @property {() => Set<string> | null | undefined} updated
 */

/** @param {OrbitViewDeps} deps */
export function createOrbitView(deps) {
    /** the id or text copied last, its ✓ shown for a moment; each copy its own record @type {{ key: string } | null} */
    let copied = null;
    // a tick or replay held to push it, one at a time, and which button it is on
    const hold = createHold();
    /** @type {string | null} */
    let heldId = null;
    /** a copy by one press: the text to the clipboard, its ✓ for `COPIED_MS` @param {Context} cx @param {string} key @param {string} text */
    function copy(cx, key, text) {
        cx.write_to_clipboard(text);
        const made = { key };
        copied = made;
        cx.notify();
        cx.timer.after(COPIED_MS, (cx) => {
            if (copied !== made) return;
            copied = null;
            cx.notify();
        });
    }
    /** what in an ask he copies: each block once, in its order; a code span is words he reads, never a press @param {Ask} ask */
    const copiesOf = (ask) => [
        ...new Set(
            (ask.title
                ? [ask.title, ask.body ?? '', ask.pick ?? '']
                : [ask.text, ask.pick ?? '']
            )
                .flatMap(copyTexts)
                .filter((c) => c.kind === 'block')
                .map((c) => c.text),
        ),
    ];

    /** a theme colour by its name, our own `ask_*` ones included @param {Theme} t @param {string} name @returns {Color} */
    const paintOf = (t, name) =>
        /** @type {Record<string, Color>} */ (t)[name] ?? t.border;

    /** @param {Row} s @param {Ask} ask */
    const isStillAsked = (s, ask) =>
        deps
            .rows()
            .find((r) => r.sid === s.sid)
            ?.asks.some(
                (a) =>
                    a.id === ask.id &&
                    a.text === ask.text &&
                    a.pick === ask.pick,
            ) === true;

    /** @param {Row} s @param {string | null} id */
    const stateOf = (s, id) => pressState(deps.recordOf(s, id));

    /** @param {Theme} t @param {Row} s @param {Ask} ask */
    function ask(t, s, ask) {
        const key = `${s.sid}:${ask.id}`;
        const steerTab = deps.tabAt().get(`steer-${key}`) ?? 0;
        const steer = deps.steers().get(key);
        const record = deps.recordOf(s, ask.id);
        const state = pressState(record);
        const isMidturn = s.activity?.state === 'working';
        const failed = record?.reason ?? null;
        const pushed = pushedWords(record);
        const isLocked = state === 'catch';
        const kind = cardKind(ask.text) ?? null;
        const labels = pressLabel(record, { isMidturn, mark: ask.mark });
        const copies = copiesOf(ask);
        const paint = cardPaint({
            isHazard: /^\s*⚠/u.test(ask.title ?? ask.text),
            kind,
            // his row at its default keeps the board's own colour
            picked:
                kind && deps.cards()[kind].color !== CARD_DEFAULTS[kind].color
                    ? deps.cards()[kind].color
                    : null,
            round: ask.round,
            state,
        });
        /**
         * a tap pitches or takes back, a hold to its end pushes, as the quill's bell (FRM-757:W6)
         * @param {string} id @param {string} label @param {'tick' | 'replay'} verdict
         * @param {{ rest: string, pitch: string, push: string }} tips
         */
        const button = (id, label, verdict, tips) => {
            const stands =
                record?.verdict === verdict && state !== 'catch'
                    ? state
                    : 'ready';
            /** @param {boolean} isPush */
            const act = (isPush) => (/** @type {Context} */ cx) => {
                // a hold ends a second after its press: an ask that left or got a new round since is not what he pressed
                if (!isStillAsked(s, ask)) return;
                deps.act(
                    cx,
                    s,
                    ask,
                    pressAct(deps.recordOf(s, ask.id), { isPush, verdict }),
                );
            };
            return pressButton(t, {
                // tick is black and replay an edge in every state: the emoji and the card's strip tell it (dima, 10 Dec)
                fadesLocked: false,
                hold: {
                    color: paintOf(t, 'working'),
                    fill: heldId === `${id}-${key}` ? hold.fill() : 0,
                    press: (cx) => {
                        heldId = `${id}-${key}`;
                        hold.press({ join: act(false), push: act(true) }, cx);
                    },
                    step: hold.step,
                },
                id: `${id}-${key}`,
                isLocked,
                label,
                lockedTip: LOCKED_TIP,
                midturn:
                    isMidturn && verdict === 'tick'
                        ? { isStill: deps.isReduced() }
                        : null,
                size: 'ask',
                tip:
                    stands === 'push'
                        ? tips.push
                        : `${stands === 'pitch' ? tips.pitch : tips.rest} · hold to wake it now`,
                variant: verdict === 'tick' ? 'primary' : 'outline',
            });
        };
        // T8's card: inside its 1 px edge a 4 px strip that follows the round corner (a left border does; a painted bar
        // under herdr's square clip would not), then the ground and the words
        const card = v_flex()
            .flex_1()
            .min_w(0)
            .gap(CARD.gap)
            .pt(CARD.padTop)
            .pr(CARD.padRight)
            .pb(CARD.padBottom)
            .pl(CARD.padLeft)
            .rounded(CARD.radius - 1)
            .border_l(CARD.strip)
            .border_color(paintOf(t, paint.strip))
            .bg(paintOf(t, paint.ground))
            // a file dropped anywhere on the card joins its steer: the box's own text field swallows a drop (his 19:33 test)
            .when(Boolean(steer) && !isLocked, (el) =>
                el.on_drop((e, cx) =>
                    deps.addSteerFiles(cx, key, e?.paths ?? []),
                ),
            )
            .children(askParts(t, s, ask, key))
            .when(copies.length > 0, (el) =>
                el.child(
                    copyRow(t, {
                        copiedId: copied?.key ?? null,
                        font: MONO(),
                        key,
                        onCopy: copy,
                        texts: copies,
                    }),
                ),
            )
            // who relayed it, muted, one line, no tooltip (FRM-670:W5–W8, dima 18:22); a session's own ask adds no row
            .when(Boolean(ask.origin), (el) =>
                el.child(
                    h_flex()
                        .w_full()
                        .child(
                            line(t.muted, SIZE.small)
                                .id(`origin-${key}`)
                                .child(ask.origin ?? ''),
                        ),
                ),
            )
            .children(
                deps
                    .files()
                    .view(
                        t,
                        ask,
                        key,
                        s.cwd,
                        linkOf(ask.link)?.kind === 'web'
                            ? [linkLine(t, ask, `link-${key}`)]
                            : [],
                    ),
            )
            .children(deps.chipsOf(t, key, isLocked))
            // T11: a write that failed says why in red, with «try again» under it, until his next press
            .when(failed !== null, (el) =>
                el.child(
                    v_flex()
                        .gap(8)
                        .items_start()
                        .child(
                            div()
                                .text_size(SIZE.secondary)
                                .line_height('20px')
                                .font_semibold()
                                .text_color(t.ansi1)
                                .child(failed ?? ''),
                        )
                        .child(
                            pill(t, `retry-${key}`, 'try again')
                                .font_semibold()
                                .cursor_pointer()
                                .hover((st) => st.border_color(t.accent))
                                .on_click((_e, cx) =>
                                    deps.act(cx, s, ask, record?.tried ?? null),
                                ),
                        ),
                ),
            )
            .when(Boolean(ask.id), (el) =>
                el.child(
                    h_flex()
                        .gap(6)
                        .pt(3)
                        .items_center()
                        .child(
                            button('tick', labels.tick, 'tick', {
                                pitch: 'queued for its next turn: click to take it back',
                                push:
                                    pushed ?? 'sending your tick to its thread',
                                rest: isMidturn
                                    ? 'tick: agree, it joins the running turn'
                                    : 'tick: agree',
                            }),
                        )
                        .child(
                            button('replay', labels.replay, 'replay', {
                                pitch: 'queued for its next turn: click to take it back',
                                push:
                                    pushed ??
                                    'sending your replay to its thread',
                                rest: 'replay: another round',
                            }),
                        )
                        .when(Boolean(steer), (row) =>
                            row.child(deps.steerOf(t, key, steerTab, isLocked)),
                        ),
                ),
            )
            // a push that reached its thread says so until a turn takes it, so 💥 never reads as a slow pitch (FRM-758:W27)
            .when(pushed !== null, (el) =>
                el.child(
                    div()
                        .text_size(SIZE.secondary)
                        .text_color(t.muted)
                        .child(pushed ?? ''),
                ),
            )
            .when((deps.keyNotes().get(key)?.until ?? 0) > Date.now(), (el) =>
                el.child(
                    div()
                        .text_size(SIZE.secondary)
                        .text_color(t.muted)
                        .child(deps.keyNotes().get(key)?.text ?? ''),
                ),
            );
        return (
            h_flex()
                .w_full()
                .min_w(0)
                .rounded(CARD.radius)
                .border_1()
                .border_color(paintOf(t, paint.edge))
                // T8: a card a turn took fades
                .when(paint.isFaded, (el) => el.opacity(TAKEN_OPACITY))
                .child(card)
        );
    }

    /**
     * T8's pill: 20 px tall, 6 px in, 5 px round, white glass on an ink edge; its leading emoji at 10, which herdr draws
     * at the board's 12 @param {Theme} t @param {string} id @param {string} label
     */
    const pill = (t, id, label) => {
        const { emoji, words } = titleSplit(label, null);
        return h_flex()
            .id(id)
            .flex_none()
            .h(PILL.height)
            .px(PILL.padX)
            .gap(4)
            .items_center()
            .rounded(PILL.radius)
            .border_1()
            .border_color(paintOf(t, 'ask_pill_edge'))
            .bg(paintOf(t, 'ask_pill'))
            .whitespace_nowrap()
            .text_size(SIZE.small)
            .text_color(t.muted)
            .when(Boolean(emoji), (el) =>
                el.child(
                    div()
                        .text_size(PILL.emoji)
                        .child(emoji ?? ''),
                ),
            )
            .child(words);
    };

    /**
     * an ask in T8's rows: its emoji, the title wrapping beside it, never cut, and its pills (the round from two on, the
     * area, the id) on the title's first line; the body in grey, the ➡️ pick in ink; from round two the words that
     * changed marked and his steer it answers under the pick (T11)
     * @param {Theme} t @param {Row} s @param {Ask} ask @param {string} key
     */
    function askParts(t, s, ask, key) {
        const full = ask.title
            ? askTitle(
                  { ...ask, title: askText(ask.title, home()) },
                  deps.cards(),
              )
            : cardText(askText(ask.text, home()), deps.cards());
        const { emoji, words } = titleSplit(full, ask.round);
        const tag = areaTag(ask);
        const before = ask.round
            ? (ask.before?.body ?? ask.before?.text)
            : null;
        // a fenced block stays a fence, so herdr draws its own code box, its lines exact; the words around it as small markdown
        const body = ask.title
            ? fencedParts(ask.body ?? '').map((part, i) => {
                  const id = i === 0 ? `body-${key}` : `body-${key}-${i}`;
                  if (part.kind !== 'words')
                      return bodyText(
                          id,
                          `\`\`\`${part.lang}\n${part.text}\n\`\`\``,
                          t.muted,
                      );
                  const md = askMarkdown(askText(part.text, home()));
                  const view = bodyText(id, md, t.muted);
                  return before === null || before === undefined
                      ? view
                      : changedRanges(
                            askMarkdown(askText(before, home())),
                            md,
                        ).reduce(
                            (el, { end, start }) =>
                                el.highlight_range(
                                    start,
                                    end,
                                    /** @type {Record<string, Color>} */ (t)
                                        .ask_changed ??
                                        tint(t.foreground, CHANGED_MARK),
                                ),
                            view,
                        );
              })
            : [];
        return [
            h_flex()
                .id(`head-${key}`)
                .w_full()
                .min_h(22)
                .gap(PILL.gap)
                .items_start()
                .when(Boolean(emoji), (el) =>
                    el.child(
                        div()
                            .flex_none()
                            .min_w(19)
                            // herdr draws an emoji a fifth larger than a browser: 12.5 draws T8's 15
                            .text_size(12.5)
                            .line_height('20px')
                            .child(emoji ?? ''),
                    ),
                )
                .child(
                    div()
                        .flex_1()
                        .min_w(0)
                        .child(
                            markdownText(
                                `title-${key}`,
                                titleMarkdown(words),
                                t.foreground,
                                SIZE.secondary + 1,
                            ).line_height('20px'),
                        ),
                )
                .when((ask.round ?? 0) > 1, (el) =>
                    el.child(pill(t, `round-${key}`, `🔁 ${ask.round}`)),
                )
                .when(Boolean(tag), (el) =>
                    el.child(pill(t, `area-${key}`, tag ?? '')),
                )
                .when(Boolean(ask.id), (el) => el.child(idPill(t, s, ask))),
            ...body,
            ...(ask.pick ? [pickLine(t, ask.pick, key)] : []),
            ...(ask.round && ask.asked
                ? [
                      div()
                          .id(`asked-${key}`)
                          .text_size(SIZE.small)
                          .line_height('18px')
                          .text_color(t.dim)
                          .child(`🔁 you asked: «${ask.asked}»`),
                  ]
                : []),
        ];
    }

    /** an ask's body or pick as T8 sets it: 13 px words on 20 px lines @param {string} id @param {string} md @param {Color} color */
    const bodyText = (id, md, color) =>
        markdownText(id, md, color, SIZE.secondary).line_height('20px');

    /** the ask's id as the title row's last pill; a click copies it bare, its ✓ over the id so the row never moves @param {Theme} t @param {Row} s @param {Ask} ask */
    function idPill(t, s, ask) {
        const key = `${s.sid}:${ask.id}`;
        const isCopied = copied?.key === key;
        return pill(t, `id-${key}`, '')
            .relative()
            .tab_stop(false)
            .cursor_pointer()
            .hover((st) => st.text_color(t.foreground).border_color(t.accent))
            .tooltip('copy')
            .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => {
                cx.stop_propagation();
                copy(cx, key, ask.id ?? '');
            })
            .child(
                div()
                    .opacity(isCopied ? 0 : 1)
                    .child(ask.id ?? ''),
            )
            .when(isCopied, (el) =>
                el.child(
                    h_flex()
                        .absolute()
                        .inset_0()
                        .justify_center()
                        .items_center()
                        .child('✓'),
                ),
            );
    }

    /**
     * the ➡️ line in ink, as T8 draws it; a quoted command under its words, monospace, wrapped at the card's edge, never
     * one run past it (FRM-620:W15) @param {Theme} t @param {string} pick @param {string} key
     */
    function pickLine(t, pick, key) {
        const parts = pickCommand(pick);
        if (!parts)
            return markdownText(
                `pick-${key}`,
                askMarkdown(askPick(pick)),
                t.foreground,
                SIZE.secondary,
            ).line_height('20px');
        return h_flex()
            .id(`pick-${key}`)
            .w_full()
            .items_start()
            .gap(6)
            .text_size(SIZE.secondary)
            .text_color(t.foreground)
            .child(div().flex_none().child('➡️'))
            .child(
                v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(2)
                    .when(Boolean(parts.words), (el) =>
                        el.child(
                            markdownText(
                                `pick-words-${key}`,
                                askMarkdown(parts.words),
                                t.foreground,
                                SIZE.secondary,
                            ),
                        ),
                    )
                    .child(
                        markdownText(
                            `pick-command-${key}`,
                            askMarkdown(parts.command),
                            t.foreground,
                            SIZE.secondary,
                        ).font_family(MONO()),
                    ),
            );
    }

    /**
     * the ask's web or app link on its files' row, as T20 draws it: «🔗 », then its host or its app underlined in ink;
     * it opens outside; a file link is a pill with the others
     * @param {Theme} t @param {Ask} ask @param {string} id
     */
    function linkLine(t, ask, id) {
        const shown = linkOf(ask.link);
        return (
            h_flex()
                .id(id)
                .tab_stop(false)
                .flex_none()
                .gap(4)
                .items_center()
                .text_size(SIZE.secondary)
                .text_color(t.foreground)
                .cursor_pointer()
                .hover((st) => st.text_color(t.accent))
                .on_click((_e, cx) =>
                    openWebLink(
                        ask.link ?? '',
                        (url) => cx.open_url(url),
                        exec,
                    ),
                )
                // herdr draws an emoji a fifth larger than a browser: 10.8 draws T20's 13
                .child(div().text_size(10.8).child('🔗'))
                .child(
                    div()
                        .underline()
                        .child(shown?.label ?? ''),
                )
        );
    }

    /** a section's heading, the thread its asks come from @param {Theme} t @param {Row} s */
    const senderName = (t, s) =>
        line(t.foreground, SIZE.secondary)
            .h(24)
            .flex()
            .items_center()
            .flex_1()
            .font_semibold()
            .child(s.name);

    // look and 🧪 cards from every thread lead (or close, by his setting), then each thread in the agents list's order
    /** @param {Theme} t */
    function orbit(t) {
        const sections = orbitSections(
            deps.rows(),
            /** @type {number[] | null} */ (shared(ORDER_KEY)),
            deps.pin(),
        );
        // only a steer box drawn as a box is a stop: a delivered ask's steer is plain words
        const stops = orbitTabOrder(
            sections,
            (s, ask) =>
                deps.steers().has(`${s.sid}:${ask.id}`) &&
                stateOf(s, ask.id) !== 'catch',
        );
        // the render publishes these as orbit's Tab stops
        deps.setOrbitStops(stops);
        // built before the cards draw, which read their box's place from it
        deps.setTabAt(new Map(stops.map((id, i) => [id, i + 1])));
        return sections.map((section) => {
            if (section.kind === 'pinned')
                return v_flex().children(
                    section.groups.map(({ asks, row }) =>
                        v_flex()
                            .px(12)
                            .py(4)
                            .gap(8)
                            .child(
                                h_flex()
                                    .items_center()
                                    .child(senderName(t, row)),
                            )
                            .children(asks.map((ask) => view.ask(t, row, ask))),
                    ),
                );
            const s = section.row;
            const canTickAll =
                tickAllTakes(s.asks, (id) => stateOf(s, id)).length > 0;
            return (
                v_flex()
                    .id(`asker-${s.sid}`)
                    .tab_stop(false)
                    .px(12)
                    .py(4)
                    .gap(8)
                    // ⌘⇧K ticks the asker under the pointer
                    .on_hover((isOn) => {
                        if (isOn) deps.setHoverSid(s.sid);
                        else if (deps.hoverSid() === s.sid)
                            deps.setHoverSid(null);
                    })
                    .child(
                        h_flex()
                            .gap(8)
                            .items_center()
                            .child(senderName(t, s))
                            .when(canTickAll, (row) =>
                                row.child(
                                    Button.new(`tick-all-${s.sid}`)
                                        .tab_stop(false)
                                        .h(22)
                                        .px(8)
                                        .flex_none()
                                        .flex()
                                        .items_center()
                                        .rounded(5)
                                        .border_1()
                                        .border_color(t.input)
                                        .bg(t.chip_ground ?? t.raised)
                                        .text_size(SIZE.small)
                                        .text_color(t.muted)
                                        .cursor_pointer()
                                        .hover((st) => st.bg(t.hover))
                                        .on_click((_e, cx) =>
                                            cx.spawn((cx) =>
                                                deps.pressAll(cx, s),
                                            ),
                                        )
                                        .gap(5)
                                        .child(
                                            div()
                                                .font_semibold()
                                                .child('🛎️ tick all'),
                                        )
                                        .child(
                                            keyCaps(t, ['⌘', '⇧', 'K'], {
                                                isSequence: true,
                                            }),
                                        ),
                                ),
                            ),
                    )
                    .children(section.asks.map((ask) => view.ask(t, s, ask)))
            );
        });
    }

    /**
     * ⌘⇧C in an ask's steer box: its first block copied, the ✓ on that press; null when it has none
     * @param {Context} cx @param {Row} s @param {Ask} ask
     */
    function copyFirst(cx, s, ask) {
        const [text] = copiesOf(ask);
        if (text === undefined) return null;
        copy(cx, `copy-${s.sid}:${ask.id}-0`, text);
        return text;
    }

    const view = {
        /** the quill's two hold rows, read here too: one hold everywhere @param {Record<string, unknown>} values */
        applySettings(values) {
            hold.setTiming({
                delay: Number(values['chatter.send.holdDelay']),
                push: Number(values['chatter.send.holdPush']),
            });
        },
        ask,
        copiesOf,
        copyFirst,
        /** the pointer let go anywhere: a hold its button did not end is over @param {Context} cx */
        endHold: (cx) => hold.step('cancel', cx),
        orbit,
    };
    return view;
}
