// the thread the chat shows: which Claude the focused tab runs, its transcript read from the tail and watched for each
// new line, its state file, the earlier pages above, and his reading place brought back after a reload

import { readdir } from 'fs/promises';
import { exec, home, readTextFile, watchFolder } from 'herdr';

import { fileLinks } from './file-links.js';
import { onFolderChange } from './folder-change.js';
import { placeOf } from './follow.js';
import { guessHeight } from './heights.js';
import { reactionRowsOf } from './his-reactions.js';
import { keep, kept } from './kept-store.js';
import {
  askTwice,
  isAnswered,
  logLostRead,
  lookAgain,
  SLOW_READ_MORE_MS,
} from './lost-reads.js';
import { placeKey } from './message-list.js';
import { createPages } from './pages.js';
import { reactionsOf } from './reactions.js';
import { createReader } from './reader.js';
import { isWaitingId, ownerOf, rowIdNow } from './row-id.js';
import { blankRow } from './row-model.js';
import { isThreadSession } from './session-state.js';
import {
  JOINS_DIR,
  REACTIONS_DIR,
  SESSIONS_DIR,
  SIDE_NOTES_DIR,
  STATES_DIR,
} from './shelf-paths.js';
import { pidFor } from './shown.js';
import { sideNotesOf } from './side-notes.js';
import { loadableSkills } from './skills.js';
import { everyWhileAlive } from './thread-alive.js';
import { sidOf, transcriptPath } from './thread.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('gpui-kit').AsyncContext} AsyncContext */
/** @typedef {import('./row-model.js').Row} Row */

// earlier pages read at most this many times while looking for the message he was reading
const PLACE_PAGES = 16;
// one ask for older history reads on until this many screens of it show: a page can be all pictures and records a thread
// keeps for itself, and draw nothing (FRM-723:W37)
const SCREENS_READ = 3;
// the Claude each transcript was last shown for, kept past a reload: a /clear made meanwhile still finds his words
const HOLDERS_KEY = 'feed:holders';
const HOLDERS_KEPT = 200;
// how often the shown thread's session is looked up again, as the old chat's tick did
const SHOWN_LOOK_MS = 2000;
/** over a thread read back to its first line: no older page is left to ask for */
export const START_ROW = blankRow('start-of-thread', 'start');
/** @type {import('./skills.js').SkillFs} */
const SKILL_FS = {
  list: (dir) => readdir(dir).catch(() => []),
  read: (path) => readTextFile(path).catch(() => null),
};
/**
 * a watch on a folder that may not be made yet: cc makes a thread's transcript folder at its first line, and herdr's
 * watch of a missing folder rejects. until it is made its parent is watched, and its making counts as its change
 * @param {string} dir
 * @returns {import('herdr').FolderWatch}
 */
function watchMade(dir) {
  const parent = dir.slice(0, dir.lastIndexOf('/'));
  // a watch names a change by its real path: under the shelf, a link into frame, the folder shows only by its name
  const name = dir.slice(parent.length + 1);
  let current = watchFolder(dir);
  let isCancelled = false;
  const changed = (async () => {
    try {
      return await current;
    } catch {}

    for (;;) {
      if (isCancelled) return [];
      current = watchFolder(parent);
      const paths = await current;
      if (isCancelled) return [];
      if (
        paths.some(
          (path) =>
            path === parent ||
            path === dir ||
            path.startsWith(`${ dir }/`) ||
            path.split('/').includes(name),
        )
      )
        return [ dir ];
    }
  })();

  return Object.assign(changed, {
    cancel: () => {
      isCancelled = true;
      current.cancel();
    },
  });
}

/** @param {unknown} error */
const readError = (error) =>
  `this thread's transcript could not be read: ${ error instanceof Error ? error.message : String(error) }`;

/** @param {string} program @param {string[]} args */
async function run(program, args) {
  const out = await exec(program, args);
  if (out.code !== 0) throw new Error(out.stderr.trim() || `${ program } failed`);

  return out.stdout;
}

/**
 * the transcript file as the reader reaches it: herdr reads no byte range itself, so the shell does
 * @param {string} file
 * @returns {import('./reader.js').FileDoor}
 */
