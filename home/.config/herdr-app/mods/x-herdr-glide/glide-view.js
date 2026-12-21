// glide under antenna (FRM-618 slice C): x-herdr-glide draws each running lane's card at the
// sidebar's bottom, reads lanes.json on its own, and sizes its block to its cards so it grows up as lanes join

import { TextView, h_flex, v_flex } from 'gpui-base';
import { div, image } from 'gpui-kit';
import { exec, run, shared, theme } from 'herdr';

import { createCutLines } from './cut-line.js';
import { createListDrag } from './drag-view.js';
import {
    cardKey,
    inHisOrder,
    loadOrder,
    movedOrder,
    saveOrder,
} from './glide-order.js';
import { glideResize } from './glide-size.js';
import { laneTicket, lanesShown, stepMark, waitLine } from './lanes.js';
import { SIZE, bar, line } from './look.js';
import { LANES, json, onShelfWrite } from './shelf.js';
import { THREADS_KEY } from './thread-facts.js';
import { ticketUrl } from './ticket-link.js';
import { tint } from './tint.js';
import { sans } from './ui-type.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('./deck-types.js').Context} Context */
/** @typedef {import('./lanes.js').Lane} Lane */
/** @typedef {import('./lanes.js').LaneItem} LaneItem */

const DIR = 'mods/x-herdr-glide';

// a read that gave nothing is asked again this soon, with no write to wake it
const REREAD_MS = 2000;

// below this the sidebar is a rail, the width antenna draws its own rail at
const RAIL_PX = 160;

// the space between two cards, which the drag slides a card by
const CARD_GAP = 6;

/**
 * @param {string} block the layout node glide sizes, the copy's `props.block`
 * @param {import('./glide-order.js').OrderStore} [store] where his order of the cards is kept, herdr's storage
 */
