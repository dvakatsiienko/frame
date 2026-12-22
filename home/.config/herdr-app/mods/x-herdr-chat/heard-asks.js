// what other mods ask of the chat, each heard once: the quill, the effort picker, find, Esc, F6, a picture to show, files
// dropped; and where the keyboard goes as a thread opens or the Tab loop comes round
import { layout, setShared, shared } from 'herdr';

import {
    CHAT_DROP,
    CHAT_SHOWN,
    CHAT_VIEW,
    chatDropOf,
    chatViewOf,
} from './chat-asks.js';
import { createAsks } from './key-asks.js';
import { MINI_STOP } from './quill-mini.js';
import { isThreadOpened, openingKeys } from './shown.js';
import { TAB_HELD, loopOf } from './tab-loop.js';

/** @typedef {import('./chat-asks.js').ChatShown} ChatShown */
/** @typedef {import('./chat-types.js').Context} Context */

// the time of a click on a note's words, in this window's shared store
const NOTE_CLICK = 'chat.note-click';

/**
 * @typedef {object} HeardAsksDeps
 * @property {ReturnType<typeof import('./blocked-panel.js').createBlockedPanel>} blocked
 * @property {() => import('gpui-kit').FocusHandle | null} chatKeys the chat's own keyboard focus
 * @property {(cx: Context) => boolean} closeTop Esc: what is on top closes
 * @property {ReturnType<typeof import('./thread-feed.js').createThreadFeed>} feed
 * @property {ReturnType<typeof import('./find-bar.js').createFindBar>} findBar
 * @property {ReturnType<typeof import('./message-list.js').createMessageList>} list
 * @property {ReturnType<typeof import('./pickers.js').createPickers>} pickers
 * @property {ReturnType<typeof import('./react-picks.js').createReactPicks>} picks
 * @property {ReturnType<typeof import('./picture-viewer.js').createPictureViewer>} pictures
 * @property {ReturnType<typeof import('./quill-view.js').createQuill>} quill
 * @property {ReturnType<typeof import('./quill-mini.js').createQuillMini>} quillMini
 * @property {() => string | undefined} status the shown thread's status, as herdr reads it
 * @property {ReturnType<typeof import('./tab-loop.js').createTabMember>} tab
 */

