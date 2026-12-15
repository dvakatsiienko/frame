// the picture viewer: a click on a picture opens it over the whole chat (W33/W35), with ⌘ held his desktop app;
// zoom, step, copy, open and Finder; it holds the keyboard while open. the steps' rules live in viewer.js

import { h_flex, v_flex } from 'gpui-base';
import { div, image, svg } from 'gpui-kit';
import { appHome, exec } from 'herdr';

import { pictureOpenArgs } from './attach.js';
import { isOnDisk } from './disk.js';
import { hinted } from './hint.js';
import { ICONS } from './icons.js';
import { copyPicture, viewCopy } from './shots.js';
import { tint } from './tint.js';
import {
    missingNote,
    openViewer,
    viewerAfter,
    viewerCount,
    viewerLevel,
    viewerTakesKeys,
} from './viewer.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./viewer.js').ViewerStep | 'copy' | 'open' | 'folder'} Step */

/** the open viewer's keys, each with the step it takes: ← → move, + − 0 zoom, ⌘C copies, Esc closes */
const VIEWER_KEYS = /** @type {const} */ ([
    ['left', 'previous'],
    ['right', 'next'],
    ['=', 'zoom in'],
    ['+', 'zoom in'],
    ['-', 'zoom out'],
    ['0', 'fit'],
    ['cmd-c', 'copy'],
    ['escape', 'close'],
]);
/** @param {Step} step */
const viewerAction = (step) => `x_herdr_chat_viewer_${step.replace(' ', '_')}`;

/** a picture's file name, as the pill shows it @param {string} path */
const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);

/** the file a tool acts on: the picture's own, or the copy shown once that is gone @param {import('./viewer.js').Shown} shown */
const fileShown = ({ file, isEarlier, rel }) =>
    isEarlier ? `${appHome()}/${rel}` : file;

/**
 * @param {{
 *   file: () => string | null,
 *   isCleanShot: () => boolean,
 *   isCmdHeld: () => boolean,
 *   room: () => { width: number, height: number },
 *   say: (note: string, cx: Context) => void,
 *   focusQuill: () => void,
 * }} deps the thread's transcript, his CleanShot and ⌘ state, the chat's size, a note under the quill, the quill
 *   taking the keyboard back
 */
