// the thread the chat shows: which Claude the focused tab runs, its transcript read from the tail and watched for each
// new line, its state file, the earlier pages above, and his reading place brought back after a reload

import { readdir } from 'fs/promises';
import { exec, home, readTextFile, watchFolder } from 'herdr';

import { STATE_DIR } from './band.js';
import { fileLinks } from './file-links.js';
import { placeOf } from './follow.js';
import { guessHeight } from './heights.js';
import { reactionRowsOf } from './his-reactions.js';
import { JOINS_DIR } from './joins.js';
import { keep, kept } from './kept-store.js';
import { placeKey } from './message-list.js';
import { createPages } from './pages.js';
import { REACTIONS_DIR, reactionsOf } from './reactions.js';
import { createReader } from './reader.js';
import { isWaitingId, ownerOf, rowIdNow } from './row-id.js';
import { isThreadSession, pidFor } from './shown.js';
import { SIDE_NOTES_DIR, sideNotesOf } from './side-notes.js';
import { loadableSkills } from './skills.js';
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
/** @type {Row} over a thread read back to its first line: no older page is left to ask for */
export const START_ROW = {
    at: null,
    delivery: null,
    files: [],
    id: 'start-of-thread',
    isTurnStart: false,
    isWaiting: false,
    kind: 'start',
    pictures: [],
    replyId: null,
    text: '',
    tools: [],
    version: 1,
};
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
                        path.startsWith(`${dir}/`) ||
                        path.split('/').includes(name),
                )
            )
                return [dir];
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
    `this thread's transcript could not be read: ${error instanceof Error ? error.message : String(error)}`;

const READ_WAIT_MS = 10_000;

/**
 * whether a read finished within its wait; a failed read still throws
 * @param {AsyncContext} cx @param {Promise<unknown>} read
 */
const isAnswered = (cx, read) => {
    const done = read.then(() => true);
    // a read that fails after its wait ran out has no one left to tell
    done.catch(() => {});
    return Promise.race([done, cx.sleep(READ_WAIT_MS).then(() => false)]);
};

