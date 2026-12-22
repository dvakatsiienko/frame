// the steer box every deck card draws, an orbit ask's and the phases' alike, so both look and act the same (dima, 19:08:
// «it is essentially same button, you can reuse component»); their press button is `_shared/press-button.js`

import { Input, InputState } from 'gpui-base';
import { div } from 'gpui-kit';

import { focusBorder } from './focus-ring.js';
import { keep, kept } from './kept-store.js';
import { createCmdEnter, createKeyPress } from './keypress.js';
import { SIZE } from './look.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('./deck-types.js').Context} Context */

// Enter and ⌘Enter in a steer box are the deck's own actions, ahead of the box's submit (FRM-648 step 111)
export const STEER_ENTER = 'x_herdr_deck_steer_enter';
export const STEER_CMD_ENTER = 'x_herdr_deck_steer_cmd_enter';
// ⌥ makes either a replay (FRM-757:W6, W9)
export const STEER_ALT_ENTER = 'x_herdr_deck_steer_alt_enter';
export const STEER_CMD_ALT_ENTER = 'x_herdr_deck_steer_cmd_alt_enter';
// Tab and shift-Tab in a steer box loop the quill and orbit, never herdr's hidden stops (FRM-620 slice 5c)
export const STEER_TAB = 'x_herdr_deck_steer_tab';
export const STEER_BACK = 'x_herdr_deck_steer_back';
// ⌘⇧C in an orbit steer box copies the ask's first code span or block (dima's o6 pick, 3 Dec 14:11)
export const STEER_COPY = 'x_herdr_deck_steer_copy';
/** a delivered press's tooltip, orbit's and the phases' */
export const LOCKED_TIP = 'joined: the session took it';

/**
 * a steer box: its keys are the card's (Enter ticks, ⌘ pushes it, ⌥ makes it a replay, Tab walks the loop); delivered, its steer stays as
 * words, no longer editable. `keyContext` is the mod's own: two mods binding one context would each bind the same keys
 * @param {Theme} t
 * @param {{ id: string, box: import('gpui-base').InputState, isFocused: boolean, isLocked?: boolean, tabIndex: number,
 *   keyContext: string,
 *   onEnter: (cx: Context, chord: { isPush: boolean, verdict: 'tick' | 'replay' }) => void, onTab: (isBack: boolean) => void, onEnterUp: () => void,
 *   onModifiers: (isCmd: boolean) => void, onCopy?: (cx: Context) => void, tip?: string, height?: number }} it `onCopy` none: ⌘⇧C does nothing here;
 *   `tip` the box's hover words, none: no tooltip
 */
const steerBox = (
    t,
    {
        box,
        height = 28,
        id,
        isFocused,
        isLocked = false,
        keyContext,
        onCopy,
        onEnter,
        onEnterUp,
        onModifiers,
        onTab,
        tabIndex,
        tip,
    },
) =>
    div()
        .id(id)
        .flex_1()
        .min_w(0)
        // T8's steer box, the phases' with it (T7): 9 px in, 8 px round, its edge the input's
        .h(height)
        .px(9)
        .flex()
        .items_center()
        .rounded(8)
        .border_1()
        .border_color(focusBorder(isFocused, t, t.input ?? t.border))
        .bg(t.surface)
        .font_weight(400)
        .when(isLocked, (el) => el.opacity(0.6))
        .when(!isLocked, (el) => el.cursor_text())
        .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
        .key_context(keyContext)
        .on_action(STEER_ENTER, (_e, cx) =>
            onEnter(cx, { isPush: false, verdict: 'tick' }),
        )
        .on_action(STEER_CMD_ENTER, (_e, cx) =>
            onEnter(cx, { isPush: true, verdict: 'tick' }),
        )
        .on_action(STEER_ALT_ENTER, (_e, cx) =>
            onEnter(cx, { isPush: false, verdict: 'replay' }),
        )
        .on_action(STEER_CMD_ALT_ENTER, (_e, cx) =>
            onEnter(cx, { isPush: true, verdict: 'replay' }),
        )
        .on_action(STEER_TAB, () => onTab(false))
        .on_action(STEER_BACK, () => onTab(true))
        .when(Boolean(onCopy), (el) =>
            el.on_action(STEER_COPY, (_e, cx) => onCopy?.(cx)),
        )
        .when(Boolean(tip), (el) => el.tooltip(tip ?? ''))
        // a let-go key ends a press, so the next Enter acts however soon; ⌘ let go ends a cmd-enter, whose Enter key-up
        // macOS never sends
        .on_key_up((e) => {
            if (e.key === 'enter') onEnterUp();
        })
        .on_modifiers_changed((e) => {
            onModifiers(Boolean(e.modifiers.platform));
        })
        .child(
            isLocked
                ? div()
                      .w_full()
                      .truncate()
                      .text_size(SIZE.secondary)
                      .text_color(t.muted)
                      .child(box.value())
                : Input.new(box)
                      .tab_index(tabIndex)
                      .w_full()
                      .text_size(SIZE.secondary)
                      .text_color(t.foreground),
        );

/** a chord in a steer box: Enter ticks, ⌘ pushes it, ⌥ makes it a replay @typedef {{ isPush: boolean, verdict: 'tick' | 'replay' }} Chord */