/** @param {HeardAsksDeps} deps */
export function createHeardAsks(deps) {
    /** the presses other mods heard for the chat, each acted on once; an open viewer or a drop from before this load never comes again */
    const asks = createAsks({
        drop: chatDropOf(shared(CHAT_DROP))?.time,
        view: chatViewOf(shared(CHAT_VIEW))?.time,
    });
    /** what this chat last wrote in `chat.shown`, as json: its thread on screen and whether find is open @type {string} */
    let namedShown = '';
    /** the chat has drawn since this load */
    let isLoaded = false;
    /** the threads opened this load: an earlier one's landing is not the newest's */
    let openedCount = 0;
    /** the keyboard on its way to a thread he opened @type {import('./shown.js').OpeningKeys} */
    let keys = 'none';
    /** whether the chat was on screen at the last draw */
    let wasShown = false;
    /** the note whose words he clicked and where, until the chat opens it @type {{ id: string, at: { x: number, y: number } | null } | null} */
    let noteAsk = null;

    /** the thread shown has no quill drawn yet, or one about to go */
    const isOpening = () => deps.feed.isOpening() || !deps.feed.file();

    /** @param {Parameters<typeof openingKeys>[1]} event */
    function tellKeys(event) {
        const next = openingKeys(keys, event);
        keys = next.keys;
        if (deps.pictures.isOpen() || deps.pickers.isOpen()) return;
        if (next.focus === 'quill') deps.quill.focus();
        else if (next.focus === 'chat') deps.chatKeys()?.focus();
    }

    return {
        /**
         * one draw of the chat: every ask that came since is acted on once this draw is over
         * @param {Context} cx @param {{ address: string | null, isShown: boolean, isSwitched: boolean }} on the thread shown,
         *   whether the chat is on screen, and whether this draw switched the thread
         */
        hear(cx, { address, isShown, isSwitched }) {
            /** @type {ChatShown} */
            const named = isShown
                ? {
                      address,
                      isFindOpen: deps.findBar.find.state.isOpen,
                  }
                : { address: null, isFindOpen: false };
            const namedKey = JSON.stringify(named);
            if (namedKey !== namedShown) {
                namedShown = namedKey;
                cx.timer.after(0, () => setShared(CHAT_SHOWN, named));
            }
            // the keyboard comes to the quill when the chat comes on screen, on a thread switch and on ⌘K: a click on a tab
            // gives it to that tab's hidden terminal. ⌘⇧E opens the picker on the effort, a second press applies it. a press
            // the chat slept through is dropped, never acted on late
            const press = { isHere: isShown, now: Date.now() };
            const isQuillAsked = asks.heard(
                'quill',
                shared('chat.quill'),
                press,
            );
            const isEffortAsked = asks.heard(
                'effort',
                shared('chat.effort'),
                press,
            );
            const isFindAsked = asks.heard('find', shared('chat.find'), press);
            const isEscapeAsked = asks.heard(
                'escape',
                shared('chat.escape'),
                press,
            );
            // F6 is for the words he sees: one under Terminal view is over
            const annotateAsk = shared('chat.annotate');
            const isAnnotateAsked = asks.heard('annotate', annotateAsk, {
                isHere: isShown && wasShown,
                isOverElsewhere: true,
                now: press.now,
            });
            const heldStop = shared(TAB_HELD);
            const isHeldElsewhere =
                typeof heldStop === 'string' &&
                heldStop !== 'quill' &&
                heldStop !== MINI_STOP &&
                loopOf(shared, layout()).includes(heldStop);
            const isOpened = isThreadOpened({
                // a reload of the chat opens no thread: a steer box he types in keeps the keyboard
                isKept: !isLoaded && isHeldElsewhere,
                isShown,
                isSwitched,
                wasShown,
            });
            wasShown = isShown;
            isLoaded = true;
            // Esc pressed anywhere in the window closes what is on top (dima, 18:18)
            if (isEscapeAsked)
                cx.timer.after(0, (later) => deps.closeTop(later));
            // F6: the words that stood selected at its press, since a press in between lets them go
            if (isAnnotateAsked && !deps.pictures.isOpen())
                cx.timer.after(0, (later) =>
                    deps.quillMini.toggle(
                        () => deps.list.selectedAt(Number(annotateAsk)),
                        Number(annotateAsk),
                        later,
                    ),
                );
            // his pick in the reaction picker, acted on once
            deps.picks.heard(shared('chat.reactreq'), cx);
            // a click on a note's words: the box on that note, in a draw of the chat's own
            shared(NOTE_CLICK);
            const note = noteAsk;
            if (note) {
                noteAsk = null;
                cx.timer.after(0, (later) =>
                    deps.quillMini.openNote(note.id, note.at, later),
                );
            }
            // a click on an orbit preview brings the chat into view and asks its viewer here (FRM-676)
            const viewAsk = chatViewOf(shared(CHAT_VIEW));
            if (viewAsk && asks.heard('view', viewAsk.time, press)) {
                cx.timer.after(0, (later) =>
                    deps.pictures.show(
                        viewAsk.files,
                        viewAsk.at,
                        later,
                        viewAsk.isDesktop,
                    ),
                );
            }
            const dropAsk = chatDropOf(shared(CHAT_DROP));
            if (
                dropAsk &&
                asks.heard('drop', dropAsk.time, {
                    isHere: isShown && dropAsk.address === deps.feed.address(),
                    now: press.now,
                })
            ) {
                cx.timer.after(0, (later) =>
                    deps.quill.addFiles(dropAsk.paths, later),
                );
            }
            if (isFindAsked && !deps.pictures.isOpen())
                cx.timer.after(0, (later) => deps.findBar.open(later));
            // the quill is the chat's Tab stop while the chat shows, the quill-mini one more while open; the loop asks for one, or
            // a reload hands it back. a «you should know» note is no stop: a click folds it (dima, 8 Dec 14:54)
            // claude's ask over the quill is a stop before it: with the keyboard on the card a digit answers (FRM-591 F)
            const isAsking =
                deps.status() === 'blocked' && deps.blocked.isAsking();
            // the answered card is gone with the keyboard on it: the quill takes it back, so his next key lands somewhere
            if (deps.status() !== 'blocked' && deps.blocked.holdsKeys())
                cx.timer.after(0, () => deps.quill.focus());
            const stops = [
                ...(isAsking ? ['chat-ask'] : []),
                'quill',
                ...(deps.quillMini.isOpen() ? [MINI_STOP] : []),
            ];
            const tabbed = deps.tab.draw(isShown ? stops : [], (run) =>
                cx.timer.after(0, run),
            );
            const isTabbed = tabbed === 'quill';
            if (tabbed === 'chat-ask')
                cx.timer.after(0, (later) => deps.blocked.focus(later));
            if (tabbed === MINI_STOP)
                cx.timer.after(0, () =>
                    deps.quillMini.focus(deps.tab.cameBack()),
                );
            const isAsked =
                isTabbed || (isQuillAsked && !deps.pictures.isOpen());
            // a quill the next opening takes off the screen is no place for the keyboard
            if (isAsked && !isOpening())
                cx.timer.after(isTabbed ? 0 : 50, () => {
                    if (isTabbed || !deps.pickers.isOpen()) deps.quill.focus();
                });
            if (!isShown || !address) tellKeys({ type: 'left' });
            else if (isOpened || (isAsked && isOpening())) {
                tellKeys({ type: 'opened' });
                openedCount += 1;
                const opened = openedCount;
                // the viewer and the picker of the thread he left hold no keyboard here
                if (isSwitched)
                    cx.timer.after(0, (later) => {
                        deps.pictures.close();
                        deps.pickers.close();
                        later.notify();
                    });
                // past herdr's own focus, which a tab switch gives that tab's hidden terminal
                cx.timer.after(50, (later) => {
                    if (opened !== openedCount) return;
                    tellKeys({
                        isOpening: isOpening(),
                        type: 'landed',
                    });
                    later.notify();
                });
            } else if (keys === 'held')
                cx.timer.after(0, () =>
                    tellKeys({
                        isHere: Boolean(deps.chatKeys()?.is_focused()),
                        isOpening: isOpening(),
                        type: 'drawn',
                    }),
                );
            // the open viewer holds the keyboard: a click on the list or a later focus of the quill never keeps it, a click into another pane or mod does
            deps.pictures.keepKeys(cx, {
                inQuill: deps.quill.isFocused(),
                onList: Boolean(deps.chatKeys()?.is_focused()),
            });
            if (isEffortAsked)
                cx.timer.after(0, (later) => {
                    const wasShut = !deps.pickers.isOpen();
                    deps.pickers.applyEffort(later);
                    if (wasShut && deps.pickers.isOpen())
                        deps.pickers.readPermission(later);
                });
        },
        /** he clicked a note's words: the next draw opens its box @param {string} id @param {{ x: number, y: number } | null} at */
        noteClicked(id, at) {
            noteAsk = { at, id };
            setShared(NOTE_CLICK, Date.now());
        },
    };
}
