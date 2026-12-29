// the send path: a click or Enter marks the quill's words to join the thread's turn (the magic send), a hold or
// cmd+Enter pushes them now; the hold's fill, the marks against the thread's state, a send that did not go coming
// back. the rules live in magic.js, joins.js and send.js, the hold and the sending in
// _shared/pitcher.js and pitcher-send.js

import { hc, home } from 'herdr';

import { withPaths } from './attach.js';
import { joinIo, linesOfHis, newId } from './join-io.js';
import { createJoinRows, createKeyedTurns } from './join-rows.js';
import { JOIN_TAKE_MS, JOINED_FIRST, JOINED_SHOWN_MS } from './joins.js';
import { createKeptSends } from './kept-sends.js';
import { createMagic, retextWait } from './magic.js';
import { JOINS_OFF } from './notes.js';
import {
  createDeliver,
  createSender,
  endOf,
  linesSince,
} from './pitcher-send.js';
import { createHold } from './pitcher.js';
import {
  clearKeys,
  isVimNormal,
  poppedIn,
  promptLeft,
  unwrapPastes,
} from './queued.js';
import { createRested } from './rested.js';
import {
  createKeptFiles,
  createRowEnds,
  createTakenMarks,
} from './row-ends.js';
import { hasLandedSince } from './send-landed.js';
import { sendBlocked } from './send.js';
import { JOINS_DIR } from './shelf-paths.js';
import { sidOf } from './thread.js';
import { createWaitingWords } from './waiting-words.js';

/** @typedef {import('./chat-types.js').Context} Context */

const NOT_IN_HERDR = 'this thread does not run in herdr: nothing was sent';
const PUSH_HOLDS =
  'Not sent: a push from orbit is still typing into this thread';
const PICK_HOLDS = 'Not sent: a switch is still typing into this thread';
const RELOADED = 'the chat reloaded as it went: look before you send it again';
/**
 * whether this build of the chat still runs: a reloaded one's awaits go on until its next `cx` use, which throws. asked
 * right before a step that would type or keep his words behind the new build's back
 * @param {Pick<Context, 'notify'>} cx
 */
export function isLive(cx) {
  try {
    cx.notify();

    return true;
  } catch {
    return false;
  }
}
/** `cameOf` waits 10 s for a send's process to go, and herdr stops one at 30 s */
const RUNNING_READS = 6;
/** a join file another writer held is asked for again this much later */
const RETRY_MS = 5000;

/**
 * @param {{
 *   shownFile: () => string | null,
 *   shownAddress: () => string | null,
 *   fileNow: (file: string) => string,
 *   quillBox: () => import('gpui-base').TextareaState | null,
 *   quills: ReturnType<typeof import('./quill.js').createQuills>,
 *   attachments: ReturnType<typeof import('./attachments.js').createAttachments>,
 *   pushed: (text: string, at: number) => void,
 *   say: (note: string | null, cx: Context) => void,
 *   typingInto: import('./typing-into.js').TypingInto,
 *   sendingInto: import('./typing-into.js').TypingInto,
 *   typerOf: (address: string) => import('./typing-into.js').Typer | null,
 *   store: import('./kept-store.js').KeptStore,
 *   editorMode: () => unknown,
 *   notePulled: (file: string, words: string) => boolean,
 *   sending: (cx: Context) => void,
 *   picturesLeft: (cx: Context) => void,
 * }} deps the shown thread's transcript and terminal, the transcript that holds a conversation's quill now, the quill's box, every thread's quill and its waiting files,
 *   the row model told of a slash command it will see queued, the note under the quill, and the threads a send or a
 *   pick types into now (one owner: the chat), who types into a terminal across the mods, the mod's store, and whether a message pulled out of
 *   its queue was a note, his draft again, the list told of his send (it lets go a hold over his press), and the feed told that
 *   pictures left the quill for a bubble, which draws them once made
 */
