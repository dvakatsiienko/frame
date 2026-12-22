// x-herdr-settings, «settings» (FRM-638 slice 7), drawn by this chat, shaped like shepherdr's: a card in the middle of herdr, a page
// list on the left, each row a title, a short line where it needs one, and its control on the right; one head over both
// columns stays while the rows scroll. rows come from settings-model.js,
// values from the one settings file through settings-io.js; colours only from theme(), so it follows herdr's theme
import {
    Input,
    InputState,
    ScrollHandle,
    Textarea,
    TextareaState,
    h_flex,
    v_flex,
} from 'gpui-base';
import { div, image, svg } from 'gpui-kit';
import { closeOverlay, notify, theme, watchFolder } from 'herdr';

import { focusBorder } from './focus-ring.js';
import { hinted } from './hint.js';
import { rebind } from './hotkeys.js';
import { ICONS } from './icons.js';
import { stepper } from './parts.js';
import {
    keysView,
    metalHudNow,
    readKeys,
    readShownSettings,
    saveKeys,
    setMetalHud,
    settingsDir,
    windDefaults,
    writeSettings,
} from './settings-io.js';
import {
    orbitNoteDefaults,
    pages,
    rowWords,
    settingRows,
} from './settings-model.js';
import { escapeAct, keepPage, pageOnOpen } from './settings-page.js';
import {
    boxText,
    nextStep,
    noteHint,
    noteShown,
    noteStored,
    noteWrite,
    numberTyped,
    settingChange,
    settledPending,
    withoutLostLines,
} from './settings-store.js';
import { createSettingsTab } from './settings-tab.js';
import { isDark, tint } from './tint.js';
import { SIZE } from './ui-type.js';

// the panels' own scale: both words of the head alike, a group's heading a step over its rows, so the two never mix up
const TEXT = {
    body: SIZE.secondary,
    head: SIZE.heading,
    heading: SIZE.main,
    label: SIZE.small,
};
const CARD_MAX_H = 852;
// how often an open window looks at the second wind lines in force
const WIND_LOOK_MS = 2000;
// the board's head: 56 of row and its 1 px hairline
const HEAD_H = 57;
const NAV_W = 220;
const PAGE_X = 28;

// the boards' hairlines and grounds are an ink at an alpha: T9's the theme's ink, T22's white, a step softer
/** @type {Map<string, string>} */
const DARK_ALPHA = new Map([
    ['09', '08'],
    ['12', '0f'],
    ['1f', '17'],
    ['29', '24'],
    ['2e', '2e'],
    ['4d', '4d'],
]);
/** a board's ink at its alpha @param {any} t @param {string} alpha two hex digits, the light board's */
const ink = (t, alpha) =>
    isDark(t)
        ? tint('#ffffff', DARK_ALPHA.get(alpha) ?? alpha)
        : tint(t.foreground, alpha);

/** @typedef {import('./settings-model.js').Row} Row */
/** @typedef {import('./settings-model.js').Page} Page */
/** @typedef {ReturnType<typeof keysView>} KeysShown */

/**
 * the window's state and its presses; `render` draws it
 * @param {{ page: string, overlay: string }} at @param {any} cx
 */
