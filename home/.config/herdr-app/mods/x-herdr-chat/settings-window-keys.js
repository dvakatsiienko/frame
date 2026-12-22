// the settings window's Keys page: our keys and herdr's own, each cap the button that records its next chord
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { hinted } from './hint.js';
import { chordCaps } from './parts.js';
import { TEXT, heading } from './settings-window-look.js';

/** @typedef {import('./hotkeys.js').KeyRow} KeyRow */
/** @typedef {import('./settings-window.js').WindowState} WindowState */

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
export function keysPage(t, w) {
    // a key's cap is its button: a press records the next chord for it, Esc gives up
    /** @param {KeyRow & { isLocal?: boolean }} row @param {string} what */
    const cap = ({ action, isLocal, key }, what) => {
        // two rows may show one chord: ours, refused, and herdr's own that holds it
        const id = `chat-settings-key-${key}-${action}`;
        if (isLocal)
            return keyCap(t, chordCaps(key).join(''), false)
                .id(id)
                .tooltip('the quill reads this key itself: it stays');
        const isRecording =
            w.recording?.action === action && w.recording.key === key;
        const capEl = div()
            .id(id)
            .flex_none()
            .cursor_pointer()
            .rounded(6)
            .hover((/** @type {any} */ x) => x.opacity(0.8))
            .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
                cx.stop_propagation();
                w.startRecording({ action, key }, cx);
            })
            .child(
                keyCap(
                    t,
                    isRecording ? 'press keys…' : chordCaps(key).join(''),
                    isRecording,
                ),
            );
        return isRecording
            ? hinted(t, `${id}-hint`, capEl, [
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
                        cap(k, k.title),
                        k.title,
                        k.takenBy
                            ? `refused: herdr’s «${k.takenBy}» holds this key`
                            : null,
                    ),
                ),
            )
            .child(heading(t, 'herdr’s own'))
            .children(
                w.keys.herdr.map((k) =>
                    keyRow(cap(k, k.action), k.action, null),
                ),
            ),
    ];
}
