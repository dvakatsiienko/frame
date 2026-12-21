// the settings window's keyboard: Tab and ⇧Tab walk the shown page's rows, one stop a row, the row kept in view; Space or
// Enter flips a switch, the arrows step a number or a choice, and a box takes its typing as ever (FRM-767)

import { nextStep } from './settings-store.js';

/** @typedef {import('./settings-model.js').Row} Row */
/** @typedef {import('./settings-model.js').Page} Page */
/** @typedef {{ focus: () => void }} Focusable */

const SETTINGS_TAB = 'x_herdr_settings_tab';
const SETTINGS_BACK = 'x_herdr_settings_back';

/** the row a Tab from `from` lands on, round the page's ends; from none, its first, or its last by ⇧Tab
 * @param {string[]} keys @param {string | null} from @param {boolean} isBack @returns {string | undefined} */
export function nextRow(keys, from, isBack) {
    const at = from === null ? -1 : keys.indexOf(from);
    if (at < 0) return isBack ? keys.at(-1) : keys[0];
    return keys[(at + (isBack ? -1 : 1) + keys.length) % keys.length];
}

/** the value a key asks of a row's control; undefined when that key does nothing there
 * @param {Row} row @param {unknown} value @param {string} keystroke @returns {unknown} */
export function keyedValue({ control: c }, value, keystroke) {
    if (c.kind === 'toggle')
        return keystroke === 'space' || keystroke === 'enter'
            ? value !== true
            : undefined;
    const way = ['up', 'right'].includes(keystroke)
        ? 1
        : ['down', 'left'].includes(keystroke)
          ? -1
          : null;
    if (!way) return undefined;
    if (c.kind === 'stepper') {
        const next = nextStep(c, Number(value), way);
        return next < c.min || next > c.max ? undefined : next;
    }
    // a choice reads left to right, so down is on and up is back
    if (c.kind === 'choice') {
        const on = keystroke === 'right' || keystroke === 'down' ? 1 : -1;
        const at = c.options.findIndex((o) => o.value === value);
        return c.options[at + on]?.value;
    }
    return undefined;
}

/**
 * @param {{ cx: any, page: () => Page | undefined, rows: Row[], boxOf: (key: string) => (Focusable | undefined),
 *   heldBox: () => unknown, rowNow: (row: Row) => unknown, change: (key: string, value: unknown, cx: any) => void,
 *   record: (keystroke: string, cx: any) => boolean,
 *   scrollOf: (pageId: string) => { scroll_to_item: (index: number) => void } | undefined }} deps `heldBox`: the box that
 *   holds the keyboard now; `record`: takes the key for the shortcut being recorded, false when none is
 */
export function createSettingsTab(deps) {
    const { boxOf, change, cx, heldBox, page, record, rowNow, rows, scrollOf } =
        deps;
    /** a row with no box of its own holds the keyboard by a handle @type {Map<string, any>} */
    const handles = new Map(
        rows
            .filter((r) => !boxOf(r.key))
            .map((r) => [r.key, cx.focus_handle()]),
    );
    /** the row Tab brought him to: a click shows no ring @type {string | null} */
    let ringed = null;
    cx.bind_keys([
        { action: SETTINGS_TAB, context: 'XSettings', keystroke: 'tab' },
        { action: SETTINGS_BACK, context: 'XSettings', keystroke: 'shift-tab' },
        {
            action: SETTINGS_TAB,
            context: 'XSettings > Input',
            keystroke: 'tab',
        },
        {
            action: SETTINGS_BACK,
            context: 'XSettings > Input',
            keystroke: 'shift-tab',
        },
    ]);

    /** @param {string} key */
    const isHeld = (key) => {
        const box = boxOf(key);
        return box ? box === heldBox() : handles.get(key)?.is_focused();
    };
    /** @param {boolean} isBack @param {any} cx */
    function go(isBack, cx) {
        if (record(isBack ? 'shift-tab' : 'tab', cx)) return;
        const shown = page();
        if (!shown) return;
        // the page's own children: a heading, then its rows
        const drawn = shown.groups.flatMap((g) => [
            null,
            ...g.rows.map((r) => r.key),
        ]);
        const keys = drawn.filter((k) => k !== null);
        // no row holds the keyboard after a click beside them: Tab goes on from the last one it reached
        const to = nextRow(keys, keys.find(isHeld) ?? ringed, isBack);
        if (!to) return;
        ringed = to;
        (boxOf(to) ?? handles.get(to))?.focus();
        scrollOf(shown.id)?.scroll_to_item(drawn.indexOf(to));
        cx.notify();
    }

    return {
        /** a row's control as a stop, its ring drawn over it so nothing moves @param {any} el @param {any} ring @param {Row} row */
        stop(el, ring, row) {
            const handle = handles.get(row.key);
            if (!handle) return el;
            return el
                .track_focus(handle)
                .on_mouse_down('left', () => {
                    ringed = null;
                })
                .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
                    const next = keyedValue(row, rowNow(row), e.keystroke);
                    if (next === undefined) return;
                    cx.stop_propagation();
                    change(row.key, next, cx);
                })
                .when(
                    ringed === row.key && handle.is_focused(),
                    (/** @type {any} */ x) => x.child(ring),
                );
        },
        /** the window's root: Tab is its own @param {any} root */
        window: (root) =>
            root
                .key_context('XSettings')
                .on_action(
                    SETTINGS_TAB,
                    (/** @type {any} */ _e, /** @type {any} */ cx) =>
                        go(false, cx),
                )
                .on_action(
                    SETTINGS_BACK,
                    (/** @type {any} */ _e, /** @type {any} */ cx) =>
                        go(true, cx),
                ),
    };
}