export function createSettingsWindow(at, cx) {
    const s = {
        /** the box that holds the keyboard, null for none: a press elsewhere in the card takes the keyboard back */
        boxFocus: /** @type {any} */ (null),
        isNotesReady: false,
        keyCapture: cx.focus_handle(),
        keys: /** @type {KeysShown} */ (keysView({})),
        keysNote: '',
        noteBoxes: /** @type {Map<string, any>} */ (new Map()),
        noteDefaults: /** @type {Record<string, string>} */ ({}),
        notes: /** @type {Record<string, string>} */ ({}),
        page: pageOnOpen(localStorage, at.overlay, at.page, Date.now()),
        pending: /** @type {Record<string, unknown>} */ ({}),
        recording: /** @type {string | null} */ (null),
        values: /** @type {Record<string, unknown>} */ ({}),
        /** the window's own keys: Esc, wherever focus sits inside it */
        windowKeys: cx.focus_handle(),
        /** a one-line box per word row: his word for a reaction, kept at Enter or when he leaves the box */
        wordBoxes: /** @type {Map<string, any>} */ (new Map()),
    };
    /** keeps which box holds the keyboard @param {any} box */
    const heldBy = (box) => {
        box.on('focus', (/** @type {any} */ _e, /** @type {any} */ cx) => {
            s.boxFocus = box;
            cx.notify();
        });
        box.on('blur', (/** @type {any} */ _e, /** @type {any} */ cx) => {
            if (s.boxFocus === box) s.boxFocus = null;
            cx.notify();
        });
    };
    // a box per note row, made here since a text state is never made while drawing
    for (const r of settingRows) {
        if (r.control.kind === 'emoji' || r.control.kind === 'number') {
            const isNumber = r.control.kind === 'number';
            const box = InputState.new({ placeholder: String(r.default) });
            // a refused emoji or number says why on its row and the box takes the kept one back; an empty emoji box is the
            // default, an empty number box the kept number
            /** @param {any} _e @param {any} cx */
            const keep = (_e, cx) => {
                // a save still in flight is the kept value, so a quick second edit is judged against it
                const was = s.pending[r.key] ?? s.values[r.key] ?? r.default;
                const text = String(box.value()).trim();
                const typed = isNumber
                    ? numberTyped(text, was)
                    : text || r.default;
                if (!s.isNotesReady) return;
                if (typed === was) {
                    const { [r.key]: _done, ...rest } = s.notes;
                    s.notes = rest;
                    if (isNumber && text !== String(was))
                        box.set_value(String(was));
                    cx.notify();
                    return;
                }
                change(r.key, typed, cx);
                if (s.notes[r.key] || typed === r.default)
                    box.set_value(String(s.notes[r.key] ? was : typed));
            };
            box.on('submit', keep);
            box.on('blur', keep);
            heldBy(box);
            s.wordBoxes.set(r.key, box);
            continue;
        }
        if (r.control.kind === 'word') {
            const box = InputState.new({ placeholder: String(r.default) });
            /** @param {any} _e @param {any} cx */
            const keep = (_e, cx) => {
                const word = String(box.value()).trim();
                // nothing is kept before the stored words are read, nor a word that did not change
                if (
                    !s.isNotesReady ||
                    (word || r.default) === (s.values[r.key] ?? r.default)
                )
                    return;
                writeSettings({ [r.key]: word || r.default }).catch((e) =>
                    notify({
                        body: String(e?.message ?? e),
                        level: 'error',
                        title: 'the word was not saved',
                    }),
                );
                if (!word) box.set_value(String(r.default));
                cx.notify();
            };
            box.on('submit', keep);
            box.on('blur', keep);
            heldBy(box);
            s.wordBoxes.set(r.key, box);
            continue;
        }
        if (r.control.kind !== 'text') continue;
        const box = TextareaState.new({});
        heldBy(box);
        box.set_auto_grow(3, 10);
        box.on('change', (/** @type {any} */ _e, /** @type {any} */ cx) =>
            cx.notify(),
        );
        s.noteBoxes.set(r.key, box);
    }
    // a place per page: one shared by all of them opens the next page where the last one stood
    const scrolls = new Map(pages.map((p) => [p.id, ScrollHandle.new()]));
    const tab = createSettingsTab({
        boxOf: (key) => s.wordBoxes.get(key) ?? s.noteBoxes.get(key),
        change: (key, value, cx) => change(key, value, cx),
        cx,
        heldBox: () => s.boxFocus,
        page: () => pages.find((p) => p.id === s.page),
        record(keystroke, cx) {
            if (!s.recording) return false;
            recordKey(keystroke, cx);
            return true;
        },
        rowNow: (r) => s.pending[r.key] ?? s.values[r.key] ?? r.default,
        rows: settingRows,
        scrollOf: (id) => scrolls.get(id),
    });
    cx.spawn(async (/** @type {any} */ cx) => {
        s.keys = keysView((await readKeys()).keys);
        cx.notify();
    });
    // the window takes the keyboard once it is drawn, so its first Esc closes it
    cx.timer.after(50, () => s.windowKeys.focus());
    cx.spawn(async (/** @type {any} */ cx) => {
        const hud = await metalHudNow().catch(() => null);
        await writeSettings(
            hud == null ? {} : { 'chatter.metalHud': hud },
        ).catch((e) =>
            notify({
                body: String(e?.message ?? e),
                level: 'error',
                title: 'your settings can not be saved',
            }),
        );
        s.noteDefaults = { ...orbitNoteDefaults, ...(await windDefaults()) };
        s.values = (await readShownSettings()).shown;
        for (const [key, box] of s.noteBoxes)
            box.set_value(noteShown(s.values[key], s.noteDefaults[key] ?? ''));
        for (const [key, box] of s.wordBoxes)
            box.set_value(String(s.values[key] ?? ''));
        s.isNotesReady = true;
        cx.notify();
        // the stash takes a pressed line seconds later and writes it outside the watched folder
        const look = () =>
            cx.timer.after(WIND_LOOK_MS, async () => {
                await show(cx);
                look();
            });
        look();
        // a change made elsewhere (the old chat's window, a shell) shows here too
        for (;;) {
            await watchFolder(settingsDir());
            await show(cx);
        }
    });

    /** what is stored and in force now, drawn only when it moved @param {any} cx */
    async function show(cx) {
        const { shown, stored } = await readShownSettings();
        const pending = withoutLostLines(
            settledPending(s.pending, shown),
            stored,
        );
        const was = JSON.stringify([s.values, s.pending]);
        if (JSON.stringify([shown, pending]) === was) return;
        for (const [key, box] of s.wordBoxes) {
            const text = boxText(
                s.values[key],
                shown[key],
                String(box.value()),
                s.boxFocus === box,
            );
            if (text !== null) box.set_value(text);
        }
        s.values = shown;
        s.pending = pending;
        cx.notify();
    }

    const close = () => closeOverlay(at.overlay);

    /** @param {string} key @param {unknown} value @param {any} cx */
    function change(key, value, cx) {
        s.pending = settledPending(s.pending, s.values);
        const judged = settingChange(s.values, s.pending, s.notes, key, value);
        s.notes = judged.notes;
        s.pending = judged.pending;
        cx.notify();
        const write = judged.write;
        if (!write) return;
        (key === 'chatter.metalHud'
            ? setMetalHud(value === true)
            : Promise.resolve()
        )
            .then(() => writeSettings(write))
            .catch((e) => {
                // a write that failed is no longer waiting: the row shows the stored value again
                const { [key]: _failed, ...rest } = s.pending;
                s.pending = rest;
                notify({
                    body: String(e?.message ?? e),
                    level: 'error',
                    title: 'the setting was not saved',
                });
                cx.notify();
            });
    }

    // a note box saves on its button, never per key
    /** @param {string} key @param {boolean} isReset @param {any} cx */
    function saveNote(key, isReset, cx) {
        const box = s.noteBoxes.get(key);
        if (!box) return;
        const next = noteWrite(
            String(box.value()),
            s.noteDefaults[key] ?? '',
            isReset,
            s.isNotesReady,
        );
        if (!next) return;
        if (next.box !== null) box.set_value(next.box);
        writeSettings({ [key]: next.row }).catch((e) =>
            notify({
                body: String(e?.message ?? e),
                level: 'error',
                title: 'the note was not saved',
            }),
        );
        cx.notify();
    }

    // the Keys page took a chord for the key being recorded: Esc gives up, a lone modifier waits for the rest
    /** @param {string} keystroke @param {any} cx */
    function recordKey(keystroke, cx) {
        const from = s.recording;
        if (!from) return;
        if (keystroke === 'escape') {
            s.recording = null;
            cx.notify();
            return;
        }
        if (
            /^(cmd|ctrl|alt|shift|fn|function|capslock|platform)(-(cmd|ctrl|alt|shift))*$/.test(
                keystroke,
            )
        )
            return;
        s.recording = null;
        cx.spawn(async (/** @type {any} */ cx) => {
            try {
                const { keys: his, text } = await readKeys();
                const r = rebind(his, from, keystroke);
                if ('refused' in r)
                    s.keysNote =
                        r.refused === 'typing'
                            ? `${keystroke} types into a terminal; pick a chord with ⌘ or ⌥`
                            : r.refused
                              ? `${keystroke} is taken by «${r.refused}»`
                              : `${from} is no longer bound`;
                else {
                    // the save reloads this chat: the window comes back on the keys page
                    keepPage(localStorage, at.overlay, s.page, Date.now());
                    await saveKeys(text, r.keys);
                    s.keysNote = `${from} → ${keystroke}`;
                }
                s.keys = keysView((await readKeys()).keys);
            } catch (e) {
                s.keysNote = `not saved: ${/** @type {any} */ (e)?.message ?? e}`;
            }
            cx.notify();
        });
        cx.notify();
    }

    const view = {
        change,
        close,
        /** @param {string} id @param {any} cx */
        pickPage(id, cx) {
            s.page = id;
            s.recording = null;
            cx.notify();
        },
        recordKey,
        saveNote,
        /** @param {string} key @param {any} cx */
        startRecording(key, cx) {
            s.recording = key;
            s.keysNote = '';
            s.keyCapture.focus();
            cx.notify();
        },
    };
    return {
        render: () =>
            settingsWindow(theme(), {
                ...s,
                // read at the click, never from this draw: a box's focus draws nothing
                heldBox: () => s.boxFocus,
                scrolls,
                tab,
                // an accepted change shows at once, before its write is read back
                values: { ...s.values, ...s.pending },
                ...view,
            }),
    };
}