export function createSendPath({
  shownFile,
  shownAddress,
  fileNow,
  quillBox,
  quills,
  attachments,
  pushed,
  say,
  typingInto,
  sendingInto,
  typerOf,
  store,
  editorMode,
  notePulled,
  sending,
  picturesLeft,
}) {
  /** the marks of the magic send: words waiting in the quill to join a turn */
  const magic = createMagic({
    dir: `${ home() }/${ JOINS_DIR }`,
    io:  joinIo,
    newId,
    quills,
  });
  /** what the shown thread's state lists of its joins; null: joins are off for it @type {import('./magic.js').Joins | null} */
  let joins = null;
  /** a press on send under way */
  const hold = createHold();
  const { cameOf, deliver } = createDeliver({
    hasLanded: hasLandedSince,
    sleep:     joinIo.sleep,
  });
  /** his words on their way now, each send its own entry @type {Set<{ address: string }>} */
  const onWay = new Set();
  const keptSends = createKeptSends(store, newId);
  const rested = createRested();
  const ends = createRowEnds(store);
  const takenMarks = createTakenMarks(store);
  const keptFiles = createKeptFiles(store);
  /** his words that left the quill for the chat, waiting there for a turn */
  const waitingWords = createWaitingWords({
    giveBack: (file, said, files) => takeKept(file, said, files, 'returned'),
    linesOfHis,
    newId,
    now:      joinIo.now,
    rows:     createJoinRows({ dir: `${ home() }/${ JOINS_DIR }`, io: joinIo }),
    store,
  });
  /** a thread's quill unloads one press at a time */
  const unloads = createKeyedTurns();

  /** one message to the thread, a note's too, after whoever types there now, a push of orbit's or a pick */
  const sendInTurn = createSender({
    deliver,
    refusal: (typer, hasWaited) =>
      hasWaited ? (typer === 'orbit' ? PUSH_HOLDS : PICK_HOLDS) : null,
    typerOf,
    typingInto: sendingInto,
  });
  /**
   * words and files into a quill, both in the store first: the files' own save lands later, and their record is gone by then
   * @param {string} file @param {string[]} said @param {string[]} files @param {'returned' | 'handedBack'} type
   * @returns {boolean} false: it could not keep the words, so it took none
   */
  function takeKept(file, said, files, type) {
    if (said.length && !quills.takeKept(file, said.join('\n\n'), type))
      return false;
    if (files.length) {
      keptFiles.add(file, files);
      addKept(file, files);
    }

    return true;
  }

  /** @param {string} file @param {string[]} files */
  function addKept(file, files) {
    attachments.add(file, files);
    attachments
      .saved()
      .then((isSaved) => isSaved && keptFiles.drop(file, files));
  }

  /** what is kept of words an ended thread handed back: unloaded into the chat, or marked in its quill @param {string} id @returns {import('./handed-back.js').HeldRow | null} */
  function heldRow(id) {
    const mark = magic.markById(id);
    const taken = mark ? null : takenMarks.of(id);
    if (taken)
      return {
        files:   taken.files ?? [],
        forget:  () => takenMarks.drop(id),
        said:    taken.said,
        wasRead: () => waitingWords.wasMarkHanded(taken),
      };

    return mark
      ? {
          files:  mark.files ?? [],
          forget: (to) => {
            const isMoved = to !== mark.thread;
            magic.handedBack(mark, isMoved);

            for (const path of isMoved ? (mark.files ?? []) : [])
              attachments.remove(mark.thread, path);
          },
          said:     mark.said,
          standsIn: mark.thread,
          wasRead:  async () => {
            const isRead = await waitingWords.wasMarkHanded(mark);
            if (isRead) {
              magic.handedBack(mark, true);

              for (const path of mark.files ?? [])
                attachments.remove(mark.thread, path);
            }

            return isRead;
          },
        }
      : waitingWords.heldRow(id);
  }

  /** the mark of the shown thread against its state: taken by a turn, or by none in a minute @param {Context} cx */
  function settle(cx) {
    const file = shownFile();
    if (!file) return;
    showSettled(magic.settle(file, joins), cx);
    cx.spawn(async (cx) => {
      const left = await magic.giveUp(file, joinsWhile(file, cx));
      if (isLive(cx)) showSettled(left, cx);
    });
    settleWaiting(file, cx);
  }

  /** the thread's joins for as long as it is shown and this build runs @param {string} file @param {Context} cx */
  const joinsWhile = (file, cx) => () =>
    isLive(cx) && shownFile() === file ? joins : undefined;

  /** @param {string} file the thread shown @param {Context} cx */
  function settleWaiting(file, cx) {
    cx.spawn(async (cx) => {
      const { isWaited, returned } = await waitingWords.settle(
        file,
        fileNow,
        joinsWhile(file, cx),
      );
      if (!isLive(cx)) return;
      if (isWaited) settleInAMinute(cx);
      if (returned) say('not taken, back in your quill', cx);
      cx.notify();
    });
  }

  /** @param {string} file @param {Parameters<typeof waitingWords.arrived>[1]} arrived @param {Context} cx */
  function waitingArrived(file, arrived, cx) {
    // asked again: the message may have been another one of the same words
    if (waitingWords.arrived(file, arrived)) settleInAMinute(cx);
  }

  /** a row the thread's state lists nowhere is asked about again once its minute is over @param {Context} cx */
  const settleInAMinute = (cx) =>
    cx.timer.after(JOIN_TAKE_MS + 500, (later) => settle(later));

  /**
   * the quill's words and files leave it at once and wait in the chat for the thread's next turn. the record is on disk
   * first; a write that fails brings them back. it never goes as a push
   * @param {import('gpui-base').TextareaState} box @param {Context} cx
   */
  function unload(box, cx) {
    const file = shownFile();
    if (!file || (!box.value().trim() && !waitingPaths(file).length)) return;
    if (!shownAddress()) return say(NOT_IN_HERDR, cx);
    const sid = sidOf(file);
    if (!sid || !joins) return say(JOINS_OFF, cx);
    cx.spawn((cx) =>
      unloads.run(file, async () => {
        // words marked 🍕 leave the join file first, so they never go twice
        if (magic.markOf(file)?.state === 'pending') {
          rested.drop(file);
          const why = await magic.release(file, joins);
          if (why) return shownFile() === file ? say(why, cx) : undefined;
        }
        if (!isLive(cx)) return;
        const isShown = () => shownFile() === fileNow(file);
        const said = (
          shownFile() === file ? box.value() : quills.get(file).text
        ).trim();
        const files = waitingPaths(file);
        if (!said && !files.length) return;
        const id = waitingWords.keep({ file, files, said, sid });
        if (!id)
          return isShown() ? say('not kept, still in the box', cx) : undefined;
        quills.apply(file, { said, type: 'sent' });
        if (attachments.take(file).length) picturesLeft(cx);
        if (isShown()) {
          say(null, cx);
          sending(cx);
        }
        cx.notify();
        await writeWaiting(id, file, cx);
      }),
    );
  }

  /** @param {string} id @param {string} file @param {Context} cx @param {boolean} [isRetry] */
  async function writeWaiting(id, file, cx, isRetry = false) {
    const answer = await waitingWords.put(id, {
      fileNow: () => fileNow(file),
      isLive:  () => isLive(cx),
      isRetry,
    });
    if (!isLive(cx)) return;
    if (answer === 'in') settleInAMinute(cx);
    else if (answer === 'held')
      cx.timer.after(RETRY_MS, (later) =>
        later.spawn((cx) => writeWaiting(id, file, cx, true)),
      );
    else if (shownFile() === fileNow(file))
      say('not joined, back in your quill', cx);
    cx.notify();
  }

  /** ↩️ on words that wait in the chat @param {string} id @param {Context} cx @param {() => void} done told once it is over, taken back or not */
  function takeBackWaiting(id, cx, done) {
    const file = shownFile();
    cx.spawn(async (cx) => {
      const why = await waitingWords.takeBack(
        id,
        fileNow,
        () => (shownFile() === file ? joins : undefined),
        () => isLive(cx),
      );
      if (!isLive(cx)) return;
      done();
      cx.notify();
      if (shownFile() !== file) return;
      say(why, cx);
      if (!why) quillBox()?.focus();
      cx.notify();
    });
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
    // its thread may end before the turn does, and hand the row back
    if (settled.taken) takenMarks.add(settled.taken);
    else ends.add([ settled.id ]);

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
    const address = shownAddress();
    if (!address) return say(NOT_IN_HERDR, cx);
    const answer = magic.click(file, sidOf(file), text, joins, files);
    cx.notify();
    cx.spawn(async (cx) => {
      const { act, note } = await answer;
      // bound to the thread he pressed in: he may be reading another by now
      if (act === 'push') return send(text, note, { address, file }, cx);
      if (shownFile() !== file) return;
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
    const address = shownAddress();
    if (!address) return say(NOT_IN_HERDR, cx);
    cx.spawn(async (cx) => {
      // checked right before the mark comes off, so a refused push keeps his words marked
      const blocked = sendBlocked(typerOf(address));
      if (blocked) return say(blocked, cx);
      const why = await magic.release(file, joins);
      const isShown = shownFile() === file;
      if (why) return isShown ? say(why, cx) : undefined;
      // the words go as the quill holds them once the row is out: an edit he made meanwhile is what he sends,
      // and the quill empties, never keeping words that already went. he may be in another thread by now: the
      // push stays with the one he pressed in
      const now = isShown ? box.value() : quills.get(file).text;
      send(now.trim() || text, note, { address, file }, cx);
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
    const blocked = sendBlocked(typerOf(address));
    if (blocked) return blocked;
    sending(cx);
    const out = await notes.release(file, id, back);
    if ('reason' in out) return out.reason;
    if (!isLive(cx)) return null;
    // no words for the quill: a note comes back as its own draft, by notes.js
    const sent = keptSends.add({
      address,
      file,
      files:   [],
      message: out.line,
      said:    '',
    });
    const reason = await sendInTurn(address, out.line, file, {
      isWanted: () => keptSends.isOwn(sent),
      sleep:    joinIo.sleep,
    });
    // a reload made it his draft again, or finds it sent
    if (!keptSends.isOwn(sent)) return null;
    keptSends.done(sent);
    if (reason) notes.returned(file, id, reason);
    else notes.landed(file, id);

    return reason;
  }

  /**
   * the words leave a thread's quill as its Claude's next prompt, or wait in its queue while it works. a message that
   * did not go comes back to the quill
   * @param {string} text
   * @param {string | null} note why it went this way
   * @param {{ address: string, file: string }} to the thread he pressed in
   * @param {Context} cx
   */
  function send(text, note, { address, file }, cx) {
    // his draft still holds the words, and the new build draws it
    if (!isLive(cx)) return;
    // a /clear on its way before this one moves the thread, and his quill with it
    const isShown = () => shownFile() === fileNow(file);
    const blocked = sendBlocked(typerOf(address));
    if (blocked) return isShown() ? say(blocked, cx) : undefined;
    // what he typed while a mark was taken back stays: only the words sent leave
    quills.apply(file, { said: text, type: 'sent' });
    // the files waiting go after the words, each path on its line as a terminal drop types it (FRM-613)
    const files = attachments.take(file);
    const message = withPaths(text, files);
    const id = keptSends.add({ address, file, files, message, said: text });
    // Claude Code queues a slash command with no text: the model takes its words from here to draw it waiting
    if (message.startsWith('/') && isShown()) pushed(message, Date.now());
    if (isShown()) {
      say(note, cx);
      sending(cx);
    }
    const going = { address };
    onWay.add(going);
    cx.spawn(async (cx) => {
      const reason = await sendInTurn(address, message, file, {
        isWanted: () => keptSends.isOwn(id),
        sleep:    joinIo.sleep,
        started:  (start) => keptSends.started(id, start),
      });
      onWay.delete(going);
      cx.notify();
      if (!keptSends.isOwn(id)) return;
      // his words come back before what he typed since, and his files with them, never lost, on screen or not
      if (reason) {
        quills.apply(fileNow(file), { said: text, type: 'returned' });
        if (files.length) attachments.add(fileNow(file), files);
      }
      keptSends.done(id);
      if (reason && isShown()) say(reason, cx);
    });
  }

  /**
   * messages that did not go are his again: a note's words its draft, the others the quill's
   * @param {string | null} file @param {string[]} texts
   */
  function giveBack(file, texts) {
    const words = texts.filter((t) => !file || !notePulled(file, t));
    if (words.length)
      quills.apply(file && fileNow(file), {
        said: words.join('\n\n'),
        type: 'returned',
      });

    return { notes: texts.length - words.length, words: words.length };
  }

  /**
   * the sends a reload cut off: one its thread took is over, any other comes back to that thread's quill, never sent
   * again by itself
   * @param {Context} cx
   */
  function restore(cx) {
    for (const { file, files } of keptFiles.all()) addKept(file, files);

    for (const { file, id } of waitingWords.unwritten())
      cx.spawn((cx) => writeWaiting(id, file, cx, true));
    const claimed = keptSends.claim();

    for (const send of claimed)
      if (send.pull) cx.spawn((cx) => endPull(send, cx));
    const sends = claimed.filter((send) => !send.pull);

    for (const file of new Set(sends.map((send) => send.file)))
      cx.spawn(async (cx) => {
        const own = sends.filter((send) => send.file === file);
        const isLanded = await Promise.all(
          own.map((send) => hasLandedAfter(send)),
        );
        // one a second reload took over meanwhile is that build's
        const mine = own.filter(({ id }) => keptSends.isOwn(id));
        const lost = mine.filter((s) => !isLanded[ own.indexOf(s) ]);
        // in one go, so they stand in his order wherever the quill puts them
        giveBack(file, lost.map(({ said }) => said).filter(Boolean));
        const files = lost.flatMap((send) => send.files);
        if (file && files.length) attachments.add(fileNow(file), files);

        for (const { id } of mine) keptSends.done(id);
        if (lost.length && file && shownFile() === fileNow(file))
          say(RELOADED, cx);
        cx.notify();
      });
  }

  /**
   * whether a send a reload cut off reached its thread; one that never started did not
   * @param {import('./kept-sends.js').KeptSend} send
   */
  async function hasLandedAfter({ address, file, message, start }) {
    if (start === undefined) return false;
    const going = { address };
    onWay.add(going);
    sendingInto.add(address);
    /** @type {string} */
    let what = 'running';

    // a dialog may hold it: words given back while it runs could land as well
    for (let i = 0; i < RUNNING_READS && what === 'running'; i++)
      what = await cameOf(address, message, file, start).catch(() => 'unknown');
    sendingInto.delete(address);
    onWay.delete(going);

    return what === 'landed';
  }

  /**
   * what ↑ pulled into Claude's box: handed to `keep`, then the box emptied. none when nothing was pulled, or a
   * reload took the pull over
   * @param {{ address: string, file: string, id: string, isNormal: boolean, start: number }} pull
   * @param {Pick<Context, 'sleep'>} cx @param {(texts: string[]) => void} keep
   * @returns {Promise<{ isRecalled: boolean, pulled: string[] }>}
   */
  async function takeOut({ address, file, id, isNormal, start }, cx, keep) {
    // ↑ pulls every message of his: the records are in once two reads 100 ms apart agree, 2.5 s at most
    /** @type {string[]} */
    let pulled = [];

    for (let i = 0, still = 0; i < 25 && still < 2; i++) {
      await cx.sleep(100);
      const seen = pulled.length;
      pulled = poppedIn((await linesSince(file, start)) ?? []);
      still = pulled.length && pulled.length === seen ? still + 1 : 0;
    }
    const isRecalled = !pulled.length;
    if (isRecalled) {
      // the turn ended before ↑, which recalled his last prompt, or the records are late: either way the box
      // holds words of his, so they come to his quill before the box is emptied
      const now = await hc([ 'read', address, '--lines', '40' ]);
      const recalled = now.code === 0 ? promptLeft(now.stdout) : '';
      if (recalled) pulled = [ recalled ];
    }
    if (!pulled.length || !keptSends.isOwn(id))
      return { isRecalled, pulled: [] };
    keep(isRecalled ? pulled : pulled.map(unwrapPastes));
    keptSends.done(id);
    await hc([ 'keys', address, ...clearKeys(pulled, isNormal) ]);

    return { isRecalled, pulled };
  }

  /** a × a reload cut off between ↑ and the emptied box: all it pulled comes back @param {import('./kept-sends.js').KeptSend} send @param {Context} cx */
  async function endPull({ address, file, id, pull, start }, cx) {
    if (!file || typeof start !== 'number') return keptSends.done(id);
    typingInto.add(address);
    try {
      await takeOut(
        {
          address,
          file,
          id,
          isNormal: pull?.isNormal === true,
          start,
        },
        cx,
        (texts) => {
          giveBack(file, texts);
          if (shownFile() === file) say(RELOADED, cx);
        },
      );
    } finally {
      // cut by a second reload, the record stays for the build after it
      if (isLive(cx)) keptSends.done(id);
      typingInto.delete(address);
      cx.notify();
    }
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
    if (!address || !file || typerOf(address)) {
      done();

      return say(
        address && file
          ? 'not taken back: herdr is typing into this thread'
          : 'not taken back: this thread does not run in herdr',
        cx,
      );
    }
    typingInto.add(address);
    /** @type {string | null} */
    let pull = null;
    /** every message ↑ pulled that is not answered for yet, by its text @type {{ id: string, text: string }[]} */
    let held = [];
    /** pulled out for good: they are his again @param {typeof held} back */
    const handBack = (back) => {
      held = held.filter((h) => !back.includes(h));
      // one a reload claimed is given back by the new build
      const own = back.filter(({ id }) => keptSends.isOwn(id));

      for (const { id } of own) keptSends.done(id);
      const { notes, words } = giveBack(
        file,
        own.map((h) => h.text),
      );
      if (words && shownFile() === file) quillBox()?.focus();

      return [
        words && `${ words } in your quill`,
        notes && `${ notes } back in ${ notes === 1 ? 'its note' : 'their notes' }`,
      ]
        .filter(Boolean)
        .join(', ');
    };
    cx.spawn(async (cx) => {
      // by the task's own cx: the press's is dead past its handler
      const tell = (/** @type {string | null} */ note) => {
        if (shownFile() === file) say(note, cx);
      };
      try {
        const screen = (await hc([ 'read', address, '--lines', '40' ])).stdout;
        if (!/up to edit queued messages/i.test(screen))
          return tell(JOINED_FIRST);
        const start = await endOf(file);
        if (start === null)
          return tell('not taken back: its transcript did not read');
        const isNormal = isVimNormal(screen, editorMode());
        if (!isLive(cx)) return;
        // from here his words stand only in Claude's box: a reload finds the pull and ends it
        pull = keptSends.add({
          address,
          file,
          files:   [],
          message: '',
          pull:    { isNormal },
          said:    '',
        });
        keptSends.started(pull, start);
        await hc([ 'keys', address, 'up' ]);
        const { isRecalled, pulled } = await takeOut(
          { address, file, id: pull, isNormal, start },
          cx,
          (texts) => {
            held = keepPulled(texts);
          },
        );
        if (!pulled.length) return tell(JOINED_FIRST);
        if (isRecalled)
          return tell(
            `${ JOINED_FIRST }; Claude's box held words: ${ handBack(held) }`,
          );
        // a send into a prompt that still holds text glues onto it (94bd977c's «plumm»): then all come back
        await cx.sleep(400);
        const after = await hc([ 'read', address, '--lines', '40' ]);
        const left = after.code === 0 ? promptLeft(after.stdout) : null;
        if (left !== '')
          return tell(
            left
              ? `Claude's box kept «${ left.slice(0, 40) }»: ${ handBack(held) }`
              : `Couldn't read Claude's box: ${ handBack(held) }`,
          );
        const at = pulled.indexOf(queued);
        const crossed = held[ at ];
        const isNote = crossed ? handBack([ crossed ]) : null;

        // oxlint-disable-next-line unicorn/no-useless-spread -- a copy: each send takes its own out of what is held
        for (const h of [ ...held ]) {
          let isStopped = false;
          const reason = await deliver(address, h.text, file, {
            isWanted: () => keptSends.isOwn(h.id),
            started:  (start) => keptSends.started(h.id, start),
            stopped:  () => {
              isStopped = true;
            },
          });
          // a re-send that failed is never lost: it and the ones after it come to the quill
          if (reason) return tell(`not sent again: ${ handBack(held) }`);
          keptSends.done(h.id);
          held = held.filter((other) => other !== h);
          // a dialog held that one ~40 s: the rest come to the quill now, never each held the same
          if (isStopped && held.length)
            return tell(`A dialog held the thread: ${ handBack(held) }`);
        }
        tell(
          !crossed
            ? JOINED_FIRST
            : isNote?.includes('note')
              ? 'back in its note'
              : null,
        );
      } catch (error) {
        console.error('x-herdr-chat: a message not taken back', error);
        const back = held.length ? `: ${ handBack(held) }` : '';
        tell(`not taken back, press × again${ back }`);
      } finally {
        // cut by a reload, the record stays: the new build ends the pull
        if (pull && isLive(cx)) keptSends.done(pull);
        done();
        typingInto.delete(address);
        cx.notify();
      }
    });

    /** kept from the moment they leave Claude's queue, so a reload mid-pull loses none @param {string[]} texts */
    function keepPulled(texts) {
      return texts.map((text) => ({
        id: keptSends.add({
          address: String(address),
          file,
          files:   [],
          message: text,
          said:    text,
        }),
        text,
      }));
    }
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
    const text = box.value().trim();
    // the joins of the thread he types in: the shown ones are another's once he switched
    const own = joins;
    /** @param {Context} cx */
    const retext = (cx) =>
      cx.spawn(async (cx) => {
        const isChanged = await magic.typed(
          file,
          text,
          own,
          waitingPaths(file),
        );
        if (isChanged) cx.notify();
      });
    if (retextWait(text))
      return rested.rest(file, retextWait(text), retext, cx);
    // the mark drops before the take-back's write, so 🍕 goes in this draw
    rested.drop(file);
    retext(cx);
    cx.notify();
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
    if (!file || (!box.value().trim() && !waitingPaths(file).length)) return;
    hold.press(
      { join: (cx) => click(box, cx), push: (cx) => push(box, cx) },
      cx,
      by,
    );
  }

  return {
    applySettings: hold.applySettings,
    click,
    filesUnderMark,
    /** an ended thread's words and files into a quill, below what stands there @param {string} file @param {string[]} said @param {string[]} files */
    handBack:      (file, said, files) => takeKept(file, said, files, 'handedBack'),
    heldRow,
    hold,
    /** words of his are on their way to the shown thread */
    isPushing:     () =>
      [ ...onWay ].some((going) => going.address === shownAddress()),
    /** what the shown thread's state lists of its joins */
    joins: () => joins,
    /** he leaves a thread: the edit his keys had not rested on is written now @param {Context} cx */
    leave(/** @type {Context} */ cx) {
      waitingWords.forgetListing();
      rested.leave(cx);
    },
    magic,
    press,
    push,
    restore,
    sendNote,
    settle,
    showSettled,
    /** the shown thread's joins, as its state lists them; null: joins are off for it @param {import('./magic.js').Joins | null} next */
    takeJoins(next) {
      joins = next;
    },
    takeBackWaiting,
    typedUnderMark,
    unload,
    /** the rows of the shown thread's words that wait for a turn */
    unloaded: () => waitingWords.rowsIn(shownFile(), joins),
    unsend,
    waitingArrived,
    waitingPaths,
  };
}
