// the quill-mini (FRM-585): the small box over the list where he writes a note on the words he selected. F6 or the
// right-click menu opens it on a passage; F6, Esc or a press outside shuts it and keeps the note as his draft. the notes
// are notes.js's; this file holds which one is open and draws it

import { Textarea, TextareaState, h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { exec, settings } from 'herdr';

import { createTypingWatch } from './afk-typed.js';
import { focusBorder } from './focus-ring.js';
import { JOIN_TAKE_MS } from './joins.js';
import { createCmdEnter, createKeyPress } from './keypress.js';
import { retextWait } from './magic.js';
import { MINI_MOTION_MS, createMiniMotion } from './mini-motion.js';
import { isEmpty, isHotWake, isLocked, stateWord } from './note-states.js';
import { quoteOf } from './note-text.js';
import { keyCaps } from './parts.js';
import { PITCH } from './pitcher.js';
import { pressButton } from './press-button.js';
import {
    PARTS,
    gradeParts,
    isLevelShown,
    levelOf,
    levelRow,
    levelStep,
    partAfter,
    withKeys,
} from './quill-mini-grade.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('./note-states.js').Note} Note */
/** @typedef {import('./selection.js').SelectedAt} SelectedAt */
/** @typedef {{ x: number, y: number }} Point */
/** @typedef {import('./quill-mini-grade.js').Part} Part */

const ENTER = 'x_herdr_chat_mini_enter';
const CMD_ENTER = 'x_herdr_chat_mini_cmd_enter';
const ESCAPE = 'x_herdr_chat_mini_escape';
const TAB = 'x_herdr_chat_mini_tab';
const BACK = 'x_herdr_chat_mini_back';
const PART_TAB = 'x_herdr_chat_mini_part_tab';
const PART_BACK = 'x_herdr_chat_mini_part_back';
const PART_PRESS = 'x_herdr_chat_mini_part_press';
const LEVEL_BACK = 'x_herdr_chat_mini_level_back';
const LEVEL_ON = 'x_herdr_chat_mini_level_on';
const WIDTH = 420;
// how far from the words' end, and from the list's edge
const GAP = 12;
// the box before its height was ever measured
const FIRST_HEIGHT = 130;
// a held F6 repeats: this mac's first repeat comes 150 ms after the press, the next every 15 ms. one faster than a hand
// is a repeat; one at the first repeat's moment waits a hand's gap to see whether a stream follows, so his own presses
// as fast as he likes keep toggling it (dima, 26 Nov 16:10: «make it work even if i press f6 very very fast»)
const F6_REPEAT_MS = 200;
const F6_FIRST_REPEAT_MS = 140;
const F6_HAND_MS = 50;
const MOTION = {
    duration: MINI_MOTION_MS,
    easing: /** @type {const} */ ('ease-out'),
};
/** its one stop in the Tab loop */
export const MINI_STOP = 'quill-mini';

/**
 * where the box sits: under the words' end, over it when it would run off the bottom, kept inside the list; with no place
 * (a select-all, no press yet) at the bottom middle
 * @param {Point | null} end in the list's px @param {{ w: number, h: number }} view @param {{ w: number, h: number }} size
 */
export function miniPlace(end, view, size) {
    const most = {
        x: Math.max(0, view.w - size.w - GAP),
        y: Math.max(0, view.h - size.h - GAP),
    };
    if (!end) return { x: Math.max(0, (view.w - size.w) / 2), y: most.y };
    const under = end.y + GAP;
    return {
        x: Math.max(0, Math.min(end.x, most.x)),
        y:
            under > most.y
                ? Math.min(most.y, Math.max(0, end.y - GAP - size.h))
                : Math.max(0, under),
    };
}

/**
 * the word under the box, only when there is something to say: why a draft came back, or a row that would not take his
 * words; where it stands the join button's emoji says, and its lock (dima, 26 Nov 18:06: «removed «joined». emoji on a
 * button tells it»)
 * @param {Note} note @param {boolean} isRefused its row would not take its last words
 */
export function noteWord(note, isRefused) {
    if (note.state === 'draft') return note.reason ?? '';
    return note.state === 'waiting' && isRefused ? 'not in its row yet' : '';
}

/**
 * @param {object} deps
 * @param {ReturnType<typeof import('./notes.js').createNotes>} deps.notes
 * @param {() => string | null} deps.thread the shown thread's transcript
 * @param {() => string} deps.threadName
 * @param {(id: string) => string} deps.rowOf the row that holds a message's line now: an older page may join it
 * @param {(id: string) => number} deps.back how many replies stand below a message
 * @param {(id: string, back: number, cx: Context) => Promise<string | null>} deps.sendNote why it did not go
 * @param {(note: string, cx: Context) => void} deps.say the chat's line under the quill
 * @param {(cx: Context) => void} deps.settle the shown thread's notes stand by its state
 * @param {() => boolean} deps.isIdle the shown thread runs no turn: a hot grade wakes it, and the join button reads 🛎️
 * @param {() => { width: number, height: number }} deps.room the list's size
 * @param {ReturnType<typeof import('./tab-loop.js').createTabMember>} deps.tab
 * @param {(cx: Context) => void} deps.pressEscape what is on top of the chat closes
 * @param {(cx: Context) => void} deps.afkTyped his typing here may end 💨, as the quill's does (FRM-755)
 * @param {(isSending: boolean) => void} deps.focusQuill `isSending`: under the ⌘Enter that sent the note, still held
 */
export function createQuillMini(deps) {
    /** the note in the box @type {{ thread: string, id: string, at: Point | null } | null} */
    let open = null;
    /** made in the view's init, where herdr allows it @type {import('gpui-base').TextareaState | null} */
    let box = null;
    let isFocused = false;
    let height = FIRST_HEIGHT;
    /** a typing's serial: a newer key's rest wins */
    let typed = 0;
    let lastF6 = Number.NEGATIVE_INFINITY;
    let isF6Held = false;
    /** a press at the first repeat's moment, acted on once no repeat follows @type {{ cancel: () => void } | null} */
    let pendingF6 = null;
    /** reduce motion is on in macOS: still until it is read */
    let isReduced = true;
    /** @type {ReturnType<typeof createMiniMotion<{ note: Note, at: Point | null, height: number }>>} */
    const motion = createMiniMotion(() => isReduced);
    /** notes under way to their thread, until herdr answers: the box keeps the keyboard, and no second press sends one @type {Set<string>} */
    const sending = new Set();
    /** the ⌘ of a ⌘Enter is down */
    let isCmdDown = false;
    /** the note whose box his last left press outside it shut, and where that press was @type {{ id: string, at: Point } | null} */
    let shut = null;
    /** why the last press did nothing, while the note stands where it stood; `isKept`: past his next key too @type {{ words: string, at: string, isKept: boolean } | null} */
    let said = null;
    const typing = createTypingWatch((cx) => deps.afkTyped(cx));
    const enter = createKeyPress();
    const cmdEnter = createCmdEnter();
    /** Enter or space on a part of the row: a held one presses once */
    const partPress = createKeyPress();
    /** each part's keyboard, made in the view's init @type {Map<Part, import('gpui-kit').FocusHandle>} */
    const keys = new Map();
    /** the part of the row Tab put the keyboard on, null while the text has it @type {Part | null} */
    let partHeld = null;

    const noteNow = () =>
        open
            ? (deps.notes.of(open.thread).find((n) => n.id === open?.id) ??
              null)
            : null;

    /** @param {Note} note */
    const wordNow = (note) =>
        said?.at === stateWord(note)
            ? said.words
            : noteWord(note, deps.notes.isRefused(note.id));

    /** a line naming ⌘ + ⏎ draws them as caps (FRM-591, exit line 4) @param {Theme} t @param {string} word */
    const wordWithCaps = (t, word) => {
        const [before, after] = word.split(' ⌘ + ⏎ ');
        return after === undefined
            ? word
            : h_flex()
                  .gap(4)
                  .items_center()
                  .child(before ?? '')
                  .child(keyCaps(t, ['⌘', '⏎']))
                  .child(after);
    };

    /** the thread has it, or herdr may be handing it over now @param {Note} note */
    const isClosed = (note) => isLocked(note) || sending.has(note.id);

    /** the box shut, its draft kept; an empty one leaves no record */
    function drop() {
        if (!open) return;
        const { id, thread } = open;
        typed += 1;
        // a waiting note he emptied comes back as the file is written
        const written = deps.notes
            .write(thread, id)
            .then(() => open?.id !== id && deps.notes.tidy(thread));
        open = null;
        said = null;
        isCmdDown = false;
        partHeld = null;
        deps.notes.tidy(thread);
        return written;
    }

    /** @param {Context} cx */
    function close(cx) {
        if (!open) return;
        const isSending = isCmdDown;
        const note = noteNow();
        const { at } = open;
        const written = drop();
        if (note) motion.closed({ at, height, note }, cx);
        else motion.cut();
        deps.focusQuill(isSending);
        cx.notify();
        cx.spawn(async (cx) => {
            await written;
            cx.notify();
        });
    }

    /** the box on a note, the cursor in it while the note is his @param {Note} note @param {string} thread @param {Point | null} at @param {Context} cx */
    function openOn(note, thread, at, cx) {
        if (!box) return;
        open = { at, id: note.id, thread };
        motion.opened(cx);
        box.set_value(note.text);
        box.set_selected_range({
            end: note.text.length,
            start: note.text.length,
        });
        cx.timer.after(16, () => {
            if (open?.id === note.id && !isClosed(note)) box?.focus();
        });
        cx.notify();
    }

    /** the box on these words @param {SelectedAt} selected @param {Context} cx */
    function show({ at, passage }, cx) {
        const thread = deps.thread();
        if (!thread) return;
        drop();
        openOn(deps.notes.open(thread, passage, deps.rowOf), thread, at, cx);
    }

    /** the box on a note he made, by its row @param {string} id @param {Point | null} at @param {Context} cx */
    function openNote(id, at, cx) {
        const thread = deps.thread();
        if (!thread) return;
        drop();
        const note = deps.notes.of(thread).find((n) => n.id === id);
        if (note) openOn(note, thread, at, cx);
    }

    /** F6: the box on what stood selected, or shut @param {() => SelectedAt | null} selected @param {number} at when it was pressed @param {Context} cx */
    function toggle(selected, at, cx) {
        const gap = at - lastF6;
        lastF6 = at;
        if (gap < F6_HAND_MS || (isF6Held && gap < F6_REPEAT_MS)) {
            isF6Held = true;
            pendingF6?.cancel();
            pendingF6 = null;
            return;
        }
        isF6Held = false;
        /** @param {Context} cx */
        const act = (cx) => {
            if (open) return close(cx);
            const now = selected();
            if (now) show(now, cx);
        };
        if (gap < F6_FIRST_REPEAT_MS || gap >= F6_REPEAT_MS) return act(cx);
        pendingF6 = cx.timer.after(F6_HAND_MS, (later) => {
            pendingF6 = null;
            act(later);
        });
    }

    /** why a press did nothing: in the box, or in the chat once it is shut or on another note @param {string | null} words @param {{ thread: string, id: string }} at @param {Context} cx */
    function say(words, at, cx) {
        const note = noteNow();
        if (note?.id === at.id)
            said = words ? { at: stateWord(note), isKept: false, words } : null;
        else if (words && deps.thread() === at.thread) deps.say(words, cx);
        cx.notify();
    }

    /** the words a turn did not get of the note in the box are a new one: the box is on it, the cursor where it was in them @param {string} thread @param {string} id @param {Note} next @param {number} cut characters off their start */
    function movedOn(thread, id, next, cut) {
        if (!box || open?.id !== id || open.thread !== thread) return;
        const { end, start } = box.selected_range();
        open = { ...open, id: next.id };
        typed += 1;
        said = next.reason
            ? { at: stateWord(next), isKept: true, words: next.reason }
            : null;
        box.set_value(next.text);
        box.set_selected_range({
            end: Math.max(0, end - cut),
            start: Math.max(0, start - cut),
        });
    }

    /** Enter: the note joins, again takes it back @param {Context} cx */
    function join(cx) {
        const note = noteNow();
        if (!open || !note) return;
        const at = open;
        const isWaiting = note.state === 'waiting';
        if (sending.has(note.id)) return;
        if (!isWaiting && (isLocked(note) || isEmpty(note))) return;
        // a hot 👎🏼 wakes an idle thread, going as a slash command does; a busy one's turn takes it from its row (FRM-722)
        if (!isWaiting && isHotWake(note) && deps.isIdle()) return sendNow(cx);
        const answer = isWaiting
            ? deps.notes.takeBack(at.thread, at.id)
            : deps.notes.join(at.thread, at.id, deps.back(note.passage.row.id));
        say(null, at, cx);
        // a note no turn takes in a minute is his again by itself
        if (!isWaiting)
            cx.timer.after(JOIN_TAKE_MS + 500, (later) => deps.settle(later));
        cx.spawn(async (cx) => say(await answer.catch(String), at, cx));
    }

    /** ⌘Enter: the note goes now, and the box with it @param {Context} cx */
    function sendNow(cx) {
        const note = noteNow();
        if (!open || !note || isClosed(note) || isEmpty(note)) return;
        const at = open;
        sending.add(at.id);
        const answer = deps.sendNote(at.id, deps.back(note.passage.row.id), cx);
        cx.spawn(async (cx) => {
            const reason = await answer.catch(String);
            sending.delete(at.id);
            if (open?.id === at.id && noteNow()?.state === 'sent')
                return close(cx);
            say(reason, at, cx);
            noteChanged(cx);
        });
        cx.notify();
    }

    /** his thumb, or «whole message»: a waiting note's row takes it at once @param {(at: { thread: string, id: string }) => boolean} change @param {Context} cx */
    function mark(change, cx) {
        const note = noteNow();
        if (!open || !note || isClosed(note)) return;
        const at = open;
        if (change(at) && note.state === 'waiting')
            cx.spawn(async (cx) => {
                await deps.notes.write(at.thread, at.id);
                cx.notify();
            });
        cx.notify();
    }

    /** a click on a part of the row: the keyboard stays in the text @param {Context} cx */
    function backToText(cx) {
        partHeld = null;
        box?.focus();
        cx.notify();
    }

    /** Tab from the text or a part: the next part, or the loop's next stop @param {Part | 'text'} from @param {boolean} isBack @param {Context} cx */
    function tabFrom(from, isBack, cx) {
        const note = noteNow();
        const to =
            note && !isClosed(note)
                ? partAfter(from, isBack, isLevelShown(note))
                : 'out';
        if (to === 'out') {
            partHeld = null;
            return deps.tab.ask(MINI_STOP, isBack);
        }
        if (to === 'text') return backToText(cx);
        partPress.blurred();
        partHeld = to;
        keys.get(to)?.focus();
        cx.notify();
    }

    /** Enter or space on a part @param {Context} cx */
    function pressPart(cx) {
        if (partHeld === 'good' || partHeld === 'bad') grade(partHeld, cx);
        else if (partHeld === 'whole') whole(!noteNow()?.isWhole, cx);
        else if (partHeld === 'join') join(cx);
        else if (partHeld === 'send') sendNow(cx);
        // the level is a pick, never a press: Enter steps it as → does
        else if (partHeld === 'level') levelArrow(1, cx);
    }

    /** @param {import('./note-states.js').Grade} g @param {Context} cx */
    const grade = (g, cx) =>
        mark((at) => deps.notes.graded(at.thread, at.id, g), cx);
    /** @param {boolean} isWhole @param {Context} cx */
    const whole = (isWhole, cx) =>
        mark((at) => deps.notes.wholeSet(at.thread, at.id, isWhole), cx);
    /** @param {import('./note-text.js').Level} level @param {Context} cx */
    const level = (level, cx) =>
        mark((at) => deps.notes.levelSet(at.thread, at.id, level), cx);

    /** an arrow on the level row lights the stop beside @param {1 | -1} step @param {Context} cx */
    function levelArrow(step, cx) {
        const note = noteNow();
        if (partHeld !== 'level' || !note || !isLevelShown(note)) return;
        level(levelStep(levelOf(note), step), cx);
    }

    /** the note in the box moved by itself: the box keeps the keyboard, whoever has the note by now @param {Context} cx */
    function noteChanged(cx) {
        const note = noteNow();
        if (!note || sending.has(note.id)) return cx.notify();
        if (box && box.value().trim() !== note.text.trim())
            box.set_value(note.text);
        cx.notify();
    }

    /** his typing: the note keeps it at once, a waiting note's row once his keys rest @param {string} text @param {Context} cx */
    function type(text, cx) {
        const note = noteNow();
        if (!open || !note || note.text === text) return;
        typing.changed(note.text, text, cx);
        // no word is taken that would go nowhere
        if (sending.has(note.id)) return box?.set_value(note.text);
        const at = open;
        if (isLocked(note)) {
            // the next word after a note the thread has is a new one's; a space alone waits for it
            const isNew = deps.notes.addAfter(at.thread, at.id, text);
            if (!isNew && text.trim() !== note.text.trim())
                box?.set_value(note.text);
            return cx.notify();
        }
        if (!said?.isKept) said = null;
        deps.notes.typed(at.thread, at.id, text);
        const serial = ++typed;
        if (note.state === 'waiting')
            cx.timer.after(retextWait(text), (later) => {
                if (serial !== typed) return;
                later.spawn(async (cx) => {
                    await deps.notes.write(at.thread, at.id);
                    cx.notify();
                });
            });
        cx.notify();
    }

    /** the box and its keys, made in the view's init @param {Context} cx */
    function start(cx) {
        const made = TextareaState.new({
            placeholder: 'A note on these words',
        });
        made.set_auto_grow(1, 6);
        made.on('change', (_event, cx) => type(made.value(), cx));
        made.on('focus', (_event, cx) => {
            isFocused = true;
            partHeld = null;
            typing.focused();
            deps.tab.held(MINI_STOP);
            cx.notify();
        });
        made.on('blur', (_event, cx) => {
            isFocused = false;
            isCmdDown = false;
            enter.blurred();
            deps.tab.left(MINI_STOP, (run) => cx.timer.after(0, run));
            cx.notify();
        });
        box = made;
        for (const part of PARTS) keys.set(part, cx.focus_handle());
        // init's own awaits may run under another mod's store
        cx.timer.after(0, async () => {
            const out = await exec('defaults', [
                'read',
                'com.apple.universalaccess',
                'reduceMotion',
            ]).catch(() => null);
            // no key is off
            isReduced = out?.code === 0 && out.stdout.trim() === '1';
        });
        // each before the text box's own (context `Input`), as the quill's; Shift+Enter is the box's line break
        cx.bind_keys([
            {
                action: ENTER,
                context: 'XChatQuillMini > Input',
                keystroke: 'enter',
            },
            {
                action: CMD_ENTER,
                context: 'XChatQuillMini > Input',
                keystroke: 'cmd-enter',
            },
            {
                action: ESCAPE,
                context: 'XChatQuillMini > Input',
                keystroke: 'escape',
            },
            {
                action: TAB,
                context: 'XChatQuillMini > Input',
                keystroke: 'tab',
            },
            {
                action: BACK,
                context: 'XChatQuillMini > Input',
                keystroke: 'shift-tab',
            },
            {
                action: PART_TAB,
                context: 'XChatQuillMiniPart',
                keystroke: 'tab',
            },
            {
                action: PART_BACK,
                context: 'XChatQuillMiniPart',
                keystroke: 'shift-tab',
            },
            {
                action: PART_PRESS,
                context: 'XChatQuillMiniPart',
                keystroke: 'enter',
            },
            {
                action: PART_PRESS,
                context: 'XChatQuillMiniPart',
                keystroke: 'space',
            },
            {
                action: LEVEL_BACK,
                context: 'XChatQuillMiniPart',
                keystroke: 'left',
            },
            {
                action: LEVEL_ON,
                context: 'XChatQuillMiniPart',
                keystroke: 'right',
            },
            {
                action: CMD_ENTER,
                context: 'XChatQuillMiniPart',
                keystroke: 'cmd-enter',
            },
            {
                action: ESCAPE,
                context: 'XChatQuillMiniPart',
                keystroke: 'escape',
            },
        ]);
    }

    /** @param {Theme} t */
    function view(t) {
        const live = open ? noteNow() : null;
        // a shut box is drawn as it goes, nothing on it pressable
        const ghost = live ? null : motion.ghost();
        const note = live ?? ghost?.note ?? null;
        if (!note || !box) return null;
        const room = deps.room();
        const width = Math.min(WIDTH, Math.max(0, room.width - 2 * GAP));
        const look = motion.look();
        const place = miniPlace(
            live ? (open?.at ?? null) : (ghost?.at ?? null),
            { h: room.height, w: room.width },
            { h: height, w: width },
        );
        const isWaiting = note.state === 'waiting';
        const isTaken = note.state === 'joined' || note.state === 'taken';
        const canJoin =
            Boolean(live) &&
            !sending.has(note.id) &&
            (isWaiting || (!isLocked(note) && !isEmpty(note)));
        const canSend = Boolean(live) && !isClosed(note) && !isEmpty(note);
        /** @param {Part} part */
        const partKeys = (part) => (live ? (keys.get(part) ?? null) : null);
        /** @param {Part} part */
        const isPartFocused = (part) => Boolean(live) && partHeld === part;
        return (
            v_flex()
                .id('chat-quill-mini')
                .absolute()
                .left(place.x)
                .top(place.y + look.lift)
                .opacity(look.opacity)
                .when(!isReduced, (el) => el.transition('opacity', MOTION))
                // only its lift moves: a new place while it stands, a line he typed, lands at once
                .when(!isReduced && motion.isMoving(), (el) =>
                    el.transition('top', MOTION),
                )
                .when(!live, (el) => el.h(ghost?.height ?? height))
                .w(width)
                .px(12)
                .py(10)
                .gap(8)
                .rounded(12)
                .bg(t.popover)
                .border(1)
                .border_color(focusBorder(isFocused, t, t.border))
                .shadow_lg()
                .cursor_default()
                .when(Boolean(live), (el) =>
                    el
                        .key_context('XChatQuillMini')
                        .on_size_change((size, cx) => {
                            // herdr's sizes are window px, the box's place is not
                            const drawn =
                                size.height / (Number(settings().zoom) || 1);
                            if (Math.abs(drawn - height) < 1) return;
                            height = drawn;
                            cx.notify();
                        })
                        // a press on the box is the box's, never the list's under it; it keeps the keyboard in its field,
                        // or a click inside left it unfocused and a second gave it none (dima, 26 Nov 15:51, FRM-585:W74)
                        .on_mouse_down('left', (_e, cx) => {
                            cx.stop_propagation();
                            if (!isFocused && note && !isClosed(note))
                                box?.focus();
                        })
                        .on_mouse_down('right', (_e, cx) =>
                            cx.stop_propagation(),
                        )
                        // herdr follows a link under the box on a mouse-up
                        .on_mouse_up('left', (_e, cx) => {
                            cx.stop_propagation();
                            if (!isFocused && note && !isClosed(note))
                                box?.focus();
                        })
                        .on_mouse_up('right', (_e, cx) => cx.stop_propagation())
                        .on_mouse_down_out((e, cx) => {
                            shut =
                                open && e?.button === 'left'
                                    ? { at: e.position, id: open.id }
                                    : null;
                            close(cx);
                        })
                        .on_action(ENTER, (_e, cx) => {
                            if (enter.pressed() === 'act') join(cx);
                        })
                        .on_action(CMD_ENTER, (_e, cx) => {
                            isCmdDown = true;
                            if (cmdEnter.pressed(Date.now()) === 'act')
                                sendNow(cx);
                        })
                        .on_action(ESCAPE, (_e, cx) => deps.pressEscape(cx))
                        .on_action(TAB, (_e, cx) => tabFrom('text', false, cx))
                        .on_action(BACK, (_e, cx) => tabFrom('text', true, cx))
                        .on_action(PART_TAB, (_e, cx) =>
                            tabFrom(partHeld ?? 'text', false, cx),
                        )
                        .on_action(PART_BACK, (_e, cx) =>
                            tabFrom(partHeld ?? 'text', true, cx),
                        )
                        .on_action(PART_PRESS, (_e, cx) => {
                            if (partPress.pressed() === 'act') pressPart(cx);
                        })
                        .on_action(LEVEL_BACK, (_e, cx) => levelArrow(-1, cx))
                        .on_action(LEVEL_ON, (_e, cx) => levelArrow(1, cx))
                        .on_key_up((e) => {
                            if (e.key === 'enter') enter.released();
                            if (e.key === 'enter' || e.key === 'space')
                                partPress.released();
                        })
                        .on_modifiers_changed((e) => {
                            typing.modifiers(e.modifiers);
                            if (e.modifiers.platform) return;
                            isCmdDown = false;
                            enter.modifiersReleased();
                        }),
                )
                .child(
                    h_flex()
                        .gap(8)
                        .text_size(12)
                        .text_color(t.muted)
                        .child(
                            div()
                                .flex_1()
                                .min_w(0)
                                .truncate()
                                .child(
                                    `"${quoteOf(note.passage.parts.map((p) => p.words))}"`,
                                ),
                        )
                        .child(div().flex_none().child(deps.threadName())),
                )
                .child(
                    !live ||
                        (isLocked(note) && !sending.has(note.id) && !isFocused)
                        ? div().child(note.text)
                        : Textarea.new(box),
                )
                // one row: the grade's parts on the left, where the note stands, join and send on the right (dima, 18:04)
                .child(
                    h_flex()
                        .gap(6)
                        .items_center()
                        .children(
                            gradeParts(t, {
                                isFocused: isPartFocused,
                                isLocked: !live || isClosed(note),
                                keysOf: partKeys,
                                note,
                                onGrade: (g, cx) => {
                                    grade(g, cx);
                                    backToText(cx);
                                },
                                onWhole: (isWhole, cx) => {
                                    whole(isWhole, cx);
                                    backToText(cx);
                                },
                            }),
                        )
                        .child(
                            div()
                                .flex_1()
                                .min_w(0)
                                .truncate()
                                .text_size(12)
                                .text_color(t.muted)
                                .child(wordWithCaps(t, wordNow(note))),
                        )
                        // as orbit's tick: 🛎️, 💨 while its thread is in a turn, 🍕 while it waits and a press takes it back, 😋 still once the thread has it
                        .child(
                            withKeys(
                                pressButton(t, {
                                    id: 'chat-mini-join',
                                    isFocused: isPartFocused('join'),
                                    isLocked: !canJoin,
                                    label: PITCH[
                                        isWaiting
                                            ? 'pitch'
                                            : isTaken
                                              ? 'catch'
                                              : // a draft's bell tells its thread's turn, as the quill's (FRM-758:W23)
                                                note.state === 'draft' &&
                                                  !deps.isIdle()
                                                ? 'midturn'
                                                : 'ready'
                                    ].emoji,
                                    name: isWaiting ? 'take it back' : 'join',
                                    onClick: join,
                                    variant: 'primary',
                                }),
                                partKeys('join'),
                            ),
                        )
                        .child(
                            withKeys(
                                pressButton(t, {
                                    id: 'chat-mini-send',
                                    isFocused: isPartFocused('send'),
                                    isLocked: !canSend,
                                    label:
                                        note.state === 'sent'
                                            ? PITCH.catch.emoji
                                            : 'send now',
                                    name: 'send now',
                                    onClick: sendNow,
                                }),
                                partKeys('send'),
                            ),
                        ),
                )
                // a 👎🏼's level, under its row: one Tab stop after the thumb (FRM-722)
                .when(isLevelShown(note), (el) =>
                    el.child(
                        levelRow(t, {
                            isFocused: isPartFocused('level'),
                            isLocked: !live || isClosed(note),
                            keys: partKeys('level'),
                            note,
                            onLevel: (l, cx) => {
                                level(l, cx);
                                backToText(cx);
                            },
                        }),
                    ),
                )
        );
    }

    return {
        close,
        /** the Tab loop's turn: shift-Tab lands on the row's last part, Tab on the text @param {boolean} [isBack] */
        focus(isBack = false) {
            const note = noteNow();
            const last = keys.get('send');
            if (isBack && note && !isClosed(note) && last) {
                partHeld = 'send';
                return last.focus();
            }
            box?.focus();
        },
        isOpen: () => open !== null,
        /** reduce motion is on in macOS, as read at start */
        isReduced: () => isReduced,
        movedOn,
        noteChanged,
        openNote,
        /** shut with its thread, at once */
        reset() {
            motion.cut();
            return drop();
        },
        show,
        /**
         * the note whose box this very press shut, so its click on the note's words leaves it shut (FRM-723:W15); asked
         * once a press @param {Point} at the press's place in the window @returns {string | null}
         */
        shutBy(at) {
            const last = shut;
            shut = null;
            return last && last.at.x === at.x && last.at.y === at.y
                ? last.id
                : null;
        },
        start,
        toggle,
        view,
    };
}