/**
 * @typedef {{ page: string, values: Record<string, unknown>, notes: Record<string, string>,
 *   noteBoxes: Map<string, any>, wordBoxes: Map<string, any>, noteDefaults: Record<string, string>, isNotesReady: boolean,
 *   keys: KeysShown, keysNote: string, keyCapture: any, recording: string | null,
 *   change: (key: string, value: unknown, cx: any) => void, close: () => void, pickPage: (id: string, cx: any) => void,
 *   recordKey: (keystroke: string, cx: any) => void, saveNote: (key: string, isReset: boolean, cx: any) => void,
 *   scrolls: Map<string, import('gpui-base').ScrollHandle>, tab: ReturnType<typeof createSettingsTab>,
 *   startRecording: (key: string, cx: any) => void, windowKeys: any, boxFocus: any, heldBox: () => any }} WindowState
 */

/** @param {any} t @param {WindowState} w */
function settingsWindow(t, w) {
    const page =
        pages.find((p) => p.id === w.page) ?? /** @type {Page} */ (pages[0]);
    const card = v_flex()
        .id('chat-settings')
        .w_full()
        .h_full()
        .max_h(CARD_MAX_H)
        .min_h(0)
        .rounded(14)
        .border_1()
        .border_color(ink(t, '2e'))
        .bg(t.popover)
        .shadow_lg()
        .overflow_hidden()
        // a click inside stays inside: only one beside the card closes it. one that lands off a box takes the keyboard
        // back, so Esc closes again after a click elsewhere in herdr took it (FRM-753, his wisp 16:29)
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
            cx.stop_propagation();
            if (!w.heldBox() && !w.recording) w.windowKeys.focus();
        })
        .child(head(t, w, page))
        .child(
            h_flex()
                .w_full()
                .flex_1()
                .min_h(0)
                .items_start()
                .child(nav(t, w, page.id))
                .child(content(t, w, page)),
        );
    return w.tab.window(
        div()
            .id('chat-settings-root')
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .track_focus(w.windowKeys)
            // a window drags by any press it does not stop: this card never moves under a click
            .on_mouse_down(
                'left',
                (/** @type {any} */ _e, /** @type {any} */ cx) =>
                    cx.stop_propagation(),
            )
            .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
                if (e.keystroke !== 'escape') return;
                if (escapeAct(w.recording) === 'close') w.close();
                else w.recordKey('escape', cx);
                cx.stop_propagation();
            })
            .on_click(() => w.close())
            .child(card),
    );
}

