// x-herdr-settings, «settings» (FRM-638 slice 7), drawn by this chat, shaped like shepherdr's: a card in the middle of herdr, a page
// list on the left, each row a title, a short line where it needs one, and its control on the right; one head over both
// columns stays while the rows scroll. rows come from settings-model.js,
// values from the one settings file through settings-io.js; colours only from theme(), so it follows herdr's theme
import { InputState, ScrollHandle, TextareaState } from 'gpui-base';
import { closeOverlay, notify, theme } from 'herdr';

import { onFolderChange } from './folder-change.js';
import { rebind } from './hotkeys.js';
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
import { orbitNoteDefaults, pages, settingRows } from './settings-model.js';
import { keepPage, pageOnOpen } from './settings-page.js';
import {
    boxText,
    noteShown,
    noteWrite,
    numberTyped,
    settingChange,
    settledPending,
    withoutLostRows,
} from './settings-store.js';
import { createSettingsTab } from './settings-tab.js';
import { settingsWindow } from './settings-window-view.js';
import { createTurns } from './ticks-file.js';

// how often an open window looks at the second wind lines in force
const WIND_LOOK_MS = 2000;
/** @typedef {ReturnType<typeof keysView>} KeysShown */
/** @typedef {import('./hotkeys.js').KeyRow} KeyRow */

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
        /** the row whose key he is changing */
        recording: /** @type {KeyRow | null} */ (null),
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
        const { kind } = r.control;
        if (kind === 'emoji' || kind === 'number' || kind === 'word') {
            const isNumber = kind === 'number';
            const box = InputState.new({ placeholder: String(r.default) });
            // a refused emoji or number says why on its row and the box takes the kept one back; an empty emoji or word box is
            // the default, an empty number box the kept number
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
        if (kind !== 'text') continue;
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
        onFolderChange(cx, settingsDir(), show);
    });

    /** what is stored and in force now, drawn only when it moved @param {any} cx */
    async function show(cx) {
        const { shown, stored } = await readShownSettings();
        const pending = withoutLostRows(
            settledPending(s.pending, shown),
            stored,
            (key) => writing.includes(key),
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

    /** the row of each write on its way, one entry a press @type {string[]} */
    const writing = [];
    /** Metal HUD's writes, one at a time in his order: each is a process of its own */
    const hudTurn = createTurns();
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
        writing.push(key);
        const written =
            key === 'chatter.metalHud'
                ? hudTurn(async () => {
                      await setMetalHud(value === true);
                      return writeSettings(write);
                  })
                : writeSettings(write);
        // the row is drawn again by the task's own cx: the press's is dead by then
        cx.spawn(async (/** @type {any} */ cx) => {
            try {
                await written.finally(() =>
                    writing.splice(writing.indexOf(key), 1),
                );
            } catch (e) {
                // a write that failed is no longer waiting: the row shows the stored value again
                const { [key]: _failed, ...rest } = s.pending;
                s.pending = rest;
                notify({
                    body: String(e instanceof Error ? e.message : e),
                    level: 'error',
                    title: 'the setting was not saved',
                });
                cx.notify();
            }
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
        change(key, next.row, cx);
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
                              : `${from.key} is no longer bound`;
                else {
                    // the save reloads this chat: the window comes back on the keys page
                    keepPage(localStorage, at.overlay, s.page, Date.now());
                    await saveKeys(text, r.keys);
                    s.keysNote = `${from.key} → ${keystroke}`;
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
        /** @param {KeyRow} row @param {any} cx */
        startRecording(row, cx) {
            s.recording = row;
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
 *   keys: KeysShown, keysNote: string, keyCapture: any, recording: KeyRow | null,
 *   change: (key: string, value: unknown, cx: any) => void, close: () => void, pickPage: (id: string, cx: any) => void,
 *   recordKey: (keystroke: string, cx: any) => void, saveNote: (key: string, isReset: boolean, cx: any) => void,
 *   scrolls: Map<string, import('gpui-base').ScrollHandle>, tab: ReturnType<typeof createSettingsTab>,
 *   startRecording: (row: KeyRow, cx: any) => void, windowKeys: any, boxFocus: any, heldBox: () => any }} WindowState
 */
