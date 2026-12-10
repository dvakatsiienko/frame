// lists, tables and panes: how many things are shown, and how they share the room
import {
    Accordion,
    AccordionItem,
    AccordionPanel,
    AccordionTrigger,
    Button,
    Collapsible,
    DockArea,
    Pagination,
    Scrollbar,
    Tab,
    Table,
    TableBody,
    TableCaption,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tabs,
    dock_area,
    h_flex,
    h_resizable,
    h_virtual_list,
    pagination_items,
    resizable_panel,
    v_flex,
    v_resizable,
    v_virtual_list,
} from 'gpui-base';
import { View, div, list, uniform_list } from 'gpui-kit';
import { theme } from 'herdr';

import { SIZE } from './look.js';
import { stateWords } from './part-card.js';
import { accordionHeader, nestedView } from './typed-new.js';

/** @typedef {import('./deck-types.js').Theme} Theme */

const COUNT = 10_000;
const ROW = 28;
const THREADS = [
    ['clio', 'working', '54 %'],
    ['codie', 'done', '31 %'],
    ['crow', 'idle', '12 %'],
];
const COLUMNS = ['thread', 'state', 'context'];
const QUESTIONS = [
    ['What is it?', 'A list of headings, each opening its own words.'],
    ['Can two be open?', 'Yes, that is ours to decide; here only one is.'],
];

class DockPart extends View {
    /** @param {{ name?: string }} props */
    init(props) {
        this.name = props.name ?? '';
    }

    render() {
        return div()
            .p(10)
            .text_size(SIZE.secondary)
            .child(`pane «${this.name}»`);
    }
}