export function createPictureViewer({
    file,
    isCleanShot,
    isCmdHeld,
    room,
    say,
    focusQuill,
}) {
    /** @type {ReturnType<typeof openViewer>} */
    let viewer = null;
    /** a later click, a close or a thread switch outranks an open still reading */
    let ask = 0;
    /** made in the view's init, where herdr allows a focus handle @type {import('gpui-kit').FocusHandle | null} */
    let keys = null;

    /**
     * a click on a picture: the viewer over the chat, or with ⌘ held his desktop app (CleanShot annotate by default)
     * @param {string[]} files @param {number} at @param {Context} cx @param {boolean} [isDesktop] the press asks for his app
     */
    function show(files, at, cx, isDesktop = isCmdHeld()) {
        const clicked = files[at];
        if (!isDesktop || !clicked) return open(files, at, cx);
        const shownFile = file();
        const mine = ++ask;
        cx.spawn(async (cx) => {
            // his app opens nothing for a gone file: the viewer shows its earlier copy, or says why not
            if (await isOnDisk(clicked))
                exec('open', pictureOpenArgs(clicked, isCleanShot())).catch(
                    () => {},
                );
            else if (file() === shownFile && ask === mine) open(files, at, cx);
        });
    }

    /**
     * the viewer opens on these pictures, at the one clicked; each is read whole first
     * @param {string[]} files @param {number} at @param {Context} cx
     */
    function open(files, at, cx) {
        const shownFile = file();
        const mine = ++ask;
        cx.spawn(async (cx) => {
            const made = await Promise.all(files.map((f) => viewCopy(f)));
            /** @type {import('./viewer.js').Shown[]} */
            const shown = [];
            if (file() !== shownFile || ask !== mine) return;
            // the picture clicked opens, or nothing: never a sibling in its place
            if (!made[at]) {
                const clicked = files[at] ?? '';
                const isThere = await isOnDisk(clicked);
                if (file() === shownFile && ask === mine)
                    say(missingNote(clicked, isThere), cx);
                return;
            }
            let from = 0;
            made.forEach((copy, i) => {
                if (!copy) return;
                if (i === at) from = shown.length;
                shown.push({ ...copy, file: files[i] ?? '' });
            });
            viewer = openViewer(shown, from);
            if (viewer) cx.timer.after(16, () => keys?.focus());
            cx.notify();
        });
    }

    /** @param {Step} next @param {Context} cx */
    function step(next, cx) {
        const shown = viewer?.pictures[viewer.at];
        if (next === 'copy') {
            if (shown) copyPicture(fileShown(shown)).catch(() => {});
            return;
        }
        if (next === 'open' || next === 'folder') {
            if (shown)
                exec(
                    'open',
                    next === 'open'
                        ? pictureOpenArgs(fileShown(shown), isCleanShot())
                        : ['-R', fileShown(shown)],
                ).catch(() => {});
            return;
        }
        viewer = viewerAfter(viewer, next);
        if (!viewer) {
            ask += 1;
            focusQuill();
        }
        cx.notify();
    }

    /** the picture viewer over the whole chat, as its board draws it: the picture framed on a veil, ‹ › beside it, ✕ in the corner,
     * one pill under it with its name, its place, the zoom and copy @param {Theme} t */
    function view(t) {
        const state = viewer;
        const shown = state?.pictures[state.at];
        if (!state || !shown) return div();
        const isMany = state.pictures.length > 1;
        // the room left by the ‹ › buttons and their gap at each side, the ✕ above and the pill below
        const roomW = Math.max(
            120,
            room().width - 48 - (isMany ? 2 * (36 + 18) : 0),
        );
        const roomH = Math.max(120, room().height - 24 - 52 - (38 + 14));
        const fit = Math.min(1, roomW / shown.w, roomH / shown.h);
        const scale = fit * state.zoom;
        /** @param {string} id @param {Step} action */
        const press = (id, action) =>
            div()
                .id(`chat-viewer-${id}`)
                .flex_none()
                .flex()
                .items_center()
                .justify_center()
                .cursor_pointer()
                .on_click((_e, cx) => {
                    cx.stop_propagation();
                    step(action, cx);
                });
        /** a finished button with its hint card @param {string} id @param {import('gpui-kit').Element} el @param {(string | string[])[]} parts */
        const hint = (id, el, parts) =>
            hinted(t, `chat-viewer-${id}-hint`, el, parts);
        /** the pill's round − and + @param {string} id @param {string} glyph @param {Step} action */
        const zoomButton = (id, glyph, action) =>
            press(id, action)
                .size(30)
                .rounded_full()
                .text_size(16)
                .text_color(t.foreground)
                .hover((s) => s.bg(t.hover))
                .child(glyph);
        /** ‹ or › beside the picture @param {'prev' | 'next'} id @param {Step} action */
        const stepButton = (id, action) =>
            press(id, action)
                .size(36)
                .rounded_full()
                .bg(t.raised)
                .border(1)
                .border_color(tint(t.foreground, '2e'))
                .hover((s) => s.bg(t.hover))
                .child(
                    svg(id === 'prev' ? ICONS.before : ICONS.after)
                        .size(16)
                        .text_color(t.foreground),
                );
        const rule = () =>
            div().flex_none().w(1).h(16).mx(4).bg(tint(t.foreground, '1f'));
        const count = viewerCount(state);
        const pill = h_flex()
            .flex_none()
            .h(40)
            .pl(14)
            .pr(6)
            .gap(6)
            .items_center()
            .rounded(20)
            .bg(t.raised)
            .border(1)
            .border_color(tint(t.foreground, '2e'))
            .shadow_md()
            .text_size(13)
            .text_color(t.foreground)
            .child(
                div()
                    .max_w(170)
                    .overflow_hidden()
                    .whitespace_nowrap()
                    .text_ellipsis()
                    .child(nameOf(shown.file)),
            )
            .when(Boolean(count), (el) =>
                el.child(div().flex_none().text_color(t.dim).child(count)),
            )
            .when(shown.isEarlier, (el) =>
                el.child(
                    div()
                        .id('chat-viewer-earlier')
                        .flex_none()
                        .text_color(t.dim)
                        .tooltip(missingNote(shown.file, false))
                        .child('earlier copy'),
                ),
            )
            .child(rule())
            .child(
                hint('out', zoomButton('out', '−', 'zoom out'), [
                    'smaller',
                    ['−'],
                ]),
            )
            .child(
                hint(
                    'level',
                    press('level', 'fit').min_w(38).child(viewerLevel(state)),
                    ['fit', ['0']],
                ),
            )
            .child(
                hint('in', zoomButton('in', '+', 'zoom in'), ['bigger', ['+']]),
            )
            .child(rule())
            .child(
                hint(
                    'copy',
                    press('copy', 'copy')
                        .h(28)
                        .px(10)
                        .rounded(14)
                        .hover((s) => s.bg(t.hover))
                        .child('📋 copy'),
                    ['copy picture', ['⌘', 'C']],
                ),
            )
            // no board draws these two: kept from the old pill, in its copy button's look (FRM-591 F)
            .child(
                hint(
                    'open',
                    press('open', 'open')
                        .h(28)
                        .px(8)
                        .rounded(14)
                        .hover((s) => s.bg(t.hover))
                        .child('↗'),
                    [
                        isCleanShot()
                            ? 'open in CleanShot ·'
                            : 'open in Preview ·',
                        ['⌘'],
                        'click a square',
                    ],
                ),
            )
            .child(
                press('folder', 'folder')
                    .tooltip('show in Finder')
                    .h(28)
                    .px(8)
                    .rounded(14)
                    .hover((s) => s.bg(t.hover))
                    .child('📁'),
            );
        const root = v_flex()
            .id('chat-viewer')
            .track_focus(/** @type {import('gpui-kit').FocusHandle} */ (keys))
            .key_context('ChatViewer')
            .absolute()
            .top(0)
            .left(0)
            .size_full()
            .items_center()
            .justify_center()
            .gap(14)
            .rounded(12)
            .bg(tint(t.background, 'f2'))
            .border(1)
            .border_color(tint(t.foreground, '1f'))
            .on_mouse_down('left', (_e, cx) => {
                cx.stop_propagation();
                keys?.focus();
            })
            // a link under the picture follows on a mouse-up
            .on_mouse_up('left', (_e, cx) => cx.stop_propagation())
            .child(
                div()
                    .absolute()
                    .top(10)
                    .right(10)
                    .child(
                        hint(
                            'close',
                            press('close', 'close')
                                .size(32)
                                .rounded_full()
                                .hover((s) => s.bg(t.hover))
                                .child(
                                    svg(ICONS.close)
                                        .size(16)
                                        .text_color(t.foreground),
                                ),
                            ['close', ['esc']],
                        ),
                    ),
            )
            .child(
                h_flex()
                    .max_w_full()
                    .min_h(0)
                    .gap(18)
                    .items_center()
                    .when(isMany, (el) =>
                        el.child(
                            hint('prev', stepButton('prev', 'previous'), [
                                'the picture before',
                                ['←'],
                            ]),
                        ),
                    )
                    .child(
                        div()
                            .id('chat-viewer-room')
                            .max_w(roomW)
                            .max_h(roomH)
                            .overflow_scroll()
                            .rounded(10)
                            .border(1)
                            .border_color(tint(t.foreground, '24'))
                            .shadow_lg()
                            .child(
                                div()
                                    .flex_none()
                                    .w(Math.round(shown.w * scale))
                                    .h(Math.round(shown.h * scale))
                                    .child(image(shown.rel).size_full()),
                            ),
                    )
                    .when(isMany, (el) =>
                        el.child(
                            hint('next', stepButton('next', 'next'), [
                                'the next picture',
                                ['→'],
                            ]),
                        ),
                    ),
            )
            .child(pill);
        for (const action of new Set(VIEWER_KEYS.map(([, step]) => step)))
            root.on_action(viewerAction(action), (_e, cx) => step(action, cx));
        return root;
    }

    return {
        /** the viewer and a still-reading open belong to the thread they opened on */
        close() {
            viewer = null;
            ask += 1;
        },
        isOpen: () => viewer !== null,
        /**
         * the open viewer holds the keyboard: a click on the chat's list or a later focus of its quill never keeps it; a focus that went to another pane or mod does
         * @param {Context} cx @param {{ onList: boolean, inQuill: boolean }} seats where the keyboard is now
         */
        keepKeys(cx, seats) {
            if (
                viewerTakesKeys({
                    ...seats,
                    hasKeys: Boolean(keys?.is_focused()),
                    isOpen: viewer !== null,
                })
            )
                cx.timer.after(0, () => keys?.focus());
        },
        show,
        /** @param {Context} cx */
        start(cx) {
            keys = cx.focus_handle();
            // the open viewer holds the keyboard
            cx.bind_keys(
                VIEWER_KEYS.map(([keystroke, step]) => ({
                    action: viewerAction(step),
                    context: 'ChatViewer',
                    keystroke,
                })),
            );
        },
        step,
        view,
    };
}