/** @param {string} program @param {string[]} args */
async function run(program, args) {
    const out = await exec(program, args);
    if (out.code !== 0)
        throw new Error(out.stderr.trim() || `${program} failed`);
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
        const out = await exec('stat', ['-f', '%z', file]);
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
 * @property {() => import('./look.js').Look} look
 * @property {ReturnType<typeof import('./row-model.js').createRowModel>} model
 * @property {ReturnType<typeof import('./notes.js').createNotes>} notes
 * @property {(cx: Context) => void} notesChanged a note of the thread shown moved by itself
 * @property {ReturnType<typeof import('./pickers.js').createPickers>} pickers
 * @property {ReturnType<typeof import('./quill-view.js').createQuill>} quill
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
        claude: `${pid}@${session?.startedAt ?? ''}`,
        cwd: typeof session?.cwd === 'string' ? session.cwd : null,
        file,
        pid,
        sid: file && sidOf(file),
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
        error: /** @type {string | null} */ (null),
        file: /** @type {string | null} */ (null),
        /** his reactions in the open thread's join file (FRM-582 B), drawn marked on the bubbles */
        hisReactions:
            /** @type {import('./his-reactions.js').ReactionRow[]} */ ([]),
        hisWatch: /** @type {import('herdr').FolderWatch | null} */ (null),
        /** a thread he switched to is not found, or not there to write to, yet */
        isOpening: false,
        /** the open thread's transcript has been read once */
        isRead: false,
        /** the open thread's state has been read once: what it lists nowhere is missing, not unread */
        isStateRead: false,
        /** the thread last opened; undefined before the first */
        opened: /** @type {ShownThread | null | undefined} */ (undefined),
        /** older history above what the reader handed on: the one door to its pages */
        pages: /** @type {ReturnType<typeof createPages> | null} */ (null),
        /** the agent's reactions on his messages in the open thread, as the stash's record holds them */
        reactions: /** @type {import('./reactions.js').Reaction[]} */ ([]),
        reactionsWatch: /** @type {import('herdr').FolderWatch | null} */ (
            null
        ),
        reader: /** @type {ReturnType<typeof createReader> | null} */ (null),
        /** the terminal of the focused tab, whose thread is shown */
        shownAddress: /** @type {string | null} */ (null),
        /** cc's «You should know» notes in the open thread, as the stash copies them (FRM-717) */
        sideNotes: /** @type {import('./side-notes.js').SideNote[]} */ ([]),
        sideNotesWatch: /** @type {import('herdr').FolderWatch | null} */ (
            null
        ),
        /** one more at each thread opened: a state watch of an earlier opening ends */
        stateTurn: 0,
        /** the pending wait for a change in the threads' state folder */
        stateWatch: /** @type {import('herdr').FolderWatch | null} */ (null),
        /** the thread shown, found from that terminal's Claude; another one each time its pid or conversation changes */
        thread: /** @type {ShownThread | null} */ (null),
        /** the terminal it was found for */
        threadAddress: /** @type {string | null} */ (null),
        /** the pending wait for a change in the transcript's folder */
        watch: /** @type {import('herdr').FolderWatch | null} */ (null),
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
                    const dir = `${home()}/.claude/sessions`;
                    const files = (await readdir(dir)).filter((name) =>
                        name.endsWith('.json'),
                    );
                    const texts = await Promise.all(
                        files.map((name) =>
                            readTextFile(`${dir}/${name}`).catch(() => null),
                        ),
                    );
                    const sessions = files
                        .filter((_name, i) => isThreadSession(texts[i] ?? null))
                        .map((name) => Number(name.slice(0, -5)));
                    const ps = await exec('ps', [
                        'eww',
                        '-o',
                        'pid=,etime=,command=',
                        '-p',
                        ['1', ...sessions].join(','),
                    ]);
                    // macOS's first process is always up: a print without it is no answer
                    if (!/^\s*1\s/m.test(ps.stdout)) return;
                    const pid = pidFor(address, ps.stdout, sessions);
                    if (pid !== null)
                        thread = threadIn(
                            pid,
                            texts[files.indexOf(`${pid}.json`)] ?? null,
                        );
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
        [...holders].filter(([, holder]) => holder === claude).at(-1)?.[0];
    /** @param {string} file @param {string} claude */
    function hold(file, claude) {
        holders.delete(file);
        holders.set(file, claude);
        for (const old of [...holders.keys()].slice(0, -HOLDERS_KEPT))
            holders.delete(old);
        keep(localStorage, HOLDERS_KEY, JSON.stringify([...holders]));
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
        feed.stateWatch?.cancel();
        feed.stateWatch = null;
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
            cx.spawn((cx) => watchState(file, turn, cx));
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
                    if (text !== undefined)
                        feed.hisReactions = reactionRowsOf(text);
                }),
            );
            let reader = createReader(doorTo(file));
            feed.reader = reader;
            feed.pages = createPages(reader);
            const dir = file.slice(0, file.lastIndexOf('/'));
            const name = file.slice(dir.length + 1);
            // the wait is armed before each read, so a line written while one runs is never missed
            let watch = watchMade(dir);
            feed.watch = watch;
            // after a burst of mod reloads herdr may never answer a read (FRM-717): a fresh reader tries once more,
            // since the lost read holds the old one's turn for good, then the chat says so
            if (!(await isAnswered(cx, pull(reader, cx)))) {
                if (feed.reader !== reader) return;
                feed.pages?.close();
                reader = createReader(doorTo(file));
                feed.reader = reader;
                feed.pages = createPages(reader);
                if (!(await isAnswered(cx, pull(reader, cx)))) {
                    if (feed.reader !== reader) return;
                    // a late answer to a dropped reader draws nothing: pull keeps only the shown reader's lines
                    feed.pages?.close();
                    feed.reader = null;
                    feed.pages = null;
                    throw new Error('herdr gave no answer to the read, twice');
                }
            }
            // a switch during the first read: the thread now shown is another opening's, never marked read from here
            if (feed.reader !== reader) return;
            feed.isRead = true;
            cx.notify();
            await restorePlace(reader, cx);
            if (feed.reader !== reader) return;
            readUp(0, cx);
            while (feed.reader === reader) {
                const changed = await watch;
                if (feed.reader !== reader) return;
                watch = watchMade(dir);
                feed.watch = watch;
                if (
                    !changed.some((path) => path === dir || path.endsWith(name))
                )
                    continue;
                // one failed read says so and keeps watching: the next change reads again
                try {
                    await pull(reader, cx);
                } catch (error) {
                    if (feed.reader !== reader) return;
                    feed.error = readError(error);
                    cx.notify();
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
     * @param {ReturnType<typeof createReader>} reader
     * @param {Context} cx
     */
    async function pull(reader, cx) {
        const { lines, isRestart } = await reader.readNew();
        if (feed.reader !== reader) return;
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
        const arrived = deps.model.rows
            .filter((r) => added.has(r.id) && r.kind === 'mine' && !r.isWaiting)
            .map((r) => ({
                at: r.at,
                isJoin: Boolean(r.isJoin),
                text: r.text,
            }));
        if (arrived.length && feed.file) {
            deps.sendPath.showSettled(
                deps.sendPath.magic.arrived(feed.file, arrived),
                cx,
            );
            if (deps.notes.arrived(feed.file, arrived)) deps.notesChanged(cx);
        }
        // a reply that grew may hold more matches
        if (
            (changed.length || removed || isRestart) &&
            deps.findBar.find.state.isOpen
        )
            deps.findBar.find.recount(
                deps.rows.shown(deps.model.rows, deps.look()),
            );
        if (changed.length || removed || isRestart || hadError) cx.notify();
    }

    /** the shown thread's waiting notes, by its state as last read @param {Context} cx */
    function settleNotes(cx) {
        const { file, stateTurn } = feed;
        if (!file) return;
        cx.spawn(async (cx) => {
            const isChanged = await deps.notes.settle(file);
            if (isChanged && feed.stateTurn === stateTurn)
                deps.notesChanged(cx);
        });
    }

    /**
     * the shown thread's state, read at each change of the state folder: its joins settle the quill's mark and
     * the notes
     * @param {string} file the thread's transcript
     * @param {number} turn the opening this watch belongs to
     * @param {Context} cx
     */
    async function watchState(file, turn, cx) {
        const dir = `${home()}/${STATE_DIR}`;
        /** undefined when it could not be read @param {string} path */
        const readJson = (path) =>
            readTextFile(path)
                .then((text) => JSON.parse(text ?? 'null'))
                .catch(() => undefined);
        const sid = sidOf(file);
        while (feed.stateTurn === turn) {
            // armed before the read, so a change during it is never missed
            const watch = watchFolder(dir);
            feed.stateWatch = watch;
            const [state, fleet] = await Promise.all([
                readJson(`${dir}/${sid}.json`),
                readJson(`${dir}/fleet.json`),
            ]);
            if (feed.stateTurn !== turn) return;
            // a read that failed says nothing of the thread: what it said before stands until the next change
            if (state === undefined) {
                await watch;
                continue;
            }
            deps.sendPath.takeJoins(state?.joins ?? null);
            feed.isStateRead = true;
            const band = {
                fleet: fleet ?? null,
                thread: state
                    ? {
                          context:
                              typeof state.ctx === 'number' ? state.ctx : null,
                          hot: state.hot ?? null,
                          sid,
                          taken: Number(state.bandTaken) || 0,
                          wind: state.wind ?? null,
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
            await watch;
        }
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
        const dir = `${home()}/${folder}`;
        const path = `${dir}/${sidOf(file)}.jsonl`;
        let seen = '';
        while (feed.stateTurn === turn) {
            // armed before the read, so a change during it is never missed
            const watch = watchMade(dir);
            take(undefined, watch);
            const text = await readTextFile(path).catch(() => null);
            if (feed.stateTurn !== turn) return;
            if ((text ?? '') !== seen) {
                seen = text ?? '';
                take(text, watch);
                cx.notify();
            }
            await watch;
        }
    }

    /** each reply's paths that are on disk become links in it @param {Context} cx */
    function linkPaths(cx) {
        cx.spawn(async (cx) => {
            if (await deps.links.learn(deps.model.rows)) cx.notify();
        });
    }

    /** his messages' pictures get their files; each row draws its own once made @param {Context} cx */
    function makePictures(cx) {
        const pictures = deps.rows
            .shown(deps.model.rows, deps.look())
            .flatMap((r) => (r.kind === 'file' ? r.pictures : []));
        if (!pictures.some((p) => !deps.sent.relOf(p))) return;
        cx.spawn(async (cx) => {
            if (await deps.sent.make(pictures)) cx.notify();
        });
    }

    /**
     * after a reload of the mod: the message he was reading comes back to the top, read in from above if it must be
     * @param {ReturnType<typeof createReader>} reader
     * @param {Context} cx
     */
    async function restorePlace(reader, cx) {
        const place = placeOf(
            feed.file && localStorage.getItem(placeKey(feed.file)),
        );
        // a place on the start row would read every page back to it: the thread opens at its newest instead
        if (!place || place.id === START_ROW.id) return;
        // nor does the transcript hold a message that waited in the queue: it stood at the newest
        if (isWaitingId(place.id)) return;
        // a place on a row under a message is found through the message, the row the transcript holds
        const lineId = ownerOf(place.id);
        const pages = feed.pages;
        for (
            let page = 0;
            deps.model.indexOf(lineId) < 0 && page < PLACE_PAGES;
            page++
        ) {
            const read = pages?.next();
            if (!read) break;
            const lines = await read;
            if (feed.reader !== reader) return;
            deps.model.addEarlier(lines);
            deps.quill.learnSkills(lines);
        }
        makePictures(cx);
        linkPaths(cx);
        // the saved line may sit inside a folded row: the place is that row
        const at = deps.model.indexOf(lineId);
        const row = deps.model.rows[at];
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
        const { pages } = feed;
        const isEnough = () =>
            shownHeight() - from >= SCREENS_READ * deps.list.size().height;
        cx.spawn(async (cx) => {
            while (feed.pages === pages && !isEnough()) {
                const read = pages?.next();
                if (!read) return;
                const lines = await read.catch(() => null);
                if (feed.pages !== pages || !lines) return;
                landPage(lines, cx);
            }
        });
    }

    /** @param {string[]} lines an older page @param {Context} cx */
    function landPage(lines, cx) {
        const { height, place } = deps.list.placeNow();
        const firstId = deps.model.rows[0]?.id ?? '';
        // a file row under the row he reads counts its files from the row's top, which the page may grow
        const readText =
            deps.model.rows[deps.model.indexOf(ownerOf(place?.id ?? ''))]
                ?.text ?? '';
        deps.model.addEarlier(lines);
        // the page's last reply may join the first row: it keeps its lines and takes the page's id
        const first = deps.model.rows[deps.model.indexOf(firstId)];
        deps.quill.learnSkills(lines);
        // a page that drew nothing moves nothing: his scroll goes on under it
        if (
            (deps.model.rows[0]?.id ?? '') === firstId &&
            !feed.pages?.isStart()
        )
            return;
        makePictures(cx);
        linkPaths(cx);
        // the page's last reply joined the row he reads: that row took the page's id and grew above him
        const lineId = ownerOf(place?.id ?? '');
        const joined = deps.model.rows[deps.model.indexOf(lineId)];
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
                first && first.id !== firstId
                    ? { from: firstId, to: first.id }
                    : null,
            );
        cx.notify();
    }

    return {
        address: () => feed.address,
        error: () => feed.error,
        file: () => feed.file,
        /** the transcript that holds a conversation's quill now: its Claude may have moved on by a /clear since @param {string} file */
        fileNow: (file) => fileOf(holders.get(file) ?? '') ?? file,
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
        isOpening: () => feed.isOpening,
        isRead: () => feed.isRead,
        isStart: () => feed.pages?.isStart() ?? false,
        /** what the shown thread's state lists of its joins, undefined for any other and until it is read @param {string} file */
        joinsOf: (file) =>
            file === feed.file && feed.isStateRead
                ? deps.sendPath.joins()
                : undefined,
        /** older history above what he sees, asked as he nears its top @param {Context} cx */
        loadEarlier: (cx) => readUp(shownHeight(), cx),
        pid: () => feed.thread?.pid ?? null,
        /** the agent's reactions on the open thread's messages */
        reactions: () => feed.reactions,
        reader: () => feed.reader,
        settleNotes,
        shownAddress: () => feed.shownAddress,
        /** cc's «You should know» notes in the open thread */
        sideNotes: () => feed.sideNotes,
        /**
         * the thread is looked up again on a timer (a Claude whose session file came after its tab, or a /resume in
         * the same pane), and opened each time its pid or its conversation changes
         * @param {Context} cx
         */
        start(cx) {
            cx.timer.every(SHOWN_LOOK_MS, (later) =>
                showThread(feed.shownAddress, later),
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
