// menus and popovers: what opens over the page, and how it shuts
import {
    Button,
    Combobox,
    DatePicker,
    HoverCard,
    Input,
    InputState,
    Popover,
    Popup,
    Select,
    h_flex,
    v_flex,
} from 'gpui-base';
import { div } from 'gpui-kit';
import { closeOverlay, notify, openOverlay } from 'herdr';

import { emoji } from './emoji-names.js';
import { SIZE } from './look.js';
import { stateWords } from './part-card.js';
import { calendarState } from './typed-new.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').NativeElement} NativeElement */
/** @typedef {import('gpui-kit').Context} Context */

const CITIES = ['Kyiv', 'Lviv', 'Odesa', 'Kharkiv', 'Dnipro'];
const ACTIONS = ['Rename', 'Copy its link', 'Close'];

/** @param {Theme} t @param {NativeElement} el */
const pressed = (t, el) =>
    el
        .h(32)
        .px(12)
        .flex()
        .items_center()
        .rounded(6)
        .border_1()
        .border_color(t.input)
        .bg(t.background)
        .text_size(SIZE.secondary)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover));

/** @param {Theme} t */
const surface = (t) =>
    v_flex()
        .p(6)
        .rounded(6)
        .border_1()
        .border_color(t.border)
        .bg(t.raised)
        .text_color(t.foreground)
        .shadow_md();

/** @param {Theme} t @param {string} id @param {string} words @param {(cx: Context) => void} pick */
const item = (t, id, words, pick) =>
    Button.new(id)
        .w_full()
        .h(28)
        .px(10)
        .flex()
        .items_center()
        .justify_start()
        .rounded(4)
        .text_size(SIZE.secondary)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => pick(cx))
        .child(words);

