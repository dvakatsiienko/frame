// the playground: every part herdr can draw, live, one group at a time, in its own layout beside his (FRM-685). a plain
// look on purpose: it shows what can be drawn, the designer draws the look
import { Button, h_flex, v_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { layouts, props, run, theme } from 'herdr';

import { loadEmoji } from './emoji.js';
import { createButtons } from './group-buttons.js';
import { createCharts } from './group-charts.js';
import { createInputs } from './group-inputs.js';
import { createLists } from './group-lists.js';
import { createLooks } from './group-looks.js';
import { createMenus, dialogBody } from './group-menus.js';
import { createMotion } from './group-motion.js';
import { createPictures } from './group-pictures.js';
import { createSurfaces } from './group-surfaces.js';
import { createText } from './group-text.js';
import { SIZE } from './look.js';
import { partCard } from './part-card.js';
import { HEADER_HEIGHT, sans } from './ui-type.js';

/** @typedef {import('./part-card.js').Part} Part */
/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {{ id: string, title: string, parts: (t: Theme) => Part[] }} Group */

const OWN_LAYOUT = 'playground';
// the window's three buttons sit at the bar's left edge
const WINDOW_BUTTONS = 88;

export default class Playground extends View {
    /** @type {Group[]} */
    groups = [];
    shown = 'text';

    /** @param {unknown} _props @param {import('gpui-kit').AsyncContext} cx */
    init(_props, cx) {
        cx.timer.after(0, (later) => loadEmoji().then(() => later.notify()));
        // a layout block's props come through herdr's props(), never the argument
        const own = props();
        if (own?.view) return;
        this.groups = [
            createText(),
            createSurfaces(),
            createButtons(),
            createInputs(),
            createLists(cx),
            createMenus(cx),
            createCharts(),
            createPictures(),
            createMotion(),
            createLooks(),
        ];
        this.shown = String(own?.group ?? this.shown);
    }

    render() {
        const t = /** @type {Theme} */ (theme());
        const { overlay, view } = props() ?? {};
        if (view === 'dialog' || view === 'window')
            return dialogBody(t, String(overlay), view === 'window');
        return view === 'bar' ? this.bar(t) : this.page(t);
    }

    /** the way out stands in the bar: one press shows another layout @param {Theme} t */
    bar(t) {
        return h_flex()
            .size_full()
            .h(HEADER_HEIGHT)
            .pl(WINDOW_BUTTONS)
            .pr(14)
            .gap(8)
            .items_center()
            .bg(t.chrome)
            .border_b_1()
            .border_color(t.border)
            .font_family(sans())
            .text_color(t.foreground)
            .child(
                div()
                    .text_size(SIZE.heading)
                    .font_bold()
                    .child('🧩 PLAYGROUND'),
            )
            .child(div().flex_1())
            .child(
                div()
                    .text_size(SIZE.secondary)
                    .text_color(t.muted)
                    .child('go back to'),
            )
            .children(
                layouts()
                    .filter((name) => name !== OWN_LAYOUT)
                    .map((name) =>
                        Button.new(`to-${name}`)
                            .h(26)
                            .px(10)
                            .flex()
                            .items_center()
                            .rounded(4)
                            .border_1()
                            .border_color(t.border)
                            .bg(t.background)
                            .text_size(SIZE.secondary)
                            .cursor_pointer()
                            .hover((s) => s.bg(t.hover))
                            .focus((s) => s.border_color(t.accent))
                            // a press here never drags the window
                            .on_mouse_down('left', (_e, cx) =>
                                cx.stop_propagation(),
                            )
                            .on_click(() => run('layout.switch', { name }))
                            .child(name),
                    ),
            );
    }

    /** @param {Theme} t */
    page(t) {
        const group = this.groups.find((g) => g.id === this.shown);
        return h_flex()
            .size_full()
            .items_start()
            .bg(t.background)
            .font_family(sans())
            .text_color(t.foreground)
            .child(this.rail(t))
            .child(
                v_flex()
                    .id(`page-${this.shown}`)
                    .flex_1()
                    .min_w(0)
                    .h_full()
                    .overflow_y_scrollbar()
                    .child(
                        v_flex()
                            .p(24)
                            .gap(16)
                            .child(
                                div()
                                    .text_size(SIZE.heading)
                                    .font_bold()
                                    .child(group?.title ?? ''),
                            )
                            .child(
                                h_flex()
                                    .flex_wrap()
                                    .items_start()
                                    .gap(16)
                                    .children(
                                        (group?.parts(t) ?? []).map((part) =>
                                            partCard(t, part),
                                        ),
                                    ),
                            ),
                    ),
            );
    }

    /** the groups, one pressed at a time @param {Theme} t */
    rail(t) {
        return v_flex()
            .w(220)
            .h_full()
            .flex_none()
            .p(10)
            .gap(2)
            .bg(t.chrome)
            .border_r_1()
            .border_color(t.border)
            .children(
                this.groups.map((g) =>
                    Button.new(`group-${g.id}`)
                        .w_full()
                        .h(30)
                        .px(10)
                        .flex()
                        .items_center()
                        .justify_start()
                        .rounded(4)
                        .border_1()
                        .border_color(g.id === this.shown ? t.border : t.chrome)
                        .text_size(SIZE.main)
                        .cursor_pointer()
                        .when(g.id === this.shown, (el) =>
                            el.bg(t.background).font_semibold(),
                        )
                        .hover((s) => s.bg(t.hover))
                        .focus((s) => s.border_color(t.accent))
                        .selected(g.id === this.shown)
                        .on_click((_e, cx) => {
                            this.shown = g.id;
                            cx.notify();
                        })
                        .child(g.title),
                ),
            );
    }
}