/** the one head over both columns: it never scrolls, so ✕ is always in reach @param {any} t @param {WindowState} w @param {Page} page */
function head(t, w, page) {
    /** @param {string} text */
    const word = (text) =>
        div()
            .text_size(16)
            .font_semibold()
            .text_color(t.foreground)
            .child(text);
    return h_flex()
        .w_full()
        .h(HEAD_H)
        .flex_none()
        .child(
            h_flex()
                .w(NAV_W)
                .h_full()
                .flex_none()
                .items_center()
                .px(16)
                .gap(10)
                .bg(ink(t, '09'))
                .border_r(1)
                .border_color(ink(t, '1f'))
                .child(
                    image('mods/x-herdr-chat/settings-mark.svg')
                        .size(22)
                        .flex_none(),
                )
                .child(word('settings')),
        )
        .child(
            h_flex()
                .flex_1()
                .min_w(0)
                .h_full()
                .items_center()
                .border_b(1)
                .border_color(ink(t, '1f'))
                .child(
                    div().flex_1().min_w(0).px(PAGE_X).child(word(page.title)),
                )
                .child(
                    hinted(
                        t,
                        'chat-settings-close-hint',
                        div()
                            .id('chat-settings-close')
                            .size(28)
                            .mr(16)
                            .flex_none()
                            .flex()
                            .items_center()
                            .justify_center()
                            .rounded(6)
                            .text_color(t.muted)
                            .cursor_pointer()
                            .hover((/** @type {any} */ x) =>
                                x.bg(t.hover).text_color(t.foreground),
                            )
                            .on_click(() => w.close())
                            .child(svg(ICONS.close).size(15)),
                        ['close', ['esc']],
                    ),
                ),
        );
}

