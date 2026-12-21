// the send path: a click or Enter marks the quill's words to join the thread's turn (the magic send), a hold or
// cmd+Enter pushes them now; the hold's fill, the marks against the thread's state, a send that did not go coming
// back. the rules live in magic.js, joins.js and send.js, the hold and the sending in
// _shared/pitcher.js and pitcher-send.js

import { hc, home } from 'herdr';

import { withPaths } from './attach.js';
import { joinIo, newId } from './join-io.js';
import { JOINED_SHOWN_MS, JOINS_DIR, JOIN_TAKE_MS } from './joins.js';
import { createMagic, retextWait } from './magic.js';
import { createHold } from './pitcher.js';
import { createDeliver } from './pitcher-send.js';
import {
    clearKeys,
    isVimNormal,
    promptLeft,
    pulledBack,
    unwrapPastes,
} from './queued.js';
import { sendBlocked } from './send.js';
import { hasLandedSince } from './send-landed.js';
import { sidOf } from './thread.js';
import { createTurns } from './ticks-file.js';
import { takeTurn } from './typing-into.js';

/** @typedef {import('./chat-types.js').Context} Context */

const NOT_IN_HERDR = 'this thread does not run in herdr: nothing was sent';
const PUSH_HOLDS =
    'Not sent: a push from orbit is still typing into this thread';

/**
 * @param {{
 *   shownFile: () => string | null,
 *   shownAddress: () => string | null,
 *   quillBox: () => import('gpui-base').TextareaState | null,
 *   quills: ReturnType<typeof import('./quill.js').createQuills>,
 *   attachments: ReturnType<typeof import('./attachments.js').createAttachments>,
 *   pushed: (text: string, at: number) => void,
 *   say: (note: string | null, cx: Context) => void,
 *   typingInto: import('./typing-into.js').TypingInto,
 *   sendingInto: import('./typing-into.js').TypingInto,
 *   isPushedInto?: (address: string) => boolean,
 *   popped: () => string[],
 *   resetPopped: () => void,
 *   editorMode: () => unknown,
 *   notePulled: (file: string, words: string) => boolean,
 *   sending: (cx: Context) => void,
 * }} deps the shown thread's transcript and terminal, the quill's box, every thread's quill and its waiting files,
 *   the row model told of a slash command it will see queued, the note under the quill, and the threads a send or a
 *   pick types into now (one owner: the chat), whether the shown thread is in a turn, and whether a message pulled out of
 *   its queue was a note, his draft again, and the list told of his send (it lets go a hold over his press)
 */