/**
 * a mod's steer boxes and their life, by key: each one's draft kept in the mod's store, which one has the keyboard, its
 * seat in the Tab loop, and its keys, one press at a time (FRM-768:W9)
 * @param {object} deps
 * @param {string} deps.context the mod's own key context
 * @param {boolean} [deps.isAsk] an ask's box: ⌥ and ⌘⇧C are bound too
 * @param {number} [deps.height]
 * @param {string} deps.placeholder
 * @param {import('./kept-store.js').KeptStore} deps.store
 * @param {Pick<ReturnType<typeof import('./tab-loop.js').createTabMember>, 'ask' | 'held' | 'left'>} deps.tab
 * @param {(cx: Context, key: string, chord: Chord) => void} deps.onEnter a held key's repeats never reach it
 * @param {(cx: Context, key: string) => void} [deps.onPaste] what he pasted is no text
 * @param {(error: string) => void} deps.setError
 */
export function createSteerBoxes({
    context,
    height,
    isAsk = false,
    onEnter,
    onPaste,
    placeholder,
    setError,
    store,
    tab,
}) {
    /** @type {Map<string, InputState>} */
    const boxes = new Map();
    /** @type {string | null} */
    let focused = null;
    const keys = createKeyPress();
    const cmdKeys = createCmdEnter();
    const draftKey = (/** @type {string} */ key) => `steer:${key}`;
    const stopOf = (/** @type {string} */ key) => `steer-${key}`;

    // a held Enter acts once, every ⌘Enter tap acts under a held ⌘ (createCmdEnter), and ⌘⌥Enter shares its gap, so ⌥ let
    // go first starts no second press; ⌘ let go first leaves a plain Enter repeating, which holds the key and presses
    // nothing
    /** @param {Context} cx @param {string} key @param {Chord} chord */
    function entered(cx, key, chord) {
        const now = Date.now();
        const isTail = !chord.isPush && cmdKeys.isTail(now);
        const said = chord.isPush ? cmdKeys.pressed(now) : keys.pressed();
        if (!isTail && said !== 'repeat') onEnter(cx, key, chord);
    }

    return {
        /** @param {Context} cx */
        bindKeys(cx) {
            const on = `${context} > Input`;
            cx.bind_keys([
                { action: STEER_ENTER, context: on, keystroke: 'enter' },
                {
                    action: STEER_CMD_ENTER,
                    context: on,
                    keystroke: 'cmd-enter',
                },
                { action: STEER_TAB, context: on, keystroke: 'tab' },
                { action: STEER_BACK, context: on, keystroke: 'shift-tab' },
                ...(isAsk
                    ? [
                          {
                              action: STEER_ALT_ENTER,
                              context: on,
                              keystroke: 'alt-enter',
                          },
                          {
                              action: STEER_CMD_ALT_ENTER,
                              context: on,
                              keystroke: 'cmd-alt-enter',
                          },
                          {
                              action: STEER_COPY,
                              context: on,
                              keystroke: 'cmd-shift-c',
                          },
                      ]
                    : []),
            ]);
        },
        /** @param {Theme} t @param {string} key @param {{ isLocked: boolean, onCopy?: (cx: Context) => void, tabIndex: number, tip?: string }} at */
        draw: (t, key, { isLocked, onCopy, tabIndex, tip }) =>
            steerBox(t, {
                box: /** @type {InputState} */ (boxes.get(key)),
                height,
                id: stopOf(key),
                isFocused: focused === key,
                isLocked,
                keyContext: context,
                onCopy,
                onEnter: (cx, chord) => entered(cx, key, chord),
                onEnterUp: () => keys.released(),
                onModifiers: (isCmd) => keys.modifiers(isCmd),
                onTab: (isBack) => tab.ask(stopOf(key), isBack),
                tabIndex,
                tip,
            }),
        /** its row left: the box goes, and its draft with it @param {string} key */
        drop(key) {
            boxes.delete(key);
            keep(store, draftKey(key), '');
        },
        /** the stop the Tab loop asks for gets the keyboard, past this draw @param {string | null | undefined} stop @param {Context} cx */
        focusStop(stop, cx) {
            const box = stop && boxes.get(stop.slice(stopOf('').length));
            if (box) cx.timer.after(0, () => box.focus());
        },
        /** @param {string} key */
        get: (key) => boxes.get(key),
        /** @param {string} key */
        has: (key) => boxes.has(key),
        keys: () => boxes.keys(),
        /**
         * a box for this key, its draft in it, unless it has one. never while drawing: herdr documents InputState.new for
         * init or a handler, and a refusal here costs the box, never the reload that redraws the panel
         * @param {string} key
         */
        make(key) {
            if (boxes.has(key)) return;
            try {
                const box = InputState.new({
                    placeholder,
                    value: kept(store, draftKey(key)) ?? '',
                });
                box.on('change', () => keep(store, draftKey(key), box.value()));
                if (onPaste)
                    box.on('paste_other', (_e, cx) => onPaste(cx, key));
                // Enter is the box's own action (STEER_ENTER), never its submit; focus leaving ends a press
                box.on('blur', (_e, cx) => {
                    keys.blurred();
                    if (focused === key) focused = null;
                    tab.left(stopOf(key), (run) => cx.timer.after(0, run));
                    cx.notify();
                });
                box.on('focus', (_e, cx) => {
                    focused = key;
                    tab.held(stopOf(key));
                    cx.notify();
                });
                boxes.set(key, box);
            } catch (err) {
                setError(
                    `steer box not made: ${err instanceof Error ? err.message : err}`,
                );
            }
        },
        /** its words replaced, the draft with them: herdr tells no change of its own making @param {string} key @param {string} text */
        setWords(key, text) {
            boxes.get(key)?.set_value(text);
            keep(store, draftKey(key), text);
        },
        stopOf,
    };
}