export function createGlide(block, store = localStorage) {
    /** @type {Lane[]} the cards in his order */
    let lanes = [];
    let order = loadOrder(store);
    /** @type {ReturnType<typeof createListDrag<string>> | null} one drag, made with the copy's focus at init */
    let drag = null;
    /** @type {Map<string, number>} each card's measured height: an open card is taller, the drag passes it at its own half */
    const heights = new Map();
    /** the cards opened to every step @type {Set<string>} */
    const open = new Set();
    const cutLine = createCutLines();
    let width = Infinity;
    // the block's own height and its cards' height, both measured
    let blockPx = 0;
    let contentPx = 0;

    let reads = 0;
    /** @param {Context} cx */
    const read = (cx) =>
        cx.spawn(async (cx) => {
            const mine = ++reads;
            const body = await json(LANES);
            // a read that answers after a later one draws nothing
            if (mine !== reads) return;
            // a file that would not read: the cards stay
            if (!body) {
                cx.timer.after(REREAD_MS, (later) => {
                    if (mine === reads) read(later);
                });
                return;
            }
            lanes = inHisOrder(lanesShown(body), order);
            // a gone card's height goes with it
            const shown = new Set(lanes.map(keyOf));
            for (const key of heights.keys())
                if (!shown.has(key)) heights.delete(key);
            cx.notify();
        });

    const fit = () => {
        const px = glideResize({ blockPx, contentPx, lanes: lanes.length });
        if (px !== null) run('layout.resize', { id: block, px });
    };

    const keyOf = cardKey;

    /**
     * a card's one line, its whole words on hover while «…» cuts it; none pops up over a dragged card
     * @param {string} id @param {import('gpui-kit').Color} color @param {number} size @param {string} text
     */
    const words = (id, color, size, text) => {
        const el = line(color, size).child(text);
        return drag && !drag.isIdle()
            ? el
            : cutLine(id, el, text).text_size(size);
    };

    /**
     * what a card shows, drawn again for its ghost while he drags it: its room and T11's strip with it, so the two agree
     * @param {Theme} t @param {Lane} l @param {string | null} wait its wait line @param {import('gpui-kit').Element} box
     */
    const cardBody = (t, l, wait, box) => {
        const el = box
            .relative()
            .overflow_hidden()
            .pt(9)
            .pr(12)
            .pb(wait ? 9 : 8)
            .pl(wait ? 16 : 12)
            .gap(6)
            // T11: a lane that waits on someone wears a pale 4 px strip at its left
            .when(Boolean(wait), (el) =>
                el.child(
                    div()
                        .absolute()
                        .top(0)
                        .bottom(0)
                        .left(0)
                        .w(4)
                        .bg(
                            /** @type {Record<string, any>} */ (t).glide_wait ??
                                t.working,
                        ),
                ),
            );
        const items = l.items ?? [];
        const current = Math.min(l.current ?? 0, items.length);
        const key = keyOf(l);
        const isOpen = open.has(key);
        const now = items[current];
        const ticketId = laneTicket(l);
        const ticket = ticketUrl(ticketId);
        /** T7's step row: 22 px at 13, the nigiri for a done step, 🔪 for the one we are on, 🐟 for the rest @param {LaneItem} item @param {number} i */
        const step = (item, i) =>
            h_flex()
                .h(22)
                .gap(8)
                .items_center()
                .text_size(SIZE.secondary)
                .child(
                    h_flex()
                        .w(16)
                        .flex_none()
                        .justify_center()
                        .map((el) => {
                            const mark = stepMark(item, i, current);
                            if (mark === '✓')
                                return el.child(
                                    image(`${DIR}/nigiri.svg`)
                                        .w('19px')
                                        .h('14px')
                                        .flex_none(),
                                );
                            // dima's pick, 15 Dec 17:35: 🔪 the step we are on, 🐟 each still to come; herdr draws an emoji a
                            // fifth larger, so 11 draws the nigiri's 14
                            return el
                                .text_size(11)
                                .child(mark === '▸' ? '🔪' : '🐟');
                        }),
                )
                .child(
                    words(
                        `glide-step-${key}-${i}`,
                        { '·': t.dim, '▸': t.foreground, '✓': t.muted }[
                            stepMark(item, i, current)
                        ],
                        SIZE.secondary,
                        item.text,
                    ).when(stepMark(item, i, current) === '▸', (el) =>
                        el.font_semibold(),
                    ),
                );
        return el
            .child(
                h_flex()
                    .h(22)
                    .gap(8)
                    .items_center()
                    .child(
                        words(
                            `glide-title-${key}`,
                            t.foreground,
                            14,
                            l.title,
                        ).font_semibold(),
                    )
                    .when(Boolean(ticket), (el) =>
                        el.child(
                            h_flex()
                                .id(`lane-ticket-${key}`)
                                .flex_none()
                                .h(20)
                                .px(6)
                                .items_center()
                                .rounded(5)
                                .border_1()
                                .border_color(tint(t.foreground, '38'))
                                .bg(t.chip_ground ?? t.raised)
                                .text_size(SIZE.small)
                                .text_color(t.muted)
                                .cursor_pointer()
                                .hover((st) =>
                                    st.text_color(t.foreground).underline(),
                                )
                                .on_mouse_down('left', (_e, cx) =>
                                    cx.stop_propagation(),
                                )
                                .on_click((_e, cx) => {
                                    cx.stop_propagation();
                                    cx.spawn(async () => {
                                        await exec('open', [
                                            ticket ?? '',
                                        ]).catch(
                                            /** @returns {null} */ () => null,
                                        );
                                    });
                                })
                                .child(ticketId ?? ''),
                        ),
                    )
                    .child(
                        div()
                            .flex_none()
                            .text_size(SIZE.small)
                            .text_color(t.muted)
                            .child(`${l.done ?? current}/${items.length}`),
                    ),
            )
            .child(
                h_flex()
                    .h(8)
                    .items_center()
                    .child(
                        bar(
                            t,
                            items.length
                                ? (100 * (l.done ?? current)) / items.length
                                : 0,
                            '100%',
                            /** @type {Record<string, any>} */ (t).glide_bar ??
                                t.working,
                            /** @type {Record<string, any>} */ (t)
                                .glide_bar_soft ?? t.working,
                        ),
                    ),
            )
            .when(Boolean(wait), (el) =>
                el.child(
                    h_flex()
                        .items_start()
                        .gap(8)
                        .text_size(SIZE.secondary)
                        .line_height('20px')
                        .text_color(t.foreground)
                        .child(
                            // T11 draws ⏳; dima's pick for every wait line is 🔭 (15 Dec 17:26)
                            div().w(16).flex_none().text_center().child('🔭'),
                        )
                        .child(
                            div()
                                .id(`lane-wait-${key}`)
                                .flex_1()
                                .min_w(0)
                                .child(
                                    TextView.markdown(
                                        `lane-wait-text-${key}`,
                                        wait ?? '',
                                    ),
                                ),
                        ),
                ),
            )
            .when(isOpen, (el) =>
                el.child(v_flex().children(items.map((it, i) => step(it, i)))),
            )
            .when(!isOpen && Boolean(now) && !wait, (el) =>
                now ? el.child(step(now, current)) : el,
            );
    };

    /** @param {Theme} t @param {Lane} l @param {number} at its place among the cards */
    const card = (t, l, at) => {
        const key = keyOf(l);
        const wait = waitLine(
            shared(THREADS_KEY),
            l.linkedIds?.codie,
            Date.now(),
        );
        const el = cardBody(
            t,
            l,
            wait,
            v_flex()
                .id(`lane-${key}`)
                .min_w(0)
                .rounded(10)
                .border_1()
                // T7's white card, the dark board's 8 % white: our own theme names
                .border_color(
                    /** @type {Record<string, any>} */ (t).lane_card_edge ??
                        t.border,
                )
                .bg(
                    /** @type {Record<string, any>} */ (t).lane_card ??
                        t.raised,
                )
                .cursor_pointer()
                .hover((st) => st.bg(t.hover))
                .on_size_change((size) => heights.set(key, size.height)),
        );
        return drag
            ? drag.item(
                  el,
                  {
                      from: at,
                      item: key,
                      key,
                      label: `🛼 ${l.title}`,
                      look: () => cardBody(t, l, wait, v_flex().size_full()),
                      places: lanes.length,
                      sizes: () => {
                          const all = lanes.map((c) => heights.get(keyOf(c)));
                          return all.every((h) => h !== undefined)
                              ? /** @type {number[]} */ (all)
                              : undefined;
                      },
                      targetFor: () => at,
                  },
                  t,
              )
            : el;
    };

    /** the cards, the drag's whole zone: a drag past its edge springs home @param {Theme} t */
    const cards = (t) => {
        const list = v_flex()
            .id('x-herdr-glide-zone')
            .relative()
            .w_full()
            .gap(CARD_GAP)
            .children(lanes.map((l, i) => card(t, l, i)));
        // the padding sits outside the zone, so the ghost, as wide as the zone, is as wide as a card
        return v_flex()
            .w_full()
            .child(
                drag
                    ? drag
                          .zone(list)
                          .children([drag.ghost(t)].filter((g) => g !== null))
                    : list,
            );
    };

    return {
        /** @param {Context} cx */
        init(cx) {
            const keys = cx.focus_handle();
            drag = createListDrag({
                axis: 'y',
                focus: () => keys,
                gap: CARD_GAP,
                // a click opens the card to every step or folds it; a drag never does
                onClick: (key) => {
                    open.has(key) ? open.delete(key) : open.add(key);
                },
                // the card by its key: a lanes.json read during the drag may have moved its index
                onMove: (key, _from, to) => {
                    const from = lanes.findIndex((l) => keyOf(l) === key);
                    if (from < 0) return;
                    order = movedOrder(lanes, from, to);
                    saveOrder(store, order);
                    lanes = inHisOrder(lanes, order);
                },
            });
            onShelfWrite(cx, LANES, read);
        },

        render() {
            const t = /** @type {Theme} */ (theme());
            const isRail = width < RAIL_PX;
            const head = isRail
                ? div()
                      .py(8)
                      .text_size(SIZE.secondary)
                      .text_color(t.foreground)
                      .child(`🛼 ${lanes.length}`)
                : // T7's head: the 🛼 at its 17 px (herdr draws an emoji a fifth larger) and «glide» at 16
                  h_flex()
                      .h(32)
                      .px(2)
                      .gap(8)
                      .items_center()
                      .child(
                          div()
                              .text_size(17 / 1.2)
                              .child('🛼'),
                      )
                      .child(
                          div()
                              .text_size(16)
                              .font_semibold()
                              .text_color(t.foreground)
                              .child('glide'),
                      );
            return (
                v_flex()
                    .id('x-herdr-glide')
                    .cursor_default()
                    .font_family(sans())
                    .size_full()
                    // inside the column's 1 px white edge and 12 px corner (T7): a square ground would poke past the curve
                    .rounded_b(11)
                    .bg(t.chrome)
                    .on_size_change((size, cx) => {
                        const wasRail = isRail;
                        width = size.width;
                        blockPx = size.height;
                        fit();
                        if (width < RAIL_PX !== wasRail) cx.notify();
                    })
                    .child(
                        v_flex()
                            .id('x-herdr-glide-scroll')
                            .size_full()
                            .min_w(0)
                            .overflow_x_hidden()
                            // the block's whole height: one dragged taller than the cap scrolls in all of it (his 16:52 shot)
                            .overflow_y_scroll()
                            .child(
                                v_flex()
                                    .id('x-herdr-glide-cards')
                                    .w_full()
                                    .pb(8)
                                    .when(isRail, (el) => el.items_center())
                                    // T7: a hairline over the block, then the head and the cards 6 px apart
                                    .when(!isRail && lanes.length > 0, (el) =>
                                        el
                                            .border_t_1()
                                            .border_color(
                                                tint(t.foreground, '1f'),
                                            )
                                            .px(10)
                                            .pt(6)
                                            .pb(10)
                                            .gap(6),
                                    )
                                    .on_size_change((size) => {
                                        contentPx = size.height;
                                        fit();
                                    })
                                    .when(lanes.length > 0, (el) =>
                                        el
                                            .child(head)
                                            .when(!isRail, (el2) =>
                                                el2.child(cards(t)),
                                            ),
                                    ),
                            ),
                    )
            );
        },

        /** his order read again from the store, after one was carried into it */
        reorder() {
            order = loadOrder(store);
            lanes = inHisOrder(lanes, order);
        },
    };
}