/** @param {import('gpui-kit').AsyncContext} cx */
export function createLists(cx) {
    let picked = 'row-2';
    let tab = 'one';
    let page = 4;
    let isOpen = true;
    /** @type {string | null} */
    let question = QUESTIONS[0]?.[0] ?? null;
    const dock = DockArea.new('playground-dock');
    for (const [name, placement] of /** @type {const} */ ([
        ['left', 'left'],
        ['first', 'center'],
        ['second', 'center'],
    ]))
        dock.add_panel(nestedView(cx, DockPart, { name }), {
            name,
            placement,
            size: 110,
        });

    /** @param {Theme} t @param {number} i */
    const row = (t, i) =>
        div()
            .h(ROW)
            .w_full()
            .px(10)
            .flex()
            .items_center()
            .text_size(SIZE.secondary)
            .when(picked === `row-${i}`, (el) => el.bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .child(`row ${i + 1}`);

    /** @param {Theme} t @param {string} id @param {import('gpui-kit').Element} rows */
    const scrolled = (t, id, rows) =>
        v_flex()
            .relative()
            .w_full()
            .h(150)
            .rounded(6)
            .overflow_hidden()
            .border_1()
            .border_color(t.border)
            .child(rows)
            .child(Scrollbar.vertical(id).absolute().inset_0());

    /** @param {Theme} t @param {string} words */
    const pane = (t, words) =>
        div()
            .size_full()
            .p(10)
            .text_size(SIZE.secondary)
            .text_color(t.muted)
            .child(words);

    /** @param {Theme} t */
    const table = (t) =>
        Table.new('threads')
            .accessibility_label('threads')
            .row_count(THREADS.length)
            .column_count(COLUMNS.length)
            .w_full()
            .text_size(SIZE.secondary)
            .child(
                TableHeader.new('head').child(
                    TableRow.new('head-row', 1)
                        .flex()
                        .border_b_1()
                        .border_color(t.border)
                        .children(
                            COLUMNS.map((name, i) =>
                                TableHead.new(`h-${name}`, i + 1)
                                    .flex_1()
                                    .py(6)
                                    .font_semibold()
                                    .child(name),
                            ),
                        ),
                ),
            )
            .child(
                TableBody.new('body').children(
                    THREADS.map((cells, r) =>
                        TableRow.new(`r-${r}`, r + 2)
                            .flex()
                            .border_b_1()
                            .border_color(t.border)
                            .hover((s) => s.bg(t.hover))
                            .children(
                                cells.map((words, c) =>
                                    TableCell.new(`c-${r}-${c}`, c + 1)
                                        .flex_1()
                                        .py(6)
                                        .child(words),
                                ),
                            ),
                    ),
                ),
            )
            .child(
                TableCaption.new('caption')
                    .pt(6)
                    .text_color(t.muted)
                    .child('a line under the table'),
            );

    return {
        id: 'lists',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: [
                    scrolled(
                        t,
                        'rows',
                        v_virtual_list(
                            'rows',
                            COUNT,
                            ROW,
                            (i) => `row-${i}`,
                            ({ end, start }) =>
                                Array.from({ length: end - start }, (_, k) =>
                                    row(t, start + k),
                                ),
                        )
                            .size_full()
                            .on_item_click((key, c) => {
                                picked = key;
                                c.notify();
                            }),
                    ),
                ],
                name: 'Long list',
                what: 'ten thousand rows of a known height, only the ones on screen drawn; press one',
            },
            {
                live: [
                    scrolled(
                        t,
                        'feed',
                        list(
                            'feed',
                            200,
                            (i) => `card-${i}`,
                            (i) =>
                                div()
                                    .w_full()
                                    .p(8)
                                    .border_b_1()
                                    .border_color(t.border)
                                    .text_size(SIZE.secondary)
                                    .child(
                                        `card ${i + 1}${', with more words'.repeat(i % 4)}`,
                                    ),
                        ).size_full(),
                    ),
                ],
                name: 'Feed',
                what: 'rows of any height, each as tall as its words',
            },
            {
                live: [
                    scrolled(
                        t,
                        'even',
                        uniform_list(
                            'even',
                            500,
                            (i) => `even-${i}`,
                            ({ end, start }) =>
                                Array.from({ length: end - start }, (_, k) =>
                                    row(t, start + k),
                                ),
                        ).size_full(),
                    ),
                ],
                name: 'Even list',
                what: 'every row as tall as the first',
            },
            {
                live: [
                    h_virtual_list(
                        'across',
                        300,
                        76,
                        (i) => `tile-${i}`,
                        ({ end, start }) =>
                            Array.from({ length: end - start }, (_, k) =>
                                div()
                                    .w(70)
                                    .h(52)
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .rounded(6)
                                    .bg(t.selected)
                                    .child(String(start + k + 1)),
                            ),
                    )
                        .w_full()
                        .h(60),
                ],
                name: 'Sideways list',
                what: 'a long row of tiles, scrolled to the side',
            },
            {
                isWide: true,
                live: [table(t)],
                name: 'Table',
                what: 'rows and columns; sorting and wide columns are ours to build',
            },
            {
                live: [
                    v_flex()
                        .w_full()
                        .gap(10)
                        .child(
                            Tabs.new('tabs')
                                .flex()
                                .gap(4)
                                .border_b_1()
                                .border_color(t.border)
                                .children(
                                    ['one', 'two', 'three'].map((name) =>
                                        Tab.new(`tab-${name}`)
                                            .selected(tab === name)
                                            .px(12)
                                            .py(6)
                                            .text_size(SIZE.secondary)
                                            .cursor_pointer()
                                            .border_b(2)
                                            .border_color(
                                                tab === name
                                                    ? t.accent
                                                    : t.background,
                                            )
                                            .hover((s) => s.bg(t.hover))
                                            .on_click((_e, c) => {
                                                tab = name;
                                                c.notify();
                                            })
                                            .child(name),
                                    ),
                                ),
                        )
                        .child(stateWords(t, `the words of tab ${tab}`)),
                ],
                name: 'Tabs',
                what: 'one of a few views at a time',
            },
            {
                live: [
                    Pagination.new('pages')
                        .accessibility_label('pages')
                        .flex()
                        .gap(4)
                        .children(
                            pagination_items(page, 12).map((item) =>
                                item.page === undefined
                                    ? div().px(4).child('…')
                                    : Button.new(`page-${item.page}`)
                                          .w(30)
                                          .h(28)
                                          .flex()
                                          .items_center()
                                          .justify_center()
                                          .rounded(4)
                                          .text_size(SIZE.secondary)
                                          .cursor_pointer()
                                          .when(item.page === page, (el) =>
                                              el
                                                  .bg(t.solid)
                                                  .text_color(
                                                      t.solid_foreground,
                                                  ),
                                          )
                                          .on_click((_e, c) => {
                                              page = item.page ?? page;
                                              c.notify();
                                          })
                                          .child(String(item.page)),
                            ),
                        ),
                ],
                name: 'Pages',
                what: 'page numbers, the far ones folded into «…»',
            },
            {
                live: [
                    Accordion.new('questions')
                        .w_full()
                        .children(
                            QUESTIONS.map(([ask = '', answer = '']) =>
                                AccordionItem.new()
                                    .open(question === ask)
                                    .border_b_1()
                                    .border_color(t.border)
                                    .header(
                                        accordionHeader(
                                            AccordionTrigger.new(`ask-${ask}`)
                                                .w_full()
                                                .py(8)
                                                .cursor_pointer()
                                                .text_size(SIZE.main)
                                                .on_change((open, c) => {
                                                    question = open
                                                        ? ask
                                                        : null;
                                                    c.notify();
                                                })
                                                .child(
                                                    `${question === ask ? '▾' : '▸'} ${ask}`,
                                                ),
                                        ),
                                    )
                                    .panel(
                                        AccordionPanel.new()
                                            .pb(8)
                                            .text_size(SIZE.secondary)
                                            .text_color(t.muted)
                                            .child(answer),
                                    ),
                            ),
                        ),
                ],
                name: 'Accordion',
                what: 'headings that open and shut their words',
            },
            {
                live: [
                    Collapsible.new()
                        .w_full()
                        .open(isOpen)
                        .child(
                            Button.new('fold')
                                .flex()
                                .justify_start()
                                .cursor_pointer()
                                .text_size(SIZE.main)
                                .on_click((_e, c) => {
                                    isOpen = !isOpen;
                                    c.notify();
                                })
                                .child(`${isOpen ? '▾' : '▸'} details`),
                        )
                        .content(stateWords(t, 'shown only while it is open')),
                ],
                name: 'Fold',
                what: 'one part that opens and shuts',
            },
            {
                live: [
                    div()
                        .w_full()
                        .h(120)
                        .overflow_hidden()
                        .border_1()
                        .border_color(t.border)
                        .child(
                            h_resizable('panes-across')
                                .h(118)
                                .child(
                                    resizable_panel()
                                        .size(120)
                                        .size_range(60, 240)
                                        .child(pane(t, 'drag the line')),
                                )
                                .child(
                                    resizable_panel().child(
                                        v_resizable('panes-down')
                                            .h(118)
                                            .w_full()
                                            .child(
                                                // a pane is never under 100 px unless told
                                                resizable_panel()
                                                    .size(58)
                                                    .size_range(30, 88)
                                                    .child(pane(t, 'top')),
                                            )
                                            .child(
                                                resizable_panel()
                                                    .size_range(30)
                                                    .child(pane(t, 'bottom')),
                                            ),
                                    ),
                                ),
                        ),
                ],
                name: 'Panes',
                what: 'side by side or stacked, the line between them dragged',
            },
            {
                isWide: true,
                live: [
                    div()
                        .w_full()
                        .h(160)
                        .border_1()
                        .border_color(t.border)
                        .child(
                            dock_area(dock)
                                .size_full()
                                .tab_bar((group) => {
                                    const now = /** @type {Theme} */ (theme());
                                    return h_flex()
                                        .h(28)
                                        .bg(now.chrome)
                                        .children(
                                            group.tabs.map((it) =>
                                                div()
                                                    .id(`dock-${it.id}`)
                                                    .px(10)
                                                    .h_full()
                                                    .flex()
                                                    .items_center()
                                                    .text_size(SIZE.small)
                                                    .cursor_pointer()
                                                    .when(it.active, (el) =>
                                                        el.bg(now.background),
                                                    )
                                                    .select_tab(group, it.index)
                                                    .drag_tab(group, it.index)
                                                    .child(
                                                        it.name
                                                            .split('/')
                                                            .pop() ?? '',
                                                    ),
                                            ),
                                        );
                                }),
                        ),
                ],
                name: 'Dock',
                what: 'panes with tabs he drags from one place to another',
            },
        ],
        title: 'Lists, tables and panes',
    };
}