export function createSendPath({
    shownFile,
    shownAddress,
    quillBox,
    quills,
    attachments,
    pushed,
    say,
    typingInto,
    sendingInto,
    isPushedInto = () => false,
    popped,
    resetPopped,
    editorMode,
    notePulled,
    sending,
}) {
    /** the marks of the magic send: words waiting in the quill to join a turn */
    const magic = createMagic({
        dir: `${home()}/${JOINS_DIR}`,
        io: joinIo,
        newId,
        quills,
    });
    /** what the shown thread's state lists of its joins; null: joins are off for it @type {import('./magic.js').Joins | null} */
    let joins = null;
    /** a press on send under way */
    const hold = createHold();
    const deliver = createDeliver({
        hasLanded: hasLandedSince,
        sleep: joinIo.sleep,
    });
    /** his words on their way now, each send its own entry @type {Set<{ address: string }>} */
    const onWay = new Set();
    /** each terminal's sends, a note's too, one at a time in his order @type {Map<string, ReturnType<typeof createTurns>>} */
    const sends = new Map();
    let lastKeyAt = 0;

    /**
     * one message to the thread, after a push of orbit's that is typing there and before the next one
     * @param {string} address @param {string} message @param {string | null} file
     * @returns {Promise<string | null>} why it did not go
     */
    function sendInTurn(address, message, file) {
        const inTurn = sends.get(address) ?? createTurns();
        sends.set(address, inTurn);
        // a throw is answered here: a turn runs one a second time, and his words would go twice
        return inTurn(async () => {
            const isTaken = await takeTurn({
                isBusy: () => isPushedInto(address),
                sleep: joinIo.sleep,
                take: () => sendingInto.add(address),
            });
            if (!isTaken) return PUSH_HOLDS;
            try {
                return await deliver(address, message, file);
            } catch (error) {
                return `Not sent: ${String(error)}`;
            } finally {
                sendingInto.delete(address);
            }
        });
    }

    /** the mark of the shown thread against its state: taken by a turn, or by none in a minute @param {Context} cx */
    function settle(cx) {
        const file = shownFile();
        if (!file) return;
        showSettled(magic.settle(file, joins), cx);
    }

    /**
     * a settled mark on screen: the quill already keeps only what he typed after the taken words; the taken mark
     * shows for a moment
     * @param {import('./magic.js').Settled | null} settled
     * @param {Context} cx
     */
    function showSettled(settled, cx) {
        const file = shownFile();
        if (!settled || !file) return;
        say(settled.note, cx);
        // the files its row carried went with the words
        for (const path of settled.files ?? []) attachments.remove(file, path);
        // the taken mark shows for a moment, then the button rests
        if (!settled.note)
            cx.timer.after(JOINED_SHOWN_MS, (later) => {
                magic.forget(file, settled.id);
                later.notify();
            });
        cx.notify();
    }

    /**
     * a click on send, or Enter: the quill's words are marked to join the thread's turn, or the mark is taken off; a
     * thread that takes no joins, or a slash command, gets them as a plain send
     * @param {import('gpui-base').TextareaState} box
     * @param {Context} cx
     */
    function click(box, cx) {
        const file = shownFile();
        const text = box.value().trim();
        if (!file) return;
        const files = waitingPaths(file);
        if (!text && !files.length) return;
        if (!shownAddress()) return say(NOT_IN_HERDR, cx);
        const answer = magic.click(file, sidOf(file), text, joins, files);
        cx.notify();
        cx.spawn(async (cx) => {
            const { act, note } = await answer;
            if (shownFile() !== file) return;
            if (act === 'push') return send(text, note, cx);
            // a mark no turn takes in a minute comes off by itself
            if (act === 'marked') {
                sending(cx);
                cx.timer.after(JOIN_TAKE_MS + 500, (later) => settle(later));
            }
            say(note, cx);
        });
    }

    /**
     * a hold on send, or cmd+Enter: the quill's words go now and a turn starts; words marked to join leave the join
     * file first, so they never go twice
     * @param {import('gpui-base').TextareaState} box
     * @param {Context} cx
     * @param {string | null} [note] why it went as a push
     */
    function push(box, cx, note = null) {
        const file = shownFile();
        const text = box.value().trim();
        if (!file || (!text && !attachments.of(file).length)) return;
        if (!shownAddress()) return say(NOT_IN_HERDR, cx);
        cx.spawn(async (cx) => {
            // checked right before the mark comes off, so a refused push keeps his words marked
            const address = shownAddress();
            const blocked = address && sendBlocked(address, typingInto);
            if (blocked) return say(blocked, cx);
            const why = await magic.release(file, joins);
            if (shownFile() !== file) return;
            if (why) return say(why, cx);
            // the words go as the quill holds them once the row is out: an edit he made meanwhile is what he sends,
            // and the quill empties, never keeping words that already went
            send(box.value().trim() || text, note, cx);
        });
    }

    /**
     * a note of the thread shown goes now, alone: the quill's words and its files stay
     * @param {ReturnType<typeof import('./notes.js').createNotes>} notes @param {string} id @param {number} back
     * @param {Context} cx
     * @returns {Promise<string | null>} why it did not go
     */
    async function sendNote(notes, id, back, cx) {
        const address = shownAddress();
        const file = shownFile();
        if (!address || !file) return NOT_IN_HERDR;
        const blocked = sendBlocked(address, typingInto);
        if (blocked) return blocked;
        sending(cx);
        const out = await notes.release(file, id, back);
        if ('reason' in out) return out.reason;
        const reason = await sendInTurn(address, out.line, file);
        if (reason) notes.returned(file, id, reason);
        else notes.landed(file, id);
        return reason;
    }

    /**
     * the words leave the quill for the thread shown, as its Claude's next prompt, or wait in its queue while it
     * works. a message that did not go comes back to the quill
     * @param {string} text
     * @param {string | null} note why it went this way
     * @param {Context} cx
     */
    function send(text, note, cx) {
        const address = shownAddress();
        const file = shownFile();
        if (!address) return;
        const blocked = sendBlocked(address, typingInto);
        if (blocked) return say(blocked, cx);
        // what he typed while a mark was taken back stays: only the words sent leave
        quills.apply(file, { said: text, type: 'sent' });
        // the files waiting go after the words, each path on its line as a terminal drop types it (FRM-613)
        const files = file ? attachments.take(file) : [];
        const message = withPaths(text, files);
        // Claude Code queues a slash command with no text: the model takes its words from here to draw it waiting
        if (message.startsWith('/')) pushed(message, Date.now());
        say(note, cx);
        sending(cx);
        const going = { address };
        onWay.add(going);
        cx.spawn(async (cx) => {
            const reason = await sendInTurn(address, message, file);
            onWay.delete(going);
            cx.notify();
            if (!reason) return;
            // his words come back before what he typed since, and his files with them, never lost, on screen or not
            quills.apply(file, { said: text, type: 'returned' });
            if (file && files.length) attachments.add(file, files);
            if (shownFile() !== file) return;
            say(reason, cx);
        });
    }

    /**
     * the × on a waiting message (FRM-563 b+c, the old chatter's pull, 507b178f): ↑ in Claude Code's empty prompt
     * pulls every queued message of his into its input; the chat empties that input, puts the crossed one back in his
     * quill and sends the others again in their order. offered only while its screen says ↑ edits the queue
     * @param {string} queued the crossed message as Claude Code queued it @param {Context} cx
     * @param {() => void} done told once it is over, taken back or not
     */
    function unsend(queued, cx, done) {
        const address = shownAddress();
        const file = shownFile();
        if (
            !address ||
            !file ||
            typingInto.has(address) ||
            isPushedInto(address)
        ) {
            done();
            return say(
                address && file
                    ? 'not taken back: herdr is typing into this thread'
                    : 'not taken back: this thread does not run in herdr',
                cx,
            );
        }
        typingInto.add(address);
        cx.spawn(async (cx) => {
            try {
                const screen = (await hc(['read', address, '--lines', '40']))
                    .stdout;
                if (!/up to edit queued messages/i.test(screen))
                    return say('it joined the turn first', cx);
                resetPopped();
                await hc(['keys', address, 'up']);
                // ↑ pulls every message of his: the records are in once two reads 100 ms apart agree, 2.5 s at most
                let seen = 0;
                for (let i = 0, still = 0; i < 25 && still < 2; i++) {
                    await cx.sleep(100);
                    const n = popped().length;
                    still = n && n === seen ? still + 1 : 0;
                    seen = n;
                }
                const pulled = [...popped()];
                const isNormal = isVimNormal(screen, editorMode());
                if (!pulled.length) {
                    // the turn ended before ↑: it recalled his last prompt into the empty input, which goes again
                    const now = await hc(['read', address, '--lines', '40']);
                    const recalled =
                        now.code === 0 ? promptLeft(now.stdout) : '';
                    if (recalled)
                        await hc([
                            'keys',
                            address,
                            ...clearKeys([recalled], isNormal),
                        ]);
                    return say('it joined the turn first', cx);
                }
                await hc(['keys', address, ...clearKeys(pulled, isNormal)]);
                /** his words back in the quill, the caret waiting there (his 20:35 ask) @param {string[]} texts */
                const toQuill = (texts) => {
                    quills.apply(file, {
                        said: texts.join('\n\n'),
                        type: 'returned',
                    });
                    if (shownFile() === file) quillBox()?.focus();
                };
                /** pulled out for good: a note's words are its draft again, the others the quill's @param {string[]} texts */
                const handBack = (texts) => {
                    const words = texts.filter((t) => !notePulled(file, t));
                    if (words.length) toQuill(words);
                    const notes = texts.length - words.length;
                    return [
                        words.length && `${words.length} in your quill`,
                        notes &&
                            `${notes} back in ${notes === 1 ? 'its note' : 'their notes'}`,
                    ]
                        .filter(Boolean)
                        .join(', ');
                };
                // a send into a prompt that still holds text glues onto it (94bd977c's «plumm»): then all come back
                await cx.sleep(400);
                const after = await hc(['read', address, '--lines', '40']);
                const left = after.code === 0 ? promptLeft(after.stdout) : null;
                if (left !== '') {
                    const back = handBack(pulled.map(unwrapPastes));
                    return say(
                        left
                            ? `Claude's box kept «${left.slice(0, 40)}»: ${back}`
                            : `Couldn't read Claude's box: ${back}`,
                        cx,
                    );
                }
                const { rest, words } = pulledBack(pulled, queued);
                const isNote = words !== null && notePulled(file, words);
                if (words && !isNote) toQuill([words]);
                for (const [n, text] of rest.entries()) {
                    let isHeld = false;
                    const reason = await deliver(address, text, file, () => {
                        isHeld = true;
                    });
                    // a re-send that failed is never lost: it and the ones after it come to the quill
                    if (reason)
                        return say(
                            `not sent again: ${handBack(rest.slice(n))}`,
                            cx,
                        );
                    // a dialog held that one ~40 s: the rest come to the quill now, never each held the same
                    if (isHeld && n < rest.length - 1)
                        return say(
                            `A dialog held the thread: ${handBack(rest.slice(n + 1))}`,
                            cx,
                        );
                }
                const none = words ? null : 'it joined the turn first';
                say(isNote ? 'back in its note' : none, cx);
            } catch (error) {
                say(`not taken back: ${String(error)}`, cx);
            } finally {
                done();
                typingInto.delete(address);
                cx.notify();
            }
        });
    }

    /** @param {string} file @returns {string[]} */
    function waitingPaths(file) {
        return attachments.of(file).map((w) => w.path);
    }

    /**
     * a file came or went under a mark: its join row carries the files waiting now, or the mark comes off when nothing
     * is left to send
     * @param {string} file @param {Context} cx
     */
    function filesUnderMark(file, cx) {
        const mark = magic.markOf(file);
        if (mark?.state !== 'pending') return;
        cx.spawn(async (cx) => {
            const isChanged = await magic.typed(
                file,
                quillBox()?.value().trim() ?? mark.said,
                joins,
                waitingPaths(file),
            );
            if (isChanged) cx.notify();
        });
    }

    /**
     * he typed under a mark: once his keys rest, the join row carries the quill's words; an emptied quill unmarks
     * @param {import('gpui-base').TextareaState} box
     * @param {Context} cx
     */
    function typedUnderMark(box, cx) {
        const file = shownFile();
        if (magic.markOf(file)?.state !== 'pending' || !file) return;
        const at = Date.now();
        lastKeyAt = at;
        const text = box.value().trim();
        if (!retextWait(text)) {
            // the mark drops before the take-back's write, so 🍕 goes in this draw
            cx.spawn(async (cx) => {
                const isChanged = await magic.typed(
                    file,
                    '',
                    joins,
                    waitingPaths(file),
                );
                if (isChanged) cx.notify();
            });
            cx.notify();
            return;
        }
        cx.timer.after(retextWait(text), (later) => {
            if (lastKeyAt !== at || shownFile() !== file) return;
            later.spawn(async (cx) => {
                const isChanged = await magic.typed(
                    file,
                    box.value().trim(),
                    joins,
                    waitingPaths(file),
                );
                if (isChanged) cx.notify();
            });
        });
    }

    /**
     * a press on send starts the hold: a release before its delay is a click, a hold to its end pushes
     * @param {import('gpui-base').TextareaState} box
     * @param {Context} cx
     * @param {import('./pitcher.js').Hold['by']} [by]
     */
    function press(box, cx, by = 'pointer') {
        // an empty quill has nothing to send: no hold, no disc
        const file = shownFile();
        if (!file || (!box.value().trim() && !waitingPaths(file).length))
            return;
        hold.press(
            { join: (cx) => click(box, cx), push: (cx) => push(box, cx) },
            cx,
            by,
        );
    }

    return {
        /** his settings rows the hold reads @param {Record<string, unknown>} values */
        applySettings(values) {
            hold.setTiming({
                delay: Number(values['chatter.send.holdDelay']),
                push: Number(values['chatter.send.holdPush']),
            });
        },
        click,
        filesUnderMark,
        hold,
        /** words of his are on their way to the shown thread */
        isPushing: () =>
            [...onWay].some((going) => going.address === shownAddress()),
        /** what the shown thread's state lists of its joins */
        joins: () => joins,
        magic,
        press,
        push,
        sendNote,
        settle,
        showSettled,
        /** the shown thread's joins, as its state lists them; null: joins are off for it @param {import('./magic.js').Joins | null} next */
        takeJoins(next) {
            joins = next;
        },
        typedUnderMark,
        unsend,
        waitingPaths,
    };
}