const doorTo = (file) => ({
  lineStartAt: async (at) =>
    at +
    Number(
      (
        await run('sh', [
          '-c',
          'tail -c +"$1" "$2" | head -n 1 | wc -c',
          'sh',
          String(at + 1),
          file,
        ])
      ).trim(),
    ),
  // dd only moves the place head reads from: macOS's tail hands a 4 MiB page over byte by byte, 0.1 s each
  read: (from, max) =>
    run('sh', [
      '-c',
      '{ dd bs=1 skip="$1" count=0 2>/dev/null; head -c "$3"; } < "$2"',
      'sh',
      String(from),
      file,
      String(max),
    ]),
  sizeOf: async () => {
    const out = await exec('stat', [ '-f', '%z', file ]);

    return out.code === 0 ? Number(out.stdout.trim()) : null;
  },
});

/**
 * @typedef {object} ThreadFeedDeps
 * @property {ReturnType<typeof import('./band-view.js').createBand>} band
 * @property {(cx: Context) => void} clearShown every view lets go of the old thread: its rows, ask, menu, viewer, find, quill
 * @property {ReturnType<typeof import('./find-bar.js').createFindBar>} findBar
 * @property {ReturnType<typeof import("./heights.js").createHeights>} heights
 * @property {ReturnType<typeof import('./path-links.js').createPathLinks>} links
 * @property {ReturnType<typeof import('./message-list.js').createMessageList>} list
 * @property {() => import('./chat-look.js').Look} look
 * @property {ReturnType<typeof import('./row-model.js').createRowModel>} model
 * @property {ReturnType<typeof import('./notes.js').createNotes>} notes
 * @property {(cx: Context) => void} notesChanged a note of the thread shown moved by itself
 * @property {ReturnType<typeof import('./pickers.js').createPickers>} pickers
 * @property {ReturnType<typeof import('./quill-view.js').createQuill>} quill
 * @property {ReturnType<typeof import('./relay-names.js').createRelayNames>} relayNames
 * @property {ReturnType<typeof import('./message-row.js').createMessageRows>} rows
 * @property {ReturnType<typeof import('./send-path.js').createSendPath>} sendPath
 * @property {ReturnType<typeof import('./sent-pictures.js').createSentPictures>} sent
 */

/**
 * the thread shown, as its Claude's session file tells it
 * @typedef {object} ShownThread
 * @property {string} claude its run: a pid is used again after it ends, never with the same start
 * @property {number} pid
 * @property {string | null} sid the conversation, which a `/clear` or a `/resume` changes under the same pid
 * @property {string | null} cwd
 * @property {string | null} file its transcript; null while the session file names no conversation
 */

/** @param {number} pid @param {string | null} text its session file @returns {ShownThread} */
function threadIn(pid, text) {
  let session = null;
  try {
    session = JSON.parse(text ?? '');
  } catch {
    // caught mid-write: it names no conversation yet
  }
  const file = transcriptPath(session, home());

  return {
    claude: `${ pid }@${ session?.startedAt ?? '' }`,
    cwd:    typeof session?.cwd === 'string' ? session.cwd : null,
    file,
    pid,
    sid:    file && sidOf(file),
  };
}

/** the holders a build before a reload left; none on a first run or a broken value @returns {Map<string, string>} */
function heldBefore() {
  try {
    return new Map(JSON.parse(kept(localStorage, HOLDERS_KEY) ?? '[]'));
  } catch {
    return new Map();
  }
}

