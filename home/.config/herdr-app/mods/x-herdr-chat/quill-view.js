// the quill: his text box, each thread's draft in it, the files waiting over it, the + picker, the send button with
// its hold disc, and the / menu over it. what a send does is the send path's (send-path.js); the draft's one owner is
// quill.js

import { Textarea, TextareaState, h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { appHome } from 'herdr';

import { isTyping } from './afk-typed.js';
import { chooseFiles, isImagePath } from './attach.js';
import { readClipboard } from './attach-files.js';
import { attachRow } from './attach-row.js';
import { createAttachments } from './attachments.js';
import { DOCK_INSET, LEDGE } from './band.js';
import { focusBorder } from './focus-ring.js';
import { hinted } from './hint.js';
import { ICONS } from './icons.js';
import { enterHoldStep } from './joins.js';
import { createKeyPress } from './keypress.js';
import { pastedText } from './lists.js';
import { cornerStrip, keyCaps } from './parts.js';
import { createQuills } from './quill.js';
import { submitted } from './send.js';
import {
    SHOTS_DIR,
    deletePreviewCopies,
    loadShots,
    saveFileShot,
    saveShots,
} from './shots.js';
import { createSlashMenu, listedSkills, menuNames } from './slash.js';
import { tint } from './tint.js';
import { mono } from './ui-type.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./chat-types.js').Color} Color */

export const QUILL_ENTER = 'x_herdr_chat_quill_enter';
// Tab and shift-Tab in the quill go to orbit's first and last steer box, never herdr's hidden stops (FRM-620 slice 5c)
const QUILL_TAB = 'x_herdr_chat_quill_tab';
const QUILL_BACK = 'x_herdr_chat_quill_back';
// Esc in the quill closes the open viewer, else hands the keyboard back to the chat, as a press outside it does
const QUILL_ESCAPE = 'x_herdr_chat_quill_escape';
// T11's bell: 44 × 28, its working strip 5 px
const BELL = { h: 28, strip: 5, w: 44 };
// how long a paste's «nothing there» note stays
const PASTE_NOTE_MS = 6000;
const NO_IMAGE = 'no image on the clipboard';

// each save waits for the one before it, so an older store never lands last
let shotsSaved = Promise.resolve();
/** @type {import('./attachments.js').AttachmentsIo} */
const ATTACH_IO = {
    deleteCopies: (rels) => {
        deletePreviewCopies(rels).catch(() => {});
    },
    makePreview: saveFileShot,
    now: Date.now,
    save: (store) => {
        shotsSaved = shotsSaved.then(() => saveShots(store)).catch(() => {});
    },
};

/**
 * @param {{
 *   shownFile: () => string | null,
 *   column: () => number,
 *   pickersView: (t: Theme) => any,
 *   sendPath: () => ReturnType<typeof import('./send-path.js').createSendPath>,
 *   showPictures: (files: string[], at: number, cx: Context) => void,
 *   say: (note: string | null, cx: Context) => void,
 *   flash: (note: string, ms: number, cx: Context) => void,
 *   messages: () => string[],
 *   tab: ReturnType<typeof import('./tab-loop.js').createTabMember>,
 *   pressEscape: (cx: Context) => void,
 *   leave: (cx: Context) => void,
 *   isTurnRunning: () => boolean,
 *   isReduced: () => boolean,
 *   threadName: () => string,
 *   afkTyped: (cx: Context) => void,
 * }} deps the shown thread's transcript, the chat's column width, the pickers drawn in the quill, the send path, the
 *   picture viewer, the note under the quill (said, or shown for a while), and the thread's messages as written, where a
 *   paste finds its list markers, the chat's seat in the Tab loop, and Esc in the quill, and the keyboard leaving it
 *   on a press outside, whether the shown thread runs a turn, and whether reduce motion is on, and the shown thread's name for the empty box's words
 */