/** @param {any} t @param {WindowState} w @param {string} at */
function nav(t, w, at) {
    return (
        v_flex()
            .flex_none()
            .w(NAV_W)
            .h_full()
            // each item carries a 1.5 ring outside its 32 px fill, as the board's box-shadow: the padding and gap give it back
            .px(8.5)
            .pt(1.5)
            .pb(14)
            .gap(1)
            .bg(ink(t, '09'))
            .border_r(1)
            .border_color(ink(t, '1f'))
            .children(
                pages.map((p) => {
                    const isOn = p.id === at;
                    return h_flex()
                        .id(`chat-settings-nav-${p.id}`)
                        .h(35)
                        .gap(10)
                        .px(10)
                        .flex_none()
                        .items_center()
                        .rounded(9.5)
                        .border(1.5)
                        .border_color(isOn ? t.foreground : '#00000000')
                        .bg(isOn ? t.popover : '#00000000')
                        .when(!isOn, (/** @type {any} */ el) =>
                            el
                                .cursor_pointer()
                                .hover((/** @type {any} */ x) => x.bg(t.hover)),
                        )
                        .on_click(
                            (/** @type {any} */ _e, /** @type {any} */ cx) =>
                                w.pickPage(p.id, cx),
                        )
                        .child(
                            // the board's 15 px emoji draws 14 wide in a 19 advance; herdr draws emoji larger, so 11.3 matches its glyph
                            div()
                                .w(19)
                                .flex_none()
                                .text_size(11.3)
                                .child(p.icon),
                        )
                        .child(
                            div()
                                .flex_1()
                                .text_size(14)
                                .line_height('17px')
                                .text_color(isOn ? t.foreground : t.muted)
                                .when(isOn, (/** @type {any} */ el) =>
                                    el.font_semibold(),
                                )
                                .child(p.title),
                        );
                }),
            )
            // T9's and T22's foot: orbit's line trout over its waves, facing left as the boards draw it, 168 wide in ink at 26 %
            .child(
                div()
                    .mt_auto()
                    .flex()
                    .justify_center()
                    .child(
                        svg('mods/x-herdr-chat/settings-trout.svg')
                            .w(168)
                            .h(120)
                            .text_color(t.foreground)
                            .opacity(0.26),
                    ),
            )
    );
}

/** @param {any} t @param {WindowState} w @param {Page} page */
function content(t, w, page) {
    const body =
        page.id === 'keys'
            ? keysPage(t, w)
            : page.groups.flatMap((g, i) => [
                  heading(t, g.heading, i === 0),
                  ...g.rows.map((r) => row(t, w, r)),
              ]);
    return div()
        .relative()
        .flex_1()
        .min_w(0)
        .h_full()
        .child(
            v_flex()
                .id(`chat-settings-body-${page.id}`)
                .size_full()
                .overflow_y_scroll()
                .track_scroll(/** @type {any} */ (w.scrolls.get(page.id)))
                .px(PAGE_X)
                .pb(22)
                .children(body),
        );
}

/** a heading over a group of rows, 22 under the head and 26 between groups @param {any} t @param {string} text @param {boolean} [isFirst] */
const heading = (t, text, isFirst = false) =>
    div()
        .pt(isFirst ? 22 : 26)
        .pb(2)
        .text_size(TEXT.heading)
        .line_height('19px')
        .font_semibold()
        .text_color(t.foreground)
        .child(text);

/** one setting: its name and its line, when it has one, on the left, the control on the right; a note box under all of it
 * @param {any} t @param {WindowState} w @param {Row} r */