/** @param {ThreadFeedDeps} deps */
export function createThreadFeed(deps) {
  const feed = {
    /** where a message to the shown thread goes: its herdr address */
    address: /** @type {string | null} */ (null),
    error:   /** @type {string | null} */ (null),
    file:    /** @type {string | null} */ (null),
    /** his reactions in the open thread's join file (FRM-582 B), drawn marked on the bubbles */
    hisReactions:
      /** @type {import('./his-reactions.js').ReactionRow[]} */ ([]),
    hisWatch:       /** @type {import('herdr').FolderWatch | null} */ (null),
    /** a thread he switched to is not found, or not there to write to, yet */
    isOpening:      false,
    /** the open thread's transcript has been read once */
    isRead:         false,
    /** the open thread lost a read twice, and none brought lines in time since: its reads are waited for longer */
    isSlow:         false,
    /** the open thread's state has been read once: what it lists nowhere is missing, not unread */
    isStateRead:    false,
    /** the thread last opened; undefined before the first */
    opened:         /** @type {ShownThread | null | undefined} */ (undefined),
    /** older history above what the reader handed on: the one door to its pages */
    pages:          /** @type {ReturnType<typeof createPages> | null} */ (null),
    /** the agent's reactions on his messages in the open thread, as the stash's record holds them */
    reactions:      /** @type {import('./reactions.js').Reaction[]} */ ([]),
    reactionsWatch: /** @type {import('herdr').FolderWatch | null} */ (null),
    reader:         /** @type {ReturnType<typeof createReader> | null} */ (null),
    /** the terminal of the focused tab, whose thread is shown */
    shownAddress:   /** @type {string | null} */ (null),
    /** cc's «You should know» notes in the open thread, as the stash copies them (FRM-717) */
    sideNotes:      /** @type {import('./side-notes.js').SideNote[]} */ ([]),
    sideNotesWatch: /** @type {import('herdr').FolderWatch | null} */ (null),
    /** one more at each thread opened: a watch or a read of an earlier opening ends */
    stateTurn:      0,
    /** the thread shown, found from that terminal's Claude; another one each time its pid or conversation changes */
    thread:         /** @type {ShownThread | null} */ (null),
    /** the terminal it was found for */
    threadAddress:  /** @type {string | null} */ (null),
    /** the pending wait for a change in the transcript's folder */
    watch:          /** @type {import('herdr').FolderWatch | null} */ (null),
  };
  /** wakes the loop that opens the thread shown: a draw starts no work itself */
  let wake = () => {};

  /**
   * the session pid of the thread shown, from the Claude whose environment names its terminal; a switch made while
   * one is read wins
   * @param {string | null} address @param {Context} cx
   */
  function showThread(address, cx) {
    cx.spawn(async (cx) => {
      /** @type {ShownThread | null} */
      let thread = null;
      if (address)
        try {
          const dir = `${ home() }/${ SESSIONS_DIR }`;
          const files = (await readdir(dir)).filter((name) =>
            name.endsWith('.json'),
          );
          const texts = await Promise.all(
            files.map((name) =>
              readTextFile(`${ dir }/${ name }`).catch(() => null),
            ),
          );
          const sessions = files
            .filter((_name, i) => isThreadSession(texts[ i ] ?? null))
            .map((name) => Number(name.slice(0, -5)));
          const ps = await exec('ps', [
            'eww',
            '-o',
            'pid=,etime=,command=',
            '-p',
            [ '1', ...sessions ].join(','),
          ]);
          // macOS's first process is always up: a print without it is no answer
          if (!/^\s*1\s/m.test(ps.stdout)) return;
          const pid = pidFor(address, ps.stdout, sessions);
          if (pid !== null)
            thread = threadIn(pid, texts[ files.indexOf(`${ pid }.json`) ] ?? null);
        } catch {
          // a read that failed says nothing: the thread shown stays, the next look tries again
          return;
        }
      if (address !== feed.shownAddress) return;
      // a file caught mid-write names no conversation: the one shown stands until the next look
      if (
        thread?.pid === feed.thread?.pid &&
        (!thread?.sid || thread.sid === feed.thread?.sid)
      ) {
        opened(address, cx);

        return;
      }
      feed.thread = thread;
      feed.threadAddress = address;
      wake();
      cx.notify();
    });
  }

  /** the thread he switched to is here to write to, or says why not; an opening he switched away from says nothing @param {string | null} address @param {Context} cx */
  function opened(address, cx) {
    if (!feed.isOpening || address !== feed.shownAddress) return;
    feed.isOpening = false;
    cx.notify();
  }

  /** the Claude that holds each transcript's quill, the newest shown last @type {Map<string, string>} */
  const holders = heldBefore();
  /** the transcript a Claude's quill is on @param {string} claude */
  const fileOf = (claude) =>
    [ ...holders ].filter(([ , holder ]) => holder === claude).at(-1)?.[ 0 ];
  /** @param {string} file @param {string} claude */
  function hold(file, claude) {
    holders.delete(file);
    holders.set(file, claude);

    for (const old of [ ...holders.keys() ].slice(0, -HOLDERS_KEPT))
      holders.delete(old);
    keep(localStorage, HOLDERS_KEY, JSON.stringify([ ...holders ]));
  }

  /**
   * shows a thread: its transcript from the tail, then every line added to it
   * @param {ShownThread | null} thread
   * @param {Context} cx
   */
  async function open(thread, cx) {
    const address = feed.threadAddress;
    const file = thread?.file ?? null;
    if (thread && file) {
      // the same Claude on another conversation, another tab or a reload in between or not: what he was writing to it
      // goes along, unless another Claude took that conversation over since
      const from = fileOf(thread.claude);
      if (from && from !== file) deps.quill.follow(from, file);
      if (from !== file) hold(file, thread.claude);
    }
    feed.watch?.cancel();
    feed.watch = null;
    feed.reader = null;
    feed.pages?.close();
    feed.pages = null;
    feed.file = file;
    // the terminal its Claude was found in: a send needs no second look
    feed.address = thread && address;
    feed.reactionsWatch?.cancel();
    feed.reactionsWatch = null;
    feed.reactions = [];
    feed.sideNotesWatch?.cancel();
    feed.sideNotesWatch = null;
    feed.sideNotes = [];
    feed.hisWatch?.cancel();
    feed.hisWatch = null;
    feed.hisReactions = [];
    feed.stateTurn += 1;
    feed.error = null;
    feed.isRead = false;
    feed.isSlow = false;
    feed.isStateRead = false;
    // nothing the views hold of the old thread may act on the new one; read after the fields above, so the
    // draft shown is the new one's
    deps.clearShown(cx);
    cx.notify();
    if (thread === null) {
      opened(address, cx);

      return;
    }
    if (!file) {
      feed.error = 'this thread has no session file yet';
      opened(address, cx);

      return;
    }
    opened(address, cx);
    try {
      if (thread.cwd)
        loadableSkills(SKILL_FS, { cwd: thread.cwd, home: home() })
          .then((found) => {
            if (feed.file !== file) return;
            deps.quill.setDiskSkills(found);
          })
          .catch(() => {});
      const turn = feed.stateTurn;
      cx.spawn(readState);
      cx.spawn((cx) =>
        watchRecord(REACTIONS_DIR, file, turn, cx, (text, watch) => {
          feed.reactionsWatch = watch;
          if (text !== undefined) feed.reactions = reactionsOf(text);
        }),
      );
      cx.spawn((cx) =>
        watchRecord(SIDE_NOTES_DIR, file, turn, cx, (text, watch) => {
          feed.sideNotesWatch = watch;
          if (text !== undefined) feed.sideNotes = sideNotesOf(text);
        }),
      );
      cx.spawn((cx) =>
        watchRecord(JOINS_DIR, file, turn, cx, (text, watch) => {
          feed.hisWatch = watch;
          if (text !== undefined) feed.hisReactions = reactionRowsOf(text);
        }),
      );
      deps.sent.forgetFailed();
      const reader = createReader(doorTo(file));
      feed.reader = reader;
      feed.pages = createPages(reader);
      const dir = file.slice(0, file.lastIndexOf('/'));
      const name = file.slice(dir.length + 1);
      // the wait is armed before each read, so a line written while one runs is never missed
      let watch = watchMade(dir);
      feed.watch = watch;

      for (;;) {
        // a read that failed or was lost says so and keeps watching: the next change reads again
        try {
          await pullAnswered(file, turn, cx);
        } catch (error) {
          if (feed.stateTurn !== turn) return;
          feed.error = readError(error);
          cx.notify();
        }
        // a switch during a read: the thread now shown is another opening's, never marked read from here
        if (feed.stateTurn !== turn) return;
        if (!feed.isRead && !feed.error) {
          feed.isRead = true;
          cx.notify();
          // apart from this loop: a page that never comes holds no new line
          cx.spawn(async (cx) => {
            await restorePlace(cx);
            if (feed.stateTurn === turn) readUp(0, cx);
          });
        }

        // one look for the whole wait: the thread's own subagents write beside it, and each of their lines would start it over
        const look = lookAgain(cx);

        for (let isNamed = false; !isNamed;) {
          const changed = await Promise.race([ watch, look ]);
          if (feed.stateTurn !== turn) return;
          if (!changed) break;
          // herdr let the watch go, so anything may have changed; the look is the pause, or two that push each other out spin
          if (changed.length === 0) await look;
          if (feed.stateTurn !== turn) return;
          watch = watchMade(dir);
          feed.watch = watch;
          isNamed =
            changed.length === 0 ||
            changed.some((path) => path === dir || path.endsWith(name));
        }
      }
    } catch (error) {
      if (thread !== feed.thread) return;
      feed.error = readError(error);
      opened(address, cx);
      cx.notify();
    }
  }

  /**
   * a lost read holds its reader's turn for good: a fresh one goes on from the same line, so nothing is read twice or missed
   * @param {ReturnType<typeof createReader>} reader the one that lost it
   * @param {import('./lost-reads.js').Lost} what @param {string} file
   */
  function replaceReader(reader, what, file) {
    logLostRead(what, file);
    feed.pages?.close();
    feed.reader = reader.fresh();
    feed.pages = createPages(feed.reader);
  }

  /**
   * whether a read came: soon, late in a thread that is slow, or not at all
   * @param {Context} cx @param {Promise<unknown>} read
   * @returns {Promise<'late' | 'soon' | null>}
   */
  async function answerOf(cx, read) {
    if (await isAnswered(cx, read)) return 'soon';
    if (!feed.isSlow) return null;

    return (await isAnswered(cx, read, SLOW_READ_MORE_MS)) ? 'late' : null;
  }

  /**
   * the new lines, through a fresh reader when herdr never answers one; lost twice, it throws in his words
   * @param {string} file @param {number} turn the opening it reads for @param {Context} cx
   */
  async function pullAnswered(file, turn, cx) {
    for (let lost = 0; lost < 2;) {
      const { reader } = feed;
      if (!reader) return;
      const read = pull(reader, cx);
      const answer = await answerOf(cx, read);
      if (feed.stateTurn !== turn) return;
      // a page lost meanwhile brought a fresh reader: this read was dropped or stuck behind it, so it is asked again
      if (feed.reader !== reader) continue;
      if (answer) {
        // a look alone is one command, no sign that a whole read is quick again
        if (answer === 'soon' && (await read)) feed.isSlow = false;

        return;
      }
      lost += 1;
      replaceReader(reader, 'new lines', file);
    }
    feed.isSlow = true;
    throw new Error('herdr gave no answer to the read, twice');
  }

  /**
   * the next older page, null when there is none, one is read already, or it can't be read
   * @param {Context} cx @returns {Promise<string[] | null>}
   */
  async function pageAnswered(cx) {
    const { file, stateTurn: turn } = feed;

    for (let lost = 0; lost < 2;) {
      const { pages, reader } = feed;
      const read = pages?.next()?.catch(() => null);
      if (!file || !reader || !read) return null;
      const answer = await answerOf(cx, read);
      if (feed.stateTurn !== turn) return null;
      if (feed.pages !== pages) continue;
      if (answer) {
        reader.take();

        return read;
      }
      lost += 1;
      replaceReader(reader, 'an older page', file);
    }

    return null;
  }

  /**
   * @param {ReturnType<typeof createReader>} reader
   * @param {Context} cx
   * @returns {Promise<boolean>} whether it brought lines
   */
  async function pull(reader, cx) {
    const { lines, isRestart } = await reader.readNew();
    if (feed.reader !== reader) return false;
    reader.take();
    if (isRestart) {
      // a replaced transcript names its own model and effort, or none yet: never the removed one's
      deps.pickers.restart();
      deps.model.clear();
      deps.heights.clear();
      deps.rows.clearFiles();
      // nothing of the old rows may steer the new ones: a held place, a landing under way, the rows drawn
      deps.list.reset();
    }
    const hadError = feed.error !== null;
    feed.error = null;
    deps.pickers.takeLines(lines, cx);
    const { changed, removed } = deps.model.add(lines);
    deps.quill.learnSkills(lines);
    makePictures(cx);
    linkPaths(cx);
    // his marked words showing as his message settle the mark in this same draw: they leave the quill as they land
    const added = new Set(changed);
    const arrived = hisOf(deps.model.rows.filter((r) => added.has(r.id)));
    if (arrived.length && feed.file)
      deps.sendPath.showSettled(
        deps.sendPath.magic.arrived(feed.file, arrived),
        cx,
      );
    if (arrived.length && feed.file)
      deps.sendPath.waitingArrived(feed.file, arrived, cx);
    tellNotes(arrived, cx);
    // a reply that grew may hold more matches
    if (
      (changed.length || removed || isRestart) &&
      deps.findBar.find.state.isOpen
    )
      deps.findBar.find.recount(deps.rows.shown(deps.model.rows, deps.look()));
    if (changed.length || removed || isRestart || hadError) cx.notify();

    return lines.length > 0;
  }

  /** his messages the transcript holds, as the notes and the mark read them @param {readonly import('./row-model.js').Row[]} rows */
  const hisOf = (rows) =>
    rows
      .filter((r) => r.kind === 'mine' && !r.isWaiting)
      .map((r) => ({
        at:       r.at,
        files:    r.files,
        isJoin:   Boolean(r.isJoin),
        pictures: r.pictures,
        text:     r.text,
      }));

  /**
   * a note among his messages is known as one before they draw, so its line never shows as a message (FRM-768:W11)
   * @param {ReturnType<typeof hisOf>} arrived @param {Context} cx
   */
  function tellNotes(arrived, cx) {
    if (!arrived.length || !feed.file) return;
    if (deps.notes.arrived(feed.file, arrived)) deps.notesChanged(cx);
  }

  /** the shown thread's waiting notes, by its state as last read @param {Context} cx */
  function settleNotes(cx) {
    const { file, stateTurn } = feed;
    if (!file) return;
    cx.spawn(async (cx) => {
      const isChanged = await deps.notes.settle(file);
      if (isChanged && feed.stateTurn === stateTurn) deps.notesChanged(cx);
    });
  }

  /** the reads of a state asked for, so an older one landing late never wins */
  let stateReads = 0;
  /**
   * the shown thread's state as the stash last wrote it, read at its opening and at each change of the folder: what a turn
   * took of his words, and the band's facts
   * @param {Context} cx
   */
  async function readState(cx) {
    const { file, stateTurn: turn } = feed;
    if (!file) return;
    const dir = `${ home() }/${ STATES_DIR }`;
    const sid = sidOf(file);
    const read = ++stateReads;
    /** undefined when it could not be read @param {string} path */
    const readJson = (path) =>
      askTwice(cx, 'a record', path, () => readTextFile(path))
        .then((text) => JSON.parse(text ?? 'null'))
        .catch(() => undefined);
    const [ state, fleet ] = await Promise.all([
      readJson(`${ dir }/${ sid }.json`),
      readJson(`${ dir }/fleet.json`),
    ]);
    // another thread since, or a newer read, which knows more
    if (feed.stateTurn !== turn || read !== stateReads) return;
    // a read that failed says nothing of the thread: what it said before stands until the next change
    if (state === undefined) return;
    deps.sendPath.takeJoins(state?.joins ?? null);
    feed.isStateRead = true;
    const band = {
      fleet:  fleet ?? null,
      thread: state
        ? {
            context: typeof state.ctx === 'number' ? state.ctx : null,
            hot:     state.hot ?? null,
            sid,
            taken:   Number(state.bandTaken) || 0,
            wind:    state.wind ?? null,
          }
        : null,
    };
    // every thread's state shares the folder: only a change of this band's facts draws again
    if (deps.band.takeState(band)) {
      // a thread newly shown, or one that took a press, reads its 🍃 now, not at the next tick
      cx.spawn((cx) => deps.band.readApplied(cx));
      cx.notify();
    }
    deps.sendPath.settle(cx);
    settleNotes(cx);
  }

  /**
   * a thread's record in a shelf folder, read at each change of the folder: the agent's reactions, which the stash
   * rewrites whole (an unreact is its line gone, FRM-582 A), and the join file his reactions are rows of (FRM-582 B);
   * a change redraws with no new message to cause it
   * @param {string} folder under his home
   * @param {string} file the thread's transcript
   * @param {number} turn the opening this watch belongs to
   * @param {Context} cx
   * @param {(text: string | null | undefined, watch: import('herdr').FolderWatch) => void} take the record's new text,
   *   undefined when only the watch is new
   */
  async function watchRecord(folder, file, turn, cx, take) {
    const dir = `${ home() }/${ folder }`;
    const path = `${ dir }/${ sidOf(file) }.jsonl`;
    let seen = '';

    // armed before each read, so a change during it is never missed
    let watch = watchMade(dir);
    take(undefined, watch);

    while (feed.stateTurn === turn) {
      const text = await askTwice(cx, 'a record', path, () =>
        readTextFile(path).catch(() => null),
      );
      if (feed.stateTurn !== turn) return;
      // lost twice, it says nothing: what it said before stands until the next change
      if (text !== undefined && (text ?? '') !== seen) {
        seen = text ?? '';
        take(text, watch);
        cx.notify();
      }
      const look = lookAgain(cx);
      const changed = await Promise.race([ watch, look ]);
      if (!changed) continue;
      // herdr let the watch go: the look is the pause, or two that push each other out spin
      if (changed.length === 0) await look;
      if (feed.stateTurn !== turn) return;
      watch = watchMade(dir);
      take(undefined, watch);
    }
  }

  /** each reply's paths that are on disk become links in it, each message to an unnamed thread gets its name @param {Context} cx */
  function linkPaths(cx) {
    cx.spawn(async (cx) => {
      if (await deps.links.learn(deps.model.rows)) cx.notify();
    });
    cx.spawn(async (cx) => {
      if (await deps.relayNames.learn(deps.model.rows)) cx.notify();
    });
  }

  /** his messages' pictures get their files; each row draws its own once made @param {Context} cx */
  function makePictures(cx) {
    const pictures = deps.rows
      .shown(deps.model.rows, deps.look())
      .flatMap((r) => (r.kind === 'file' ? r.pictures : []));
    if (!pictures.some((p) => !deps.sent.relOf(p))) return;
    cx.spawn((cx) =>
      deps.sent.make(
        pictures,
        (path, ask) => askTwice(cx, 'a picture', path, ask),
        () => cx.notify(),
      ),
    );
  }

  /**
   * after a reload of the mod: the message he was reading comes back to the top, read in from above if it must be
   * @param {Context} cx
   */
  async function restorePlace(cx) {
    const { file } = feed;
    const saved = file && localStorage.getItem(placeKey(file));
    const place = placeOf(saved);
    // a place on the start row would read every page back to it: the thread opens at its newest instead
    if (!place || place.id === START_ROW.id) return;
    // nor does the transcript hold a message that waited in the queue: it stood at the newest
    if (isWaitingId(place.id)) return;
    // a place on a row under a message is found through the message, the row the transcript holds
    const lineId = ownerOf(place.id);
    const turn = feed.stateTurn;

    for (
      let page = 0;
      deps.model.indexOf(lineId) < 0 && page < PLACE_PAGES;
      page++
    ) {
      const lines = await pageAnswered(cx);
      if (feed.stateTurn !== turn) return;
      if (!lines) break;
      // he scrolled while the page was on its way, to a message or back to the end: he stays where he went
      if (
        deps.list.placeNow().place ||
        (file && localStorage.getItem(placeKey(file)) !== saved)
      ) {
        landPage(lines, cx);

        return;
      }
      const { added } = deps.model.addEarlier(lines);
      tellNotes(hisOf(deps.model.rows.slice(0, added)), cx);
      deps.quill.learnSkills(lines);
    }
    makePictures(cx);
    linkPaths(cx);
    // the saved line may sit inside a folded row: the place is that row
    const at = deps.model.indexOf(lineId);
    const row = deps.model.rows[ at ];
    if (!row) return;
    // a row he hides now (a tool call) hands the place to the next one shown
    const shown = deps.rows.shown(deps.model.rows, deps.look());
    const fileRow = shown.find((r) => r.id === place.id && r !== row);
    if (fileRow) {
      deps.list.land(fileRow.id, place.offset);
      cx.notify();

      return;
    }
    // by id: a relay is shown as a copy of its model row
    const isShown = new Set(shown.map((r) => r.id));
    const next = isShown.has(row.id)
      ? row
      : deps.model.rows.slice(at + 1).find((r) => isShown.has(r.id));
    if (!next) return;
    deps.list.land(
      next.id,
      next === row && lineId === place.id ? place.offset : 0,
    );
    cx.notify();
  }

  /** how many files a reply names @param {string} text */
  const filesIn = (text) => fileLinks(text, home()).length;

  /** about how tall the rows he sees are, in px */
  const shownHeight = () =>
    deps.rows
      .booked(deps.rows.shown(deps.model.rows, deps.look()))
      .reduce((sum, row) => sum + guessHeight(row, deps.list.room()), 0);

  /**
   * older pages drawn above, the row he reads kept at its spot on screen, until `SCREENS_READ` screens show past `from`
   * or the thread's start; nothing while one is read, and a page for a thread he left is dropped
   * @param {number} from the height already counted, in px
   * @param {Context} cx
   */
  function readUp(from, cx) {
    const { stateTurn: turn } = feed;
    const isEnough = () =>
      shownHeight() - from >= SCREENS_READ * deps.list.size().height;
    cx.spawn(async (cx) => {
      while (feed.stateTurn === turn && !isEnough()) {
        const lines = await pageAnswered(cx);
        if (feed.stateTurn !== turn || !lines) return;
        landPage(lines, cx);
      }
    });
  }

  /** @param {string[]} lines an older page @param {Context} cx */
  function landPage(lines, cx) {
    const { height, place } = deps.list.placeNow();
    const firstId = deps.model.rows[ 0 ]?.id ?? '';
    // a file row under the row he reads counts its files from the row's top, which the page may grow
    const readText =
      deps.model.rows[ deps.model.indexOf(ownerOf(place?.id ?? '')) ]?.text ?? '';
    const { added } = deps.model.addEarlier(lines);
    tellNotes(hisOf(deps.model.rows.slice(0, added)), cx);
    // the page's last reply may join the first row: it keeps its lines and takes the page's id
    const first = deps.model.rows[ deps.model.indexOf(firstId) ];
    deps.quill.learnSkills(lines);
    // a page that drew nothing moves nothing: his scroll goes on under it
    if ((deps.model.rows[ 0 ]?.id ?? '') === firstId && !feed.pages?.isStart())
      return;
    makePictures(cx);
    linkPaths(cx);
    // the page's last reply joined the row he reads: that row took the page's id and grew above him
    const lineId = ownerOf(place?.id ?? '');
    const joined = deps.model.rows[ deps.model.indexOf(lineId) ];
    if (place && joined && joined.id !== lineId && place.id !== lineId)
      // a row under that one goes by its new id
      deps.list.restore(
        rowIdNow(
          place.id,
          () => joined.id,
          filesIn(joined.text) - filesIn(readText),
        ),
        place.offset,
      );
    else if (place && joined && joined.id !== lineId && height)
      deps.list.restore(joined.id, 0, height - place.offset);
    else if (place) deps.list.restore(place.id, place.offset);
    if (deps.findBar.find.state.isOpen)
      deps.findBar.find.recount(
        deps.rows.shown(deps.model.rows, deps.look()),
        first && first.id !== firstId ? { from: firstId, to: first.id } : null,
      );
    cx.notify();
  }

  return {
    address:   () => feed.address,
    error:     () => feed.error,
    file:      () => feed.file,
    /** the transcript that holds a conversation's quill now: its Claude may have moved on by a /clear since @param {string} file */
    fileNow:   (file) => fileOf(holders.get(file) ?? '') ?? file,
    /** the transcript of a conversation the chat showed, by its session @param {string} sid */
    fileOfSid: (sid) =>
      [ ...holders.keys() ].find((f) => sidOf(f) === sid) ?? null,
    /**
     * the thread of the focused tab, read each draw; a switch looks its Claude up after the draw
     * @param {string | null} address @param {Context} cx @returns {boolean} whether the tab switched
     */
    follow(address, cx) {
      if (address === feed.shownAddress) return false;
      feed.shownAddress = address;
      feed.isOpening = true;
      cx.timer.after(0, (later) => showThread(address, later));

      return true;
    },
    /** his reactions in the open thread's join file */
    hisReactions: () => feed.hisReactions,
    isOpening:    () => feed.isOpening,
    isRead:       () => feed.isRead,
    isStart:      () => feed.pages?.isStart() ?? false,
    /** what the shown thread's state lists of its joins, undefined for any other and until it is read @param {string} file */
    joinsOf:      (file) =>
      file === feed.file && feed.isStateRead
        ? deps.sendPath.joins()
        : undefined,
    /** older history above what he sees, asked as he nears its top @param {Context} cx */
    loadEarlier:  (cx) => readUp(shownHeight(), cx),
    makePictures,
    /** another number at each thread opened, the same one again too */
    opening:      () => feed.stateTurn,
    pid:          () => feed.thread?.pid ?? null,
    /** the agent's reactions on the open thread's messages */
    reactions:    () => feed.reactions,
    settleNotes,
    shownAddress: () => feed.shownAddress,
    /** cc's «You should know» notes in the open thread */
    sideNotes:    () => feed.sideNotes,
    /**
     * the thread is looked up again on a timer (a Claude whose session file came after its tab, or a /resume in
     * the same pane), and opened each time its pid or its conversation changes
     * @param {Context} cx
     */
    start(cx) {
      everyWhileAlive(cx, SHOWN_LOOK_MS, (later) =>
        showThread(feed.shownAddress, later),
      );
      // a read herdr never answers is given up, or no later change would be read, in any thread
      onFolderChange(cx, `${ home() }/${ STATES_DIR }`, (later) =>
        isAnswered(later, readState(later)),
      );
      cx.spawn(async (cx) => {
        for (;;) {
          const woken = new Promise((resolve) => {
            wake = () => resolve(null);
          });
          // the thread to open is read after the wait is armed, so a switch during an open is never lost
          const { thread } = feed;
          const was = feed.opened;
          if (thread !== was) {
            feed.opened = thread;
            open(thread, cx);
          }
          await woken;
        }
      });
    },
  };
}