/** @param {import('gpui-kit').AsyncContext} cx */
export function createMenus(cx) {
    /** the one part open now @type {string | null} */
    let open = null;
    let city = 'Kyiv';
    let found = '';
    let action = 'nothing picked yet';
    const calendar = calendarState();
    const search = InputState.new({ placeholder: 'type a city' });
    const matches = () =>
        CITIES.filter((name) =>
            name.toLowerCase().includes(search.value().toLowerCase()),
        );
    search.on('submit', (_e, c) => {
        found = matches()[0] ?? found;
        open = null;
        c.notify();
    });
    search.on('change', (_e, c) => {
        open = 'combobox';
        c.notify();
    });
    const handles = {
        cities: cx.focus_handle(),
        date: cx.focus_handle(),
        found: cx.focus_handle(),
        select: cx.focus_handle(),
    };

    /** @param {string} id */
    const opens =
        (id) => (/** @type {boolean} */ isOpen, /** @type {Context} */ c) => {
            open = isOpen ? id : open === id ? null : open;
            c.notify();
        };
    /** @param {string} id @param {Context} c */
    const flip = (id, c) => opens(id)(open !== id, c);

    /** @param {Theme} t */
    const month = (t) =>
        surface(t)
            .gap(6)
            .child(
                h_flex()
                    .items_center()
                    .justify_between()
                    .child(
                        pressed(t, Button.new('month-before'))
                            .on_click((_e, c) => {
                                calendar.prev_month();
                                c.notify();
                            })
                            .child('‹'),
                    )
                    .child(
                        div()
                            .text_size(SIZE.secondary)
                            .child(`${calendar.year()}-${calendar.month()}`),
                    )
                    .child(
                        pressed(t, Button.new('month-after'))
                            .on_click((_e, c) => {
                                calendar.next_month();
                                c.notify();
                            })
                            .child('›'),
                    ),
            )
            .children(
                (calendar.month_days()[0] ?? []).map((week) =>
                    h_flex().children(
                        week.map((day) =>
                            Button.new(`day-${day}`)
                                .w(30)
                                .h(28)
                                .flex()
                                .items_center()
                                .justify_center()
                                .rounded(4)
                                .text_size(SIZE.small)
                                .cursor_pointer()
                                .when(
                                    Number(day.slice(5, 7)) !==
                                        calendar.month(),
                                    (el) => el.text_color(t.dim),
                                )
                                .when(day === calendar.value(), (el) =>
                                    el
                                        .bg(t.accent)
                                        .text_color(t.accent_foreground),
                                )
                                .hover((s) => s.opacity(0.7))
                                .on_click((_e, c) => {
                                    calendar.set_value(day);
                                    open = null;
                                    c.notify();
                                })
                                .child(String(Number(day.slice(8)))),
                        ),
                    ),
                ),
            );

    return {
        id: 'menus',
        /** @param {Theme} t */
        parts: (t) => [
            {
                live: [
                    pressed(t, Button.new('hint'))
                        .tooltip('a few words, after a short rest')
                        .child('rest the pointer here'),
                ],
                name: 'Hint',
                what: 'plain words beside the pointer; its look is herdr’s own',
            },
            {
                live: [
                    Popover.new('popover')
                        .open(open === 'popover')
                        .on_open_change(opens('popover'))
                        .trigger(
                            pressed(t, Button.new('popover-press')).child(
                                'open',
                            ),
                        )
                        .content(
                            surface(t)
                                .p(14)
                                .w(220)
                                .text_size(SIZE.secondary)
                                .child(
                                    'Anything can stand here. A press outside or Esc shuts it.',
                                ),
                        ),
                ],
                name: 'Popover',
                what: 'a small surface held to a button',
            },
            {
                live: [
                    HoverCard.new('hover-card')
                        .open_delay(300)
                        .close_delay(200)
                        .trigger(
                            div()
                                .text_size(SIZE.secondary)
                                .text_color(t.accent)
                                .child(`${emoji('badge-codie')} codie`),
                        )
                        .content(
                            surface(t)
                                .p(14)
                                .w(220)
                                .gap(4)
                                .child(div().font_semibold().child('codie'))
                                .child(
                                    stateWords(t, 'writes the code of a lane'),
                                ),
                        ),
                ],
                name: 'Hover card',
                what: 'a surface the pointer opens by resting, and can move into',
            },
            {
                live: [
                    Popover.new('menu')
                        .open(open === 'menu')
                        .on_open_change(opens('menu'))
                        .trigger(
                            pressed(t, Button.new('menu-press')).child(
                                'a menu ▾',
                            ),
                        )
                        .content(
                            surface(t)
                                .w(180)
                                .children(
                                    ACTIONS.map((name) =>
                                        item(t, `act-${name}`, name, (c) => {
                                            action = `picked «${name}»`;
                                            open = null;
                                            c.notify();
                                        }),
                                    ),
                                ),
                        ),
                    stateWords(t, action),
                ],
                name: 'Menu',
                what: 'a list of actions; a right press can open it too',
            },
            {
                live: [
                    Select.new('select')
                        .accessibility_label('a city')
                        .open(open === 'select')
                        .on_open_change(opens('select'))
                        .track_focus(handles.select)
                        .content_focus_handle(handles.cities)
                        .child(
                            Popup.new(
                                'select-list',
                                pressed(t, Button.new('select-press'))
                                    .on_click((_e, c) => flip('select', c))
                                    .child(`${city} ▾`),
                            )
                                .anchor('top_left')
                                .when(open === 'select', (el) =>
                                    el.content(
                                        surface(t)
                                            .w(180)
                                            .track_focus(handles.cities)
                                            .children(
                                                CITIES.map((name) =>
                                                    item(
                                                        t,
                                                        `city-${name}`,
                                                        `${name === city ? '✓ ' : ''}${name}`,
                                                        (c) => {
                                                            city = name;
                                                            open = null;
                                                            c.notify();
                                                        },
                                                    ),
                                                ),
                                            ),
                                    ),
                                ),
                        ),
                ],
                name: 'Select',
                what: 'one value from a list; moving through it by arrows is ours to build',
            },
            {
                live: [
                    Combobox.new('combobox')
                        .open(open === 'combobox')
                        .on_open_change(opens('combobox'))
                        .content_focus_handle(handles.found)
                        .child(
                            Popup.new(
                                'combobox-list',
                                Input.new(search)
                                    .w(200)
                                    .h(32)
                                    .px(10)
                                    .rounded(6)
                                    .border_1()
                                    .border_color(t.input)
                                    .text_size(SIZE.secondary),
                            )
                                .anchor('top_left')
                                .when(open === 'combobox', (el) =>
                                    el.content(
                                        surface(t)
                                            .w(200)
                                            .track_focus(handles.found)
                                            .children(
                                                matches().map((name) =>
                                                    item(
                                                        t,
                                                        `found-${name}`,
                                                        name,
                                                        (c) => {
                                                            found = name;
                                                            open = null;
                                                            c.notify();
                                                        },
                                                    ),
                                                ),
                                            ),
                                    ),
                                ),
                        ),
                    stateWords(t, found ? `picked ${found}` : ''),
                ],
                name: 'Search and pick',
                what: 'a field that narrows its list as he types',
            },
            {
                live: [
                    DatePicker.new('date', handles.date)
                        .open(open === 'date')
                        .on_open_change(opens('date'))
                        .child(
                            // a date picker shuts on no outside press of its own: the popover around its month does
                            Popover.new('date-month')
                                .open(open === 'date')
                                .on_open_change(opens('date'))
                                .trigger(
                                    pressed(t, Button.new('date-press')).child(
                                        `📅 ${calendar.value() ?? 'pick a day'}`,
                                    ),
                                )
                                .content(month(t)),
                        ),
                ],
                name: 'Date picker',
                what: 'a month to pick a day from; the days are drawn by us',
            },
            {
                live: [
                    pressed(t, Button.new('dialog'))
                        .on_click(() =>
                            openOverlay({
                                height: 150,
                                kind: 'dialog',
                                mod: 'x-herdr-playground',
                                props: { view: 'dialog' },
                                width: 380,
                            }),
                        )
                        .child('a dialog'),
                    pressed(t, Button.new('window'))
                        .on_click(() =>
                            openOverlay({
                                height: 150,
                                key: 'playground-window',
                                kind: 'window',
                                mod: 'x-herdr-playground',
                                props: { view: 'window' },
                                width: 380,
                            }),
                        )
                        .child('a window to drag'),
                ],
                name: 'Dialog and window',
                what: 'a dialog holds the page until it shuts; a window stays and can be moved',
            },
            {
                live: [
                    pressed(t, Button.new('toast'))
                        .on_click(() =>
                            notify({
                                body: 'it leaves by itself',
                                level: 'info',
                                title: 'A notice from the playground',
                            }),
                        )
                        .child('show a notice'),
                ],
                name: 'Notice',
                what: 'a short message in the corner, pressed or left to go',
            },
        ],
        title: 'Menus and popovers',
    };
}

/** what the playground's own dialog and window hold: herdr shuts a dialog on Esc, a window never
 * @param {Theme} t @param {string} overlay @param {boolean} isWindow */
export const dialogBody = (t, overlay, isWindow) =>
    v_flex()
        .size_full()
        .p(16)
        .gap(12)
        .text_color(t.foreground)
        .child(
            div()
                .text_size(SIZE.main)
                .font_semibold()
                .child('A surface of its own'),
        )
        .child(
            stateWords(
                t,
                isWindow
                    ? 'Only the button shuts it.'
                    : 'Esc or the button shuts it.',
            ),
        )
        .child(
            h_flex().child(
                pressed(t, Button.new('shut'))
                    .on_click(() => closeOverlay(overlay))
                    .child('shut it'),
            ),
        );