function row(t, w, r) {
    const words = rowWords(r, w.values);
    // a change that was not saved says why, in place of the row's line
    const note = w.notes[r.key];
    const line = note ?? words.why;
    const isText = r.control.kind === 'text';
    return (
        v_flex()
            .w_full()
            .gap(10)
            .py(12)
            // a set min height drops the row's own content floor: without flex_none the list shrinks long rows into each other
            .flex_none()
            .min_h(65)
            .justify_center()
            .border_b(1)
            .border_color(ink(t, '1f'))
            .child(
                h_flex()
                    .w_full()
                    .gap(16)
                    .items_center()
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w(0)
                            .gap(2)
                            .child(
                                div()
                                    .text_size(14)
                                    .line_height('17px')
                                    .font_medium()
                                    .text_color(t.foreground)
                                    .child(words.title),
                            )
                            .when(Boolean(line), (/** @type {any} */ el) =>
                                el.child(
                                    div()
                                        .text_size(TEXT.label)
                                        .line_height('18px')
                                        .text_color(note ? t.blocked : t.dim)
                                        .when(
                                            Boolean(note),
                                            (/** @type {any} */ x) =>
                                                x.font_semibold(),
                                        )
                                        .child(line ?? ''),
                                ),
                            ),
                    )
                    .when(!isText, (/** @type {any} */ el) =>
                        el.child(
                            w.tab.stop(
                                div()
                                    .id(`chat-settings-stop-${r.key}`)
                                    .relative()
                                    .flex_none()
                                    .child(control(t, w, r)),
                                tabRing(t),
                                r,
                            ),
                        ),
                    ),
            )
            .when(isText, (/** @type {any} */ el) =>
                el.child(
                    noteBox(
                        t,
                        w,
                        r,
                        r.control.kind === 'text' ? r.control.needs : [],
                    ),
                ),
            )
    );
}

/** the ring on a control Tab landed on, 3 px clear of it @param {any} t */
const tabRing = (t) =>
    div()
        .absolute()
        .top(-4.5)
        .right(-4.5)
        .bottom(-4.5)
        .left(-4.5)
        .rounded(12)
        .border(1.5)
        .border_color(t.foreground);

/** @param {any} t @param {WindowState} w @param {Row} r */
export function control(t, w, r) {
    const value = w.values[r.key] ?? r.default;
    const c = r.control;
    const word = w.wordBoxes.get(r.key);
    if (c.kind === 'word' && word)
        return (
            div()
                .id(`chat-settings-${r.key}`)
                .w(240)
                // the board's 30 for one line; a long text grows the box, never spills over the rows under it
                .min_h(30)
                .py(3)
                .px(10)
                .flex()
                .flex_col()
                .justify_center()
                .rounded(8)
                .border_1()
                .border_color(focusBorder(w.boxFocus === word, t, t.input))
                .bg(t.popover)
                .text_size(TEXT.body)
                .child(Input.new(word))
        );
    // the word box's shape, as wide as its longest number, its unit beside it
    if (c.kind === 'number' && word)
        return h_flex()
            .gap(8)
            .items_center()
            .text_size(TEXT.body)
            .child(
                div()
                    .id(`chat-settings-${r.key}`)
                    .w(56)
                    .h(30)
                    .px(10)
                    .flex()
                    .flex_col()
                    .justify_center()
                    .rounded(8)
                    .border_1()
                    .border_color(focusBorder(w.boxFocus === word, t, t.input))
                    .bg(t.popover)
                    .cursor_text()
                    .tooltip(
                        `${c.min}–${c.max} ${c.unit}, default ${r.default}; Enter keeps it`,
                    )
                    .child(Input.new(word)),
            )
            .child(div().text_color(t.muted).child(c.unit));
    if (c.kind === 'emoji' && word)
        return div()
            .id(`chat-settings-${r.key}`)
            .w(56)
            .px(8)
            .py(4)
            .rounded(6)
            .border_1()
            .border_color(focusBorder(w.boxFocus === word, t, t.input))
            .bg(t.popover)
            .text_size(TEXT.heading)
            .tooltip('one emoji; Enter keeps it, empty brings the default back')
            .child(Input.new(word));
    if (c.kind === 'toggle') {
        const isOn = value === true;
        // shepherdr's switch: the accent track with the knob at the right when on
        return div()
            .id(`chat-settings-${r.key}`)
            .w(36)
            .h(20)
            .flex_none()
            .rounded(10)
            .p(2)
            .flex()
            .bg(isOn ? t.accent : ink(t, '29'))
            .when(isOn, (/** @type {any} */ el) => el.justify_end())
            .cursor_pointer()
            .tooltip(isOn ? 'on · press to turn off' : 'off · press to turn on')
            .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
                cx.stop_propagation();
                w.change(r.key, !isOn, cx);
            })
            .child(
                div()
                    .w(16)
                    .h(16)
                    .rounded(8)
                    .bg(isOn ? t.accent_foreground : t.popover)
                    .when(!isOn, (/** @type {any} */ el) =>
                        el.border_1().border_color(ink(t, '4d')),
                    ),
            );
    }
    if (c.kind === 'choice')
        // shepherdr's segmented control: each option as wide as its words, the picked one lifted
        // each option's 1.5 ring sits outside its 26 px fill, as the board's box-shadow: the padding and gap give it back
        return h_flex()
            .h(32)
            .flex_none()
            .p(1.5)
            .gap(1)
            .rounded(9)
            .bg(ink(t, '12'))
            .children(
                c.options.map((o) => {
                    const isOn = o.value === value;
                    return h_flex()
                        .id(`chat-settings-${r.key}-${o.label}`)
                        .h_full()
                        .px(10)
                        .flex_none()
                        .items_center()
                        .justify_center()
                        .rounded(7.5)
                        .border(1.5)
                        .whitespace_nowrap()
                        .text_size(TEXT.body)
                        .when(isOn, (/** @type {any} */ el) =>
                            el
                                .bg(t.popover)
                                .border_color(t.foreground)
                                .text_color(t.foreground)
                                .font_semibold(),
                        )
                        .when(!isOn, (/** @type {any} */ el) =>
                            el
                                .border_color('#00000000')
                                .text_color(t.muted)
                                .cursor_pointer()
                                .hover((/** @type {any} */ x) =>
                                    x.text_color(t.foreground),
                                )
                                .on_click(
                                    (
                                        /** @type {any} */ _e,
                                        /** @type {any} */ cx,
                                    ) => {
                                        cx.stop_propagation();
                                        w.change(r.key, o.value, cx);
                                    },
                                ),
                        )
                        .when(Boolean(o.swatch), (/** @type {any} */ el) =>
                            el.gap(6).child(
                                div()
                                    .size(10)
                                    .rounded(5)
                                    .bg(t[/** @type {string} */ (o.swatch)]),
                            ),
                        )
                        .child(o.label);
                }),
            );
    if (c.kind !== 'stepper') return div();
    const n = Number(value);
    /** @param {1 | -1} way */
    const press = (way) => {
        const next = nextStep(c, n, way);
        return next < c.min || next > c.max
            ? null
            : (/** @type {any} */ cx) => w.change(r.key, next, cx);
    };
    // the antenna's keep-hot row's part (T11's switch, T20's tint squares), so a number steps alike in both places
    return stepper(t, `chat-settings-${r.key}`, {
        isLifted: true,
        less: press(-1),
        more: press(1),
        tips: ['less', 'more'],
        valueTip: `${c.min}–${c.max} ${c.unit}, default ${r.default} ${c.unit}`,
        word: `${n} ${c.unit}`,
    });
}