export function createQuill({
    shownFile,
    column,
    pickersView,
    sendPath,
    showPictures,
    say,
    flash,
    messages,
    tab,
    pressEscape,
    leave,
    isTurnRunning,
    isReduced,
    threadName,
    afkTyped,
}) {
    /** ⌘, ⌃ or ⌥ held now: a change made under one is a command, never his typing */
    let isChord = false;
    /** the box: herdr draws its text itself, so a key typed in it draws nothing of ours; made at start @type {import('gpui-base').TextareaState | null} */
    let box = null;
    // the quill's focus, for its ring (FRM-620 slice 5c)
    let isQuillFocused = false;
    /** the quill's text, and its text one change earlier: Enter types its line break before it submits */
    let typedNow = '';
    let typedBefore = '';
    /** the thread whose draft the box holds, and where he left the caret in each he went from @type {string | null} */
    let drafted = null;
    /** @type {Map<string, { start: number, end: number }>} */
    const carets = new Map();
    /** Enter in the quill, one press at a time: a held key's repeats act once */
    const quillKeys = createKeyPress();
    /** the / menu over the quill (slice 6) */
    const slashMenu = createSlashMenu();
    /** the thread's skills, from its transcript's listing @type {Map<string, string>} */
    let skills = new Map();
    /** the skills of the plugins its folder enables @type {Map<string, string>} */
    let diskSkills = new Map();
    /** every thread's quill and its mark, the one owner of what the box shows */
    const quills = createQuills(localStorage, (text) => {
        // a write of ours (a send, a taken mark, a fill) is an edit the / menu reads too: a sent «/co» closes it
        slashMenu.typed(typedNow ?? '', text);
        typedNow = text;
        typedBefore = text;
    });
    /** the files waiting over each thread's quill, by its transcript file; what waited comes back once the store is read */
    const attachments = createAttachments(appHome(), ATTACH_IO, {});

    /** the box, its keys and its paste, made in the view's init where herdr allows them @param {Context} cx */
    function start(cx) {
        const made = TextareaState.new({});
        made.set_auto_grow(1, 8);
        made.on('change', (_event, cx) => {
            const was = typedNow;
            const typed = made.value();
            const clipboard = cx.read_from_clipboard();
            // his typing or a paste may end 💨 (FRM-755); the band judges his row and the fleet state
            if (isTyping(was, typed, { clipboard, isChord })) afkTyped(cx);
            // a paste reads plain, its list lines with their markers back, written through the quill's owner; that
            // write tells no change, so this one goes on with the fixed text
            const now = pastedText(was, typed, clipboard, messages);
            if (now !== typed)
                quills.apply(shownFile(), { text: now, type: 'typed' });
            // a change told twice is one change
            if (now !== was) {
                typedBefore = was;
                typedNow = now;
            }
            quills.apply(shownFile(), { text: now, type: 'typed' });
            sendPath().typedUnderMark(made, cx);
            slashMenu.typed(typedBefore ?? '', now);
            cx.notify();
        });
        made.on('submit', (event, cx) => {
            const file = shownFile();
            const { act, caret, text } = submitted(
                made.value(),
                [typedNow, typedBefore],
                event,
                Boolean(file && sendPath().waitingPaths(file).length),
            );
            if (text === null) return;
            // Enter's line break leaves, his caret stays; the words stay until they are sent or a turn takes them
            quills.apply(file, { text, type: 'typed' });
            made.set_selected_range({ end: caret, start: caret });
            // ⌘Enter reaches here, Enter is the quill's own action (QUILL_ENTER); a held key's repeats act once
            if (quillKeys.pressed() === 'repeat') return;
            if (act === 'push') sendPath().push(made, cx);
            else if (act === 'click') sendPath().click(made, cx);
        });
        // a paste with no text: the clipboard's image saved as a png, or files copied in Finder by their paths (FRM-613)
        made.on('paste_other', (_event, cx) => {
            afkTyped(cx);
            pasteFiles(cx);
        });
        // one owner from the start: what loads joins what he added meanwhile
        cx.spawn(async (cx) => {
            const restored = attachments.restore(await loadShots());
            cx.notify();
            if (await restored) cx.notify();
        });
        made.on('focus', (_event, cx) => {
            isQuillFocused = true;
            // a ⌘ let go while another app or box held the keyboard was never told here
            isChord = false;
            tab.held('quill');
            cx.notify();
        });
        made.on('blur', (_event, cx) => {
            isQuillFocused = false;
            tab.left('quill', (run) => cx.timer.after(0, run));
            cx.notify();
            quillKeys.blurred();
            const event = enterHoldStep(sendPath().hold(), 'blur');
            if (event) sendPath().holdStep(made, event, cx);
        });
        box = made;
        // Enter in the quill is ours before the text box's own (context `Input`): no line break typed, so no scroll to
        // the caret (dima, 13:14). a binding herdr never reaches leaves Enter to the box's submit, as before
        cx.bind_keys([
            {
                action: QUILL_ENTER,
                context: 'XChatQuill > Input',
                keystroke: 'enter',
            },
            {
                action: QUILL_TAB,
                context: 'XChatQuill > Input',
                keystroke: 'tab',
            },
            {
                action: QUILL_BACK,
                context: 'XChatQuill > Input',
                keystroke: 'shift-tab',
            },
            {
                action: QUILL_ESCAPE,
                context: 'XChatQuill > Input',
                keystroke: 'escape',
            },
        ]);
        // the / menu's keys, only while it shows (its wrapper carries `ChatSlash` then)
        cx.bind_keys(
            [
                ['down', 'x_herdr_chat_slash_down'],
                ['up', 'x_herdr_chat_slash_up'],
                ['tab', 'x_herdr_chat_slash_fill'],
                ['enter', 'x_herdr_chat_slash_fill'],
                ['escape', 'x_herdr_chat_slash_close'],
            ].map(([keystroke, action]) => ({
                action: String(action),
                context: 'ChatSlash > Input',
                keystroke: String(keystroke),
            })),
        );
    }

    /** Tab and shift-Tab in the quill ask the Tab loop for the next stop @param {boolean} isBack */
    function tabFromQuill(isBack) {
        tab.ask('quill', isBack);
    }

    /**
     * his text box, in the list's column, the ledge under it
     * @param {import('gpui-base').TextareaState} box
     * @param {Theme} t
     * @param {ReturnType<typeof div> | null} ledge
     */
    function quill(box, t, ledge) {
        return (
            h_flex()
                .id('chat-quill-row')
                .w_full()
                .flex_none()
                .justify_center()
                .px(18)
                .pb(10)
                // opened as a window, a press herdr is not told to keep drags it: only the head row moves it
                .on_mouse_down('left', (_event, cx) => cx.stop_propagation())
                .child(
                    // the ledge is drawn first, so the quill lies over its top 10 px as T11's does
                    div()
                        .w_full()
                        .max_w(column())
                        .relative()
                        .px(DOCK_INSET)
                        .when(ledge !== null, (el) =>
                            el
                                .pb(LEDGE.height - LEDGE.under)
                                .child(ledge ?? div()),
                        )
                        .child(quillCard(box, t)),
                )
        );
    }

    /**
     * the quill as T11 draws it: the words, then a row of the add-a-file button and, at the right, the picker and the
     * bell; holding the keyboard, its edge turns ink with a 3 px halo
     * @param {import('gpui-base').TextareaState} box
     * @param {Theme} t
     */
    function quillCard(box, t) {
        return (
            v_flex()
                .w_full()
                .relative()
                .gap(4)
                .pt(9)
                .pr(10)
                .pb(8)
                .pl(16)
                .rounded(12)
                .bg(t.raised)
                .border(1)
                .border_color(focusBorder(isQuillFocused, t, t.border))
                .when(isQuillFocused, (el) =>
                    el.child(
                        div()
                            .absolute()
                            .top(-4)
                            .left(-4)
                            .right(-4)
                            .bottom(-4)
                            .rounded(15)
                            .border(3)
                            .border_color(
                                /** @type {Color} */ (`${t.foreground}14`),
                            ),
                    ),
                )
                .key_context('XChatQuill')
                // Enter runs the send button's hold (FRM-628 W12): a tap joins on its release, a hold fills
                // the disc and pushes; its repeats keep the one hold going
                .on_action(QUILL_TAB, () => tabFromQuill(false))
                .on_action(QUILL_BACK, () => tabFromQuill(true))
                .on_action(QUILL_ESCAPE, (_event, cx) => pressEscape(cx))
                .on_mouse_down_out((_event, cx) => {
                    if (isQuillFocused) leave(cx);
                })
                .on_action(QUILL_ENTER, (_event, cx) => {
                    if (quillKeys.pressed() === 'act')
                        sendPath().press(box, cx, 'enter');
                })
                // the box never tells Enter's key-down (FRM-628 round 2 trace): its key-up ends a press
                .on_key_up((e, cx) => {
                    if (e.key !== 'enter') return;
                    quillKeys.released();
                    const event = enterHoldStep(sendPath().hold(), 'keyUp');
                    if (event) sendPath().holdStep(box, event, cx);
                })
                .on_modifiers_changed((e) => {
                    isChord = Boolean(
                        e.modifiers.platform ||
                            e.modifiers.control ||
                            e.modifiers.alt,
                    );
                    if (!e.modifiers.platform) quillKeys.modifiersReleased();
                })
                .child(slashList(t))
                .child(attachmentsRow(t))
                // while the / menu shows, its keys come before the box's own
                .child(
                    div()
                        .w_full()
                        // herdr's box pads its one 24 px line 3.5 px each way: T11's line is the card's whole row
                        .my(-3.5)
                        .relative()
                        .when(slashShown().list.length > 0, (el) =>
                            el.key_context('ChatSlash'),
                        )
                        .on_action('x_herdr_chat_slash_down', (_e, cx) =>
                            slashKey('down', cx),
                        )
                        .on_action('x_herdr_chat_slash_up', (_e, cx) =>
                            slashKey('up', cx),
                        )
                        .on_action('x_herdr_chat_slash_fill', (_e, cx) =>
                            slashKey('fill', cx),
                        )
                        .on_action('x_herdr_chat_slash_close', (_e, cx) =>
                            slashKey('close', cx),
                        )
                        .child(Textarea.new(box))
                        // herdr's box takes its placeholder once, at its birth: T11's words follow the shown thread,
                        // so they are drawn over the empty box, gone at the first key; they start past the 2 px caret
                        .when(typedNow === '', (el) =>
                            el.child(
                                div()
                                    .absolute()
                                    .top(-1.5)
                                    .left(4)
                                    .right(0)
                                    .h(24)
                                    .truncate()
                                    .text_size(15)
                                    .line_height('24px')
                                    .text_color(t.dim)
                                    .child(
                                        `write to ${threadName() || 'the thread'}…`,
                                    ),
                            ),
                        ),
                )
                .child(
                    h_flex()
                        .items_center()
                        .gap(6)
                        .ml(-6)
                        .child(attachButton(t))
                        .child(
                            h_flex()
                                .ml_auto()
                                .items_center()
                                .gap(8)
                                .child(pickersView(t))
                                .child(sendButton(box, t)),
                        ),
                )
        );
    }

    /** @param {Context} cx */
    function pasteFiles(cx) {
        const file = shownFile();
        if (!file) return;
        cx.spawn(async (cx) => {
            const read = await readClipboard(SHOTS_DIR);
            if (shownFile() !== file) return;
            if (read && 'paths' in read) return addFiles(read.paths, cx);
            if (read) {
                attachments.paste(file, read.rel);
                sendPath().filesUnderMark(file, cx);
            }
            if (read) say(null, cx);
            else flash(NO_IMAGE, PASTE_NOTE_MS, cx);
        });
    }

    /** dropped or picked files join the thread's attachments; a picture's preview draws once it is made @param {string[]} paths @param {Context} cx */
    function addFiles(paths, cx, file = shownFile()) {
        if (!file || !paths.length || file !== shownFile()) return;
        cx.spawn(async (cx) => {
            const adding = attachments.add(file, paths);
            sendPath().filesUnderMark(file, cx);
            cx.notify();
            await adding;
            cx.notify();
        });
    }

    /** + in the quill's bottom left: the mac's own picker, several files at once @param {Theme} t */
    function attachButton(t) {
        return div()
            .id('chat-attach')
            .size(28)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(t.muted)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip('add a file')
            .on_click((_e, cx) => {
                const file = shownFile();
                cx.spawn(async (cx) => addFiles(await chooseFiles(), cx, file));
            })
            .child(svg(ICONS.attach).size(15));
    }

    /** what waits over the quill, drawn as every attach row is (attach-row.js) @param {Theme} t */
    function attachmentsRow(t) {
        const file = shownFile();
        const waiting = file ? attachments.of(file) : [];
        const pictures = waiting.map((w) => w.path).filter(isImagePath);
        return attachRow(t, {
            files: waiting.map(({ path, preview }) => ({
                isPicture: isImagePath(path),
                path,
                preview,
            })),
            id: 'chat-attach-row',
            onOpen: (path, cx) =>
                showPictures(pictures, pictures.indexOf(path), cx),
            onRemove: (path, cx) => {
                if (file) {
                    attachments.remove(file, path);
                    sendPath().filesUnderMark(file, cx);
                }
                cx.notify();
            },
        }).when(waiting.length > 0, (el) => el.pb(8));
    }

    /**
     * a click marks the quill's words to join the thread's turn, a hold sends them now
     * @param {import('gpui-base').TextareaState} box
     * @param {Theme} t
     */
    function sendButton(box, t) {
        const mark = sendPath().magic.markOf(shownFile());
        const isTurn = !mark && isTurnRunning();
        const icon = mark
            ? mark.state === 'joined'
                ? ICONS.sendTaken
                : ICONS.sendReady
            : isTurn
              ? ICONS.sendTurn
              : ICONS.sendRest;
        const fill = sendPath().holdFill();
        const bell = div()
            .id('chat-send')
            .relative()
            .flex_none()
            .w(BELL.w)
            .h(BELL.h)
            .rounded(8)
            .border(1)
            .border_color(t.solid)
            .bg(t.solid)
            .flex()
            .items_center()
            .justify_center()
            .overflow_hidden()
            .cursor_pointer()
            .hover((style) => style.opacity(0.85))
            .on_mouse_down('left', (_event, cx) => sendPath().press(box, cx))
            .on_mouse_up('left', (_event, cx) =>
                sendPath().holdStep(box, 'release', cx),
            )
            .on_hover((isOver, cx) => {
                if (!isOver) sendPath().holdStep(box, 'cancel', cx);
            })
            // a hold fills the bell with the working blue, left to right, until it sends
            .when(fill > 0, (el) =>
                el.child(
                    div()
                        .absolute()
                        .left(0)
                        .top(0)
                        .h_full()
                        .w(`${Math.round(fill * 100)}%`)
                        .bg(t.working),
                ),
            )
            // T11: mid-turn the working strip breathes on the bell's left edge, 🍕 and 😋 too while the turn runs (dima,
            // 15 Dec 14:30); with reduce motion on it stands still
            .when(isTurnRunning() && fill === 0, (el) =>
                el.child(
                    div()
                        .absolute()
                        .left(0)
                        .top(0)
                        .child(
                            cornerStrip(t, 'working', BELL.h - 2, 7, {
                                breath: isReduced()
                                    ? null
                                    : { from: 0.3, period: 1800 },
                                width: BELL.strip,
                            }),
                        ),
                ),
            )
            // herdr draws an emoji a fifth larger than a browser: 11.7 draws T11's 14
            .child(div().relative().text_size(11.7).child(icon));
        return hinted(
            t,
            'chat-send-hint',
            bell,
            mark?.state === 'pending'
                ? ['take it back', ['⏎'], '· hold to send now']
                : [
                      isTurn
                          ? 'your words join the running turn'
                          : 'join the turn',
                      ['⏎'],
                      '· hold to send now',
                      ['⌘', '⏎'],
                  ],
            // the bell sits at the window's foot: its card opens above it
            'bottom_center',
        );
    }

    /** the thread's skill listing, wherever its line is read: the tail or an earlier page @param {string[]} lines */
    function learnSkills(lines) {
        for (const line of lines)
            if (line.includes('"skill_listing"'))
                try {
                    const content = JSON.parse(line)?.attachment?.content;
                    for (const [name, about] of listedSkills(content))
                        skills.set(name, about);
                } catch {
                    // half a line never reaches here: the reader hands over whole lines
                }
    }
    /** what the / menu shows now: the caret is read off the box, so a caret moved off the word closes it */
    function slashShown() {
        if (box) slashMenu.at(box.value(), box.selected_range().end);
        return slashMenu.shown(menuNames(skills, diskSkills));
    }

    /** a / menu key: ↑ ↓ move, Tab or Enter fills the pick, Esc closes @param {'up' | 'down' | 'fill' | 'close'} key @param {Context} cx */
    function slashKey(key, cx) {
        const { at, list } = slashShown();
        if (key !== 'fill') slashMenu.step(key, list.length);
        else slashFill(list[at]?.[0], cx);
        cx.notify();
    }

    /** @param {string | undefined} name @param {Context} cx */
    function slashFill(name, cx) {
        const filled = name ? slashMenu.fill(name) : null;
        if (!filled || !box) return;
        // the quill writes the box, then the caret goes past the name; words under a 🍕 mark ride its row too
        quills.apply(shownFile(), { text: filled.text, type: 'typed' });
        box.set_selected_range({ end: filled.caret, start: filled.caret });
        sendPath().typedUnderMark(box, cx);
        box.focus();
        cx.notify();
    }

    /** the / menu over the quill: a name and what it does per match, the pick marked (slice 6) @param {Theme} t */
    // T11's «the / list»: a pop-up card 6 px over the quill, each command a two-line row, its name in the terminal's
    // font and what it does under it; the one the keys are on tinted ink 6 %, its name semibold; the keys as caps under
    function slashList(t) {
        const { at, list } = slashShown();
        if (!list.length) return div();
        return div()
            .absolute()
            .left(0)
            .right(0)
            .bottom_full()
            .mb(6)
            .child(
                v_flex()
                    .p(6)
                    .gap(2)
                    .rounded(10)
                    .border_1()
                    .border_color(tint(t.foreground, '2e'))
                    .bg(t.popover)
                    .shadow_md()
                    .children(
                        list.map(([name, about], i) =>
                            v_flex()
                                .id(`chat-slash-${name}`)
                                .px(10)
                                .py(6)
                                .rounded(6)
                                .cursor_pointer()
                                .when(i === at, (el) =>
                                    el.bg(tint(t.foreground, '0f')),
                                )
                                .hover((style) =>
                                    style.bg(tint(t.foreground, '0f')),
                                )
                                .on_click((_e, cx) => slashFill(name, cx))
                                .child(
                                    div()
                                        .truncate()
                                        .font_family(mono())
                                        .text_size(13)
                                        .line_height('20px')
                                        .text_color(t.foreground)
                                        .when(i === at, (el) =>
                                            el.font_semibold(),
                                        )
                                        .child(`/${name}`),
                                )
                                .child(
                                    div()
                                        .truncate()
                                        .text_size(12)
                                        .line_height('16px')
                                        .text_color(t.dim)
                                        .child(about),
                                ),
                        ),
                    )
                    .child(
                        h_flex()
                            .pt(6)
                            .px(8)
                            .pb(2)
                            .gap(8)
                            .items_center()
                            .text_size(12)
                            .text_color(t.dim)
                            .children(
                                /** @type {[string[], string][]} */ ([
                                    [['↑', '↓'], 'move'],
                                    [['⏎'], 'pick'],
                                    [['esc'], 'close'],
                                ]).map(([keys, word]) =>
                                    h_flex()
                                        .gap(4)
                                        .items_center()
                                        .child(
                                            keyCaps(t, keys, {
                                                isSequence: true,
                                            }),
                                        )
                                        .child(word),
                                ),
                            ),
                    ),
            );
    }

    /** the quill holds the shown thread's draft, the caret where he left it, else after it; no thread, an empty quill */
    function showDraft() {
        if (!box) return;
        const file = shownFile();
        if (drafted !== null && drafted !== file)
            carets.set(drafted, box.selected_range());
        drafted = file;
        const text = quills.show(file, box);
        const { end, start } = (file && carets.get(file)) || {
            end: text.length,
            start: text.length,
        };
        box.set_selected_range({
            end: Math.min(end, text.length),
            start: Math.min(start, text.length),
        });
    }

    return {
        addFiles,
        attachments,
        box: () => box,
        /** a new thread is shown: its / menu and skills start empty */
        clearThread() {
            slashMenu.clear();
            skills = new Map();
            diskSkills = new Map();
        },
        /** @param {boolean} [isSending] under a ⌘Enter that sent another box's words: its repeats here are that press's */
        focus(isSending) {
            box?.focus();
            if (isSending) quillKeys.pressed();
        },
        isFocused: () => isQuillFocused,
        learnSkills,
        quills,
        /** the skills of the plugins the shown thread's folder enables @param {Map<string, string>} found */
        setDiskSkills(found) {
            diskSkills = found;
        },
        showDraft,
        start,
        /** @param {Theme} t */
        /** @param {Theme} t @param {ReturnType<typeof div> | null} [ledge] the ledge under it, drawn first */
        view: (t, ledge = null) => (box ? quill(box, t, ledge) : null),
    };
}
