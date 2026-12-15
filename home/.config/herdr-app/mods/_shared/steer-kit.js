// the steer box every deck card draws, an orbit ask's and the phases' alike, so both look and act the same (dima, 19:08:
// «it is essentially same button, you can reuse component»); their press button is `_shared/press-button.js`

import { Input } from 'gpui-base';
import { div } from 'gpui-kit';

import { focusBorder } from './focus-ring.js';
import { SIZE } from './look.js';

/** @typedef {import('./deck-types.js').Theme} Theme */
/** @typedef {import('./deck-types.js').Context} Context */

// Enter and ⌘Enter in a steer box are the deck's own actions, ahead of the box's submit (FRM-648 step 111)
export const STEER_ENTER = 'x_herdr_deck_steer_enter';
export const STEER_CMD_ENTER = 'x_herdr_deck_steer_cmd_enter';
// Tab and shift-Tab in a steer box loop the quill and orbit, never herdr's hidden stops (FRM-620 slice 5c)
export const STEER_TAB = 'x_herdr_deck_steer_tab';
export const STEER_BACK = 'x_herdr_deck_steer_back';
// ⌘⇧C in an orbit steer box copies the ask's first code span or block (dima's o6 pick, 3 Dec 14:11)
export const STEER_COPY = 'x_herdr_deck_steer_copy';
/** a delivered press's tooltip, orbit's and the phases' */
export const LOCKED_TIP = 'joined: the session took it';

/**
 * a steer box: its keys are the card's (Enter ticks, ⌘Enter replays, Tab walks the loop); delivered, its steer stays as
 * words, no longer editable. `keyContext` is the mod's own: two mods binding one context would each bind the same keys
 * @param {Theme} t
 * @param {{ id: string, box: import('gpui-base').InputState, isFocused: boolean, isLocked?: boolean, tabIndex: number,
 *   keyContext: string,
 *   onEnter: (cx: Context, isCmd: boolean) => void, onTab: (isBack: boolean) => void, onEnterUp: () => void,
 *   onCmdUp: () => void, onCopy?: (cx: Context) => void, tip?: string, height?: number }} it `onCopy` none: ⌘⇧C does nothing here;
 *   `tip` the box's hover words, none: no tooltip
 */
export const steerBox = (
    t,
    {
        box,
        height = 28,
        id,
        isFocused,
        isLocked = false,
        keyContext,
        onCmdUp,
        onCopy,
        onEnter,
        onEnterUp,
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
        .on_action(STEER_ENTER, (_e, cx) => onEnter(cx, false))
        .on_action(STEER_CMD_ENTER, (_e, cx) => onEnter(cx, true))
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
            if (!e.modifiers.platform) onCmdUp();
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