// one note in full, editable: Save writes its row, Reset brings the default back; a note that lost a word a thread
// needs to compact gets a red line under the box and still saves (a warning, never a block)
/** @param {any} t @param {WindowState} w @param {Row} r @param {string[]} needs */
function noteBox(t, w, r, needs) {
    const box = w.noteBoxes.get(r.key);
    if (!box || !w.isNotesReady)
        return div()
            .text_size(TEXT.label)
            .text_color(t.muted)
            .child('reading the note…');
    const fallback = w.noteDefaults[r.key] ?? '';
    const text = String(box.value());
    const stored = typeof w.values[r.key] === 'string' ? w.values[r.key] : '';
    const isSaved = noteStored(text, fallback) === stored;
    const isDefault = noteStored(text, fallback) === '';
    const hint = noteHint(text, needs);
    /** @param {string} id @param {string} label @param {boolean} isLive @param {boolean} isReset @param {boolean} isPrimary */
    const act = (id, label, isLive, isReset, isPrimary) =>
        h_flex()
            .id(`chat-settings-${r.key}-${id}`)
            .h(24)
            .px(8)
            .flex_none()
            .items_center()
            .rounded(6)
            .text_size(TEXT.label)
            .font_medium()
            .when(isPrimary, (/** @type {any} */ el) =>
                el.bg(t.solid).text_color(t.solid_foreground),
            )
            .when(!isPrimary, (/** @type {any} */ el) =>
                el
                    .border_1()
                    .border_color(t.input)
                    .bg(t.background)
                    .text_color(t.foreground),
            )
            .when(!isLive, (/** @type {any} */ el) => el.opacity(0.5))
            .when(isLive, (/** @type {any} */ el) =>
                el
                    .cursor_pointer()
                    .hover((/** @type {any} */ x) =>
                        isPrimary ? x.opacity(0.88) : x.bg(t.hover),
                    )
                    .on_click(
                        (/** @type {any} */ _e, /** @type {any} */ cx) => {
                            cx.stop_propagation();
                            w.saveNote(r.key, isReset, cx);
                        },
                    ),
            )
            .child(label);
    return v_flex()
        .gap(8)
        .child(
            div()
                .rounded(6)
                .border_1()
                .border_color(
                    hint
                        ? t.blocked
                        : focusBorder(w.boxFocus === box, t, t.input),
                )
                .bg(t.background)
                .p(10)
                .text_size(TEXT.body)
                .child(Textarea.new(box)),
        )
        .when(Boolean(hint), (/** @type {any} */ el) =>
            el.child(
                div()
                    .text_size(TEXT.label)
                    .text_color(t.blocked)
                    .child(hint ?? ''),
            ),
        )
        .child(
            h_flex()
                .items_center()
                .gap(8)
                .child(act('save', 'save', !isSaved, false, true))
                .child(
                    act('reset', 'reset to default', !isDefault, true, false),
                )
                .child(
                    div()
                        .text_size(TEXT.label)
                        .text_color(t.muted)
                        .child(
                            !isSaved
                                ? 'not saved yet'
                                : isDefault
                                  ? 'the default'
                                  : 'your text',
                        ),
                ),
        );
}

// a key as macOS prints it: cmd-shift-k → ⌘⇧K
/** @param {string} key */
const keyLabel = (key) =>
    key
        .split('-')
        .map(
            (p) =>
                /** @type {Record<string, string>} */ ({
                    alt: '⌥',
                    cmd: '⌘',
                    ctrl: '⌃',
                    shift: '⇧',
                })[p] ?? (p.length === 1 ? p.toUpperCase() : p),
        )
        .join('');

/** @param {any} t @param {string} text @param {boolean} isRecording */
const keyCap = (t, text, isRecording) =>
    div()
        .flex_none()
        .min_w(44)
        .px(6)
        .h(22)
        .flex()
        .items_center()
        .justify_center()
        .rounded(5)
        .border_1()
        .border_color(isRecording ? t.accent : t.border)
        .bg(isRecording ? t.raised : t.background)
        .text_size(TEXT.label)
        .text_color(t.foreground)
        .child(text);

/** @param {any} t @param {WindowState} w */
function keysPage(t, w) {
    // a key's cap is its button: a press records the next chord for it, Esc gives up
    /** @param {string} key @param {string} what */
    const cap = (key, what) => {
        const isRecording = w.recording === key;
        const capEl = div()
            .id(`chat-settings-key-${key}`)
            .flex_none()
            .cursor_pointer()
            .rounded(6)
            .hover((/** @type {any} */ x) => x.opacity(0.8))
            .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
                cx.stop_propagation();
                w.startRecording(key, cx);
            })
            .child(
                keyCap(
                    t,
                    isRecording ? 'press keys…' : keyLabel(key),
                    isRecording,
                ),
            );
        return isRecording
            ? hinted(t, `chat-settings-key-${key}-hint`, capEl, [
                  'press the new keys ·',
                  ['esc'],
                  'to cancel',
              ])
            : capEl.tooltip(`change the key for ${what}`);
    };
    /** @param {any} capEl @param {string} title @param {string | null} line */
    const keyRow = (capEl, title, line) =>
        h_flex()
            .w_full()
            .gap(16)
            .py(10)
            .items_center()
            .border_b(1)
            .border_color(t.border)
            .child(
                v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(3)
                    .child(
                        div()
                            .text_size(TEXT.body)
                            .text_color(t.foreground)
                            .child(title),
                    )
                    .when(Boolean(line), (/** @type {any} */ el) =>
                        el.child(
                            div()
                                .text_size(TEXT.label)
                                .text_color(t.blocked)
                                .child(line ?? ''),
                        ),
                    ),
            )
            .child(capEl);
    return [
        v_flex()
            .id('chat-settings-keys')
            .track_focus(w.keyCapture)
            .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
                if (!w.recording) return;
                w.recordKey(e.keystroke, cx);
                cx.stop_propagation();
            })
            .when(Boolean(w.keysNote), (/** @type {any} */ el) =>
                el.child(
                    div()
                        .pt(16)
                        .text_size(TEXT.label)
                        .text_color(t.muted)
                        .child(w.keysNote),
                ),
            )
            .child(heading(t, 'ours'))
            .children(
                w.keys.ours.map((k) =>
                    keyRow(
                        cap(k.key, k.title),
                        k.title,
                        k.takenBy
                            ? `refused: herdr’s «${k.takenBy}» holds this key`
                            : null,
                    ),
                ),
            )
            .child(heading(t, 'herdr’s own'))
            .children(
                w.keys.herdr.map(([key, action]) =>
                    keyRow(cap(key, action), action, null),
                ),
            ),
    ];
}
