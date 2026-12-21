// the notes he writes on words he selected, the one owner of them: each thread's kept in the mod's store, its rows in the
// thread's join file written, rewritten and taken back here. it holds no herdr call: the view hands it the doors and
// tells it what the thread's state and transcript say

import { gradeOf } from './grades.js';
import {
    appendJoin,
    joinKindOf,
    joinStatus,
    joinedTexts,
    retextJoin,
    takeOutJoin,
} from './joins.js';
import {
    contentOf,
    isBehind,
    isEmpty,
    isInFile,
    isLocked,
    isOverlapping,
    isUnsent,
    lineOf,
    newNote,
    nextNote,
    pastText,
} from './note-states.js';
import { NO_WHY, THUMBS, quoteOf, shortId } from './note-text.js';
import { joinedWords } from './row-model.js';
import { sidOf } from './thread.js';

/** @typedef {import('./note-states.js').Note} Note */
/** @typedef {import('./note-states.js').NoteEvent} NoteEvent */
/** @typedef {import('./note-states.js').Passage} Passage */
/** @typedef {import('./magic.js').Joins} Joins what the thread's state lists of its joins */

export const NOTES = 'notes:';
export const JOINS_OFF = 'joins are off for this thread: ⌘ + ⏎ sends it now';
/** why a draft he did not open is there: a turn took the note he was typing in */
export const NEW_NOTE = 'it joined first, this is a new note';
const JOINED_FIRST = 'it joined the turn first';
const HELD = 'its file was held, try again';
// his keys are down until they rest this long: the box writes the row itself then, a settle never under them
const TYPING_MS = 1000;

/** an empty draft is drawn while its box is open, and leaves no record @param {Note} note */
const isEmptyDraft = (note) => note.state === 'draft' && isEmpty(note);

/** what the thread's row of a line holds; the reader takes the stash's «»\n«» between two for the next one's start @param {string} line */
const drawnOf = (line) => joinedWords(line.split('»\n«')[0] ?? '');

/**
 * @param {object} doors
 * @param {import('./joins.js').JoinIo} doors.io
 * @param {string} doors.dir the join files' folder
 * @param {{ getItem: (key: string) => string | null, setItem: (key: string, text: string) => void, removeItem: (key: string) => void }} doors.store
 * @param {() => string} doors.newId
 * @param {(thread: string) => Joins | null | undefined} doors.joinsOf what the thread's state lists of its joins now: null, joins are off for it; undefined, its state is not read
 * @param {(thread: string, words: string) => Promise<string[] | null>} doors.linesWith the lines of a transcript that hold the words, null when it could not be searched
 * @param {(line: string) => void} doors.logTrial one line of the trial's record
 * @param {(id: string, line: import('./grades.js').GradeLine | null) => Promise<boolean>} doors.keepGrade a graded note's raw line into the grades file, null out of it
 * @param {(thread: string, id: string, next: Note, cut: number) => void} doors.movedOn the words a turn did not get of a note are a new one, `cut` characters off their start
 */
export function createNotes({
    io,
    dir,
    store,
    newId,
    joinsOf,
    linesWith,
    logTrial,
    keepGrade,
    movedOn,
}) {
    /** @type {Map<string, Note[]>} */
    const threads = new Map();
    /** each note's file work under way: the next waits for it, so a take back never runs before its append @type {Map<string, Promise<unknown>>} */
    const work = new Map();
    /** notes looked for in their transcript now @type {Set<string>} */
    const searched = new Set();
    /** grades on their way to the grades file @type {Set<string>} */
    const keeping = new Set();
    /** threads with a grade a held file refused: any thread's settle tries them again @type {Set<string>} */
    const unkept = new Set();
    /** notes whose row would not take their words: asked again as the thread's state changes @type {Set<string>} */
    const refused = new Set();
    /** when he last typed in a note @type {Map<string, number>} */
    const typedAt = new Map();
    /** each list of a thread's notes, as the messages they are: every draw asks for each message of his @type {WeakMap<readonly Note[], Map<string, { quote: string, text: string, isJoined: boolean }>>} */
    const drawn = new WeakMap();

    /** @param {string} thread */
    function notesOf(thread) {
        const had = threads.get(thread);
        if (had) return had;
        /** @type {Note[]} */
        let read = [];
        try {
            const kept = JSON.parse(store.getItem(NOTES + thread) ?? '[]');
            if (Array.isArray(kept))
                read = kept.map((n) => nextNote(n, { type: 'reloaded' }));
        } catch {
            // a store that cannot be read shows none; the next note he keeps writes it anew
        }
        threads.set(thread, read);
        return read;
    }

    /** @param {string} thread @param {Note[]} notes */
    function keep(thread, notes) {
        threads.set(thread, notes);
        const kept = notes.filter((n) => !isEmptyDraft(n));
        try {
            if (kept.length)
                store.setItem(NOTES + thread, JSON.stringify(kept));
            else store.removeItem(NOTES + thread);
        } catch {
            // a store that refuses loses the note across a reload, never now
        }
    }

    /** @param {string} thread @param {string} id */
    const find = (thread, id) =>
        notesOf(thread).find((note) => note.id === id) ?? null;

    /** @param {string} thread @param {string} id @param {NoteEvent} event @returns {boolean} whether the note changed */
    function tell(thread, id, event) {
        const note = find(thread, id);
        if (!note) return false;
        const now = nextNote(note, event);
        if (now === note) return false;
        keep(
            thread,
            notesOf(thread).map((n) => (n.id === id ? now : n)),
        );
        // what he typed or pressed past what the thread got is a new note's: his words, his thumb
        const lostGrade =
            isLocked(now) && note.grade && now.grade !== note.grade
                ? note.grade
                : null;
        if (isLocked(now) && (now.text !== note.text || lostGrade))
            addAfter(thread, id, note.text, lostGrade);
        return true;
    }

    /**
     * the words he typed past a note the thread has: a draft of their own on the same passage
     * @param {string} thread @param {string} id @param {string} text all he typed
     * @param {import('./note-states.js').Grade | null} [grade] a thumb he pressed past what the thread got
     * @returns {boolean} whether there were any
     */
    function addAfter(thread, id, text, grade = null) {
        const note = find(thread, id);
        const past = note ? pastText(note.text, text) : '';
        if (!note || (!past && !grade)) return false;
        const next = {
            ...newNote(note.passage, newId(), { reason: NEW_NOTE, text: past }),
            grade,
        };
        keep(thread, [...notesOf(thread), next]);
        movedOn(thread, id, next, text.length - past.length);
        return true;
    }

    /** @param {string} thread */
    const fileOf = (thread) => `${dir}/${sidOf(thread)}.jsonl`;

    /** a note's file work, after what it has under way @template T @param {string} id @param {() => Promise<T>} run @returns {Promise<T>} */
    function after(id, run) {
        const next = (work.get(id) ?? Promise.resolve()).then(run, run);
        const held = next.catch(() => {});
        work.set(id, held);
        held.then(() => {
            if (work.get(id) === held) work.delete(id);
        });
        return next;
    }

    /**
     * its trial line, and a grade's raw line, once the thread has it, once; `at` is when the transcript shows it joined,
     * now when only the join file's state says so @param {string} thread @param {string} id @param {number | null} [at]
     */
    function log(thread, id, at = null) {
        const note = find(thread, id);
        if (!note) return;
        const isFirst = !note.isLogged;
        tell(thread, id, { at: at ?? io.now(), type: 'logged' });
        keepGradeOf(thread, id);
        if (!isFirst) return;
        const parts = note.passage.parts.map((p) => p.words);
        const quote = quoteOf(parts);
        const line = note.said.at(-1)?.line ?? lineOf(note);
        logTrial(
            JSON.stringify({
                at: new Date(io.now()).toISOString(),
                isCut: quote.endsWith('…') && !parts.at(-1)?.endsWith('…'),
                note: note.text,
                quote,
                short: shortId(note.passage.row.id),
                sid: sidOf(thread),
                size: line.length,
            }),
        );
    }

    /**
     * a grade's raw line into the grades file once the thread has it, and again by its id when what the thread got turns
     * out other than what was written (a turn's own line read late); a held file leaves it for the next settle of any
     * thread, so none is lost (wisphunter and the 🔎, 26 Nov)
     * @param {string} thread @param {string} id
     */
    function keepGradeOf(thread, id) {
        const note = find(thread, id);
        if (!note?.isLogged || keeping.has(id)) return;
        const at = new Date(note.loggedAt ?? io.now()).toISOString();
        const grade = gradeOf(note, thread, at);
        const as = grade ? JSON.stringify(grade) : null;
        // a plain note never written leaves the file alone; one the thread got plain after all takes its line out
        if ((note.keptGrade ?? null) === as) return;
        keeping.add(id);
        after(id, async () => {
            if (await keepGrade(id, grade))
                tell(thread, id, { as, type: 'gradeKept' });
            else unkept.add(thread);
        })
            .catch(() => unkept.add(thread))
            .finally(() => keeping.delete(id));
    }

    /** @param {string} thread @param {Note} note */
    function isTaken(thread, note) {
        const joins = joinsOf(thread);
        return Boolean(
            note.joinId &&
                (joins?.taken?.includes(note.joinId) ||
                    joins?.joined?.includes(note.joinId)),
        );
    }

    /**
     * a waiting note's row out of the join file; not once a turn took it, before or while the file was written
     * @param {string} thread @param {Note} note @returns {Promise<string | null>} why it stays, null when it is out
     */
    async function takeRowBack(thread, note) {
        if (!note.joinId || isTaken(thread, note)) return JOINED_FIRST;
        const answer = await takeOutJoin(io, fileOf(thread), note.joinId);
        if (answer === 'held') return HELD;
        const now = find(thread, note.id);
        const isOut =
            answer === 'written' &&
            now?.state === 'waiting' &&
            now.joinId === note.joinId &&
            !isTaken(thread, note);
        return isOut ? null : JOINED_FIRST;
    }

    /** it went as the send a reload cut short: its row leaves the file @param {string} thread @param {string} id */
    function sentFirst(thread, id) {
        const isChanged = tell(thread, id, { type: 'sentFirst' });
        takeSentRow(thread, id);
        log(thread, id);
        return isChanged;
    }

    /** a sent note's row out of the join file; a held file keeps its id for the next settle @param {string} thread @param {string} id */
    function takeSentRow(thread, id) {
        after(id, async () => {
            const note = find(thread, id);
            if (note?.state !== 'sent' || !note.joinId) return;
            const answer = await takeOutJoin(io, fileOf(thread), note.joinId);
            if (answer !== 'held') tell(thread, id, { type: 'rowOut' });
        }).catch(() => {});
    }

    /** the thread's state lists the note's row nowhere, a minute after it was written @param {string} thread @param {Note} note */
    function isLost(thread, note) {
        const now = find(thread, note.id);
        const joins = joinsOf(thread);
        // another thread is shown by now: this one's notes settle as it is opened again
        if (joins === undefined || !now?.joinId) return false;
        return (
            isInFile(now) &&
            !isTaken(thread, now) &&
            joinStatus(joins, now.joinId, now.writtenAt, io.now()) ===
                'not taken'
        );
    }

    /** each message a note was written as, by its words as drawn @param {string} thread */
    function drawnNotes(thread) {
        const notes = notesOf(thread);
        let byText = drawn.get(notes);
        if (!byText) {
            byText = new Map();
            for (const n of notes)
                if (n.state === 'joined' || n.state === 'sent')
                    for (const s of n.said)
                        byText.set(drawnOf(s.line), {
                            isJoined: n.state === 'joined',
                            quote: quoteOf(n.passage.parts.map((p) => p.words)),
                            // a grade sent as its own message reads as one: its thumb, its why
                            text: n.grade
                                ? `${THUMBS[n.grade]} ${n.text.trim() || NO_WHY}`
                                : n.text,
                        });
            drawn.set(notes, byText);
        }
        return byText;
    }

    return {
        addAfter,
        /**
         * his messages the transcript just added: a note whose line is one of them has joined, or its prompt has landed.
         * one older than the note is another's with the same words
         * @param {string} thread @param {readonly { at: string | null, text: string, isJoin?: boolean }[]} rows `isJoin`: words
         *   that joined a turn, never a prompt
         * @returns {boolean} whether a note changed
         */
        arrived(thread, rows) {
            let isChanged = false;
            for (const note of notesOf(thread)) {
                if (!note.said.length) continue;
                const since = rows.filter(
                    (r) => r.at !== null && Date.parse(r.at) >= note.writtenAt,
                );
                const prompts = since
                    .filter((r) => !r.isJoin)
                    .map((r) => r.text);
                if (
                    note.state === 'waiting' &&
                    note.cutSend &&
                    prompts.includes(drawnOf(note.cutSend.line))
                ) {
                    isChanged = sentFirst(thread, note.id) || isChanged;
                    continue;
                }
                const isJoin = isInFile(note) || note.state === 'joined';
                const kin = since.filter((r) => Boolean(r.isJoin) === isJoin);
                /** @type {string | null} */
                let at = null;
                const said = [...note.said].reverse().find((s) => {
                    at =
                        kin.find((r) => r.text === drawnOf(s.line))?.at ?? null;
                    return at !== null;
                });
                if (!said) continue;
                const isNew = tell(
                    thread,
                    note.id,
                    isJoin
                        ? { line: said.line, type: 'arrived' }
                        : { type: 'landed' },
                );
                isChanged = isNew || isChanged;
                log(thread, note.id, at === null ? null : Date.parse(at));
            }
            return isChanged;
        },
        /** his thumb on a note: the lit one again is none; a waiting note's row takes it as `write` runs @param {string} thread @param {string} id @param {import('./note-states.js').Grade} grade @returns {boolean} whether the note changed */
        graded: (thread, id, grade) =>
            tell(thread, id, { grade, type: 'graded' }),
        /** its row has not his last words, and would not take them @param {string} id */
        isRefused: (id) => refused.has(id),
        /** @param {string} thread @param {string} id @param {number} back @returns {Promise<string | null>} why it did not join, null when it did */
        join(thread, id, back) {
            const note = find(thread, id);
            if (note?.state !== 'draft' || isEmpty(note))
                return Promise.resolve(null);
            if (joinsOf(thread) === null) return Promise.resolve(JOINS_OFF);
            const joinId = newId();
            tell(thread, id, { at: io.now(), back, joinId, type: 'queued' });
            const line = lineOf(/** @type {Note} */ (find(thread, id)));
            return after(id, async () => {
                if (
                    await appendJoin(
                        io,
                        fileOf(thread),
                        joinId,
                        line,
                        joinKindOf(note),
                    )
                )
                    return null;
                // a cut send that landed meanwhile made it sent: no row of it to give back
                const now = find(thread, id);
                if (now?.state !== 'waiting' || now.joinId !== joinId)
                    return null;
                const reason = 'not joined: its file was held, try again';
                tell(thread, id, { reason, type: 'takenBack' });
                return reason;
            });
        },
        /** herdr took the prompt of a note @param {string} thread @param {string} id */
        landed: (thread, id) => tell(thread, id, { type: 'landed' }),
        /** a 👎🏼's level; halt is none @param {string} thread @param {string} id @param {import('./note-states.js').Level} level @returns {boolean} whether the note changed */
        levelSet: (thread, id, level) =>
            tell(thread, id, { level, type: 'levelSet' }),
        /**
         * the note a message of his is, by the lines written for it: one the thread has, joined or sent; a message that
         * only reads like one is his words as typed
         * @param {string} thread @param {string} text the message's words as drawn
         * @returns {{ quote: string, text: string, isJoined: boolean } | null}
         */
        noteOf(thread, text) {
            return drawnNotes(thread).get(text) ?? null;
        },
        /** the thread's notes, in the order he made them @param {string} thread @returns {readonly Note[]} */
        of: notesOf,
        /**
         * the note on these words, or a new one: an unsent note that shares some of them comes back
         * @param {string} thread @param {Passage} passage @param {(id: string) => string} [rowOf] the row that holds a message's line now
         * @returns {Note}
         */
        open(thread, passage, rowOf) {
            // the newest, of two on the same words
            const had = [...notesOf(thread)]
                .reverse()
                .find(
                    (n) =>
                        isUnsent(n) && isOverlapping(n.passage, passage, rowOf),
                );
            if (had) return had;
            const note = newNote(passage, newId());
            keep(thread, [...notesOf(thread), note]);
            return note;
        },
        /** his × pulled a sent note out of Claude Code's queue: it is his draft again @param {string} thread @param {string} line @returns {boolean} whether one was */
        pulled(thread, line) {
            const note = notesOf(thread).find(
                (n) =>
                    (n.state === 'sent' || n.state === 'sending') &&
                    n.said.at(-1)?.line.trim() === line.trim(),
            );
            return Boolean(
                note && tell(thread, note.id, { type: 'takenBack' }),
            );
        },
        /**
         * it goes as a prompt of its own: its waiting row leaves the file first. the caller sends the line
         * @param {string} thread @param {string} id @param {number} back
         * @returns {Promise<{ line: string } | { reason: string | null }>}
         */
        release(thread, id, back) {
            return after(id, async () => {
                const note = find(thread, id);
                if (!note || isEmpty(note)) return { reason: null };
                if (isLocked(note)) {
                    const isOwn = isInFile(note) || note.state === 'joined';
                    return { reason: isOwn ? JOINED_FIRST : null };
                }
                if (note.state === 'waiting') {
                    const reason = await takeRowBack(thread, note);
                    if (reason) return { reason };
                    tell(thread, id, { type: 'takenBack' });
                }
                tell(thread, id, { at: io.now(), back, type: 'pushed' });
                const sent = find(thread, id);
                return sent ? { line: lineOf(sent) } : { reason: null };
            });
        },
        /** the send did not go, or its × pulled it back @param {string} thread @param {string} id @param {string} [reason] */
        returned: (thread, id, reason) =>
            tell(thread, id, { reason, type: 'takenBack' }),
        /**
         * where the waiting notes stand, by the thread's state; one it lists nowhere is joined if the transcript holds its
         * line, else his draft again
         * @param {string} thread
         * @returns {Promise<boolean>} whether a note changed
         */
        async settle(thread) {
            let isChanged = false;
            /** @type {Promise<boolean>[]} */
            const writes = [];
            for (const other of [...unkept]) {
                unkept.delete(other);
                if (other === thread) continue;
                for (const note of notesOf(other))
                    if (note.state === 'sent' || note.state === 'joined')
                        keepGradeOf(other, note.id);
            }
            for (const { id } of notesOf(thread)) {
                const note = find(thread, id);
                const joins = joinsOf(thread);
                if (note?.state === 'sent' && note.joinId)
                    takeSentRow(thread, id);
                if (note?.state === 'sent' || note?.state === 'joined')
                    keepGradeOf(thread, id);
                if (!note?.joinId || !isInFile(note)) continue;
                const isRested =
                    refused.has(id) ||
                    io.now() - (typedAt.get(id) ?? 0) >= TYPING_MS;
                if (isBehind(note) && isRested && !work.has(id))
                    writes.push(write(thread, id));
                const state = joinStatus(
                    joins,
                    note.joinId,
                    note.writtenAt,
                    io.now(),
                );
                if (state === 'joined') {
                    isChanged =
                        tell(thread, id, { type: 'arrived' }) || isChanged;
                    log(thread, id);
                } else if (joins?.taken?.includes(note.joinId))
                    isChanged =
                        tell(thread, id, { type: 'turnTook' }) || isChanged;
                else if (state === 'not taken' && !searched.has(id)) {
                    searched.add(id);
                    try {
                        isChanged = (await look(thread, note)) || isChanged;
                    } finally {
                        searched.delete(id);
                    }
                }
            }
            const written = await Promise.all(writes);
            return isChanged || written.includes(true);
        },
        /** Enter on a waiting note takes it back @param {string} thread @param {string} id @returns {Promise<string | null>} why it stays, null when it came back */
        takeBack(thread, id) {
            return after(id, async () => {
                const note = find(thread, id);
                if (note?.state !== 'waiting') return null;
                const reason = await takeRowBack(thread, note);
                if (!reason) tell(thread, id, { type: 'takenBack' });
                return reason;
            });
        },
        /** an empty draft leaves, its box closed @param {string} thread */
        tidy(thread) {
            const had = notesOf(thread);
            const kept = had.filter((n) => !isEmptyDraft(n));
            if (kept.length !== had.length) keep(thread, kept);
        },
        /** he typed in its box: the note keeps the words at once, `write` takes them to a waiting note's row @param {string} thread @param {string} id @param {string} text @returns {boolean} whether the note took them */
        typed(thread, id, text) {
            typedAt.set(id, io.now());
            return tell(thread, id, { text, type: 'typed' });
        },
        /** @param {string} thread @param {string} id @param {boolean} isWhole @returns {boolean} whether the note changed */
        wholeSet: (thread, id, isWhole) =>
            tell(thread, id, { isWhole, type: 'wholeSet' }),
        /**
         * a prompt of his without the joined notes the stash folded on top of it: each has a note row of its own
         * @param {string} thread @param {string} text @returns {string}
         */
        withoutNotes(thread, text) {
            // asked for each message at every draw
            if (!text.includes('dima on "')) return text;
            let rest = text;
            for (const [line, note] of drawnNotes(thread))
                if (note.isJoined) rest = rest.replace(`${line}\n\n`, () => '');
            return rest;
        },
        write,
    };

    /**
     * a waiting note's row takes the words it holds by now; an emptied one comes back
     * @param {string} thread @param {string} id @returns {Promise<boolean>} whether the row has them
     */
    function write(thread, id) {
        return after(id, async () => {
            const note = find(thread, id);
            if (note?.state !== 'waiting' || !note.joinId)
                return note?.state === 'draft';
            refused.delete(id);
            if (!isBehind(note)) return true;
            if (isEmpty(note)) {
                const reason = await takeRowBack(thread, note);
                if (reason) refused.add(id);
                return !reason && tell(thread, id, { type: 'takenBack' });
            }
            const content = contentOf(note);
            const isWritten =
                !isTaken(thread, note) &&
                (await retextJoin(
                    io,
                    fileOf(thread),
                    note.joinId,
                    lineOf(note),
                    joinKindOf(note),
                ));
            if (isWritten) tell(thread, id, { ...content, type: 'rewritten' });
            else refused.add(id);
            return isWritten;
        }).catch(() => {
            refused.add(id);
            return false;
        });
    }

    /** a note the state lists nowhere, looked for in its transcript @param {string} thread @param {Note} note */
    async function look(thread, note) {
        const head = `(${note.passage.row.kind === 'mine' ? 'message' : 'reply'} ${shortId(note.passage.row.id)}`;
        const lines = await linesWith(thread, head);
        if (!lines) return false;
        const texts = lines.flatMap((line) => {
            try {
                const entry = JSON.parse(line);
                const at = Date.parse(entry.timestamp);
                return at >= note.writtenAt
                    ? joinedTexts(entry).map((text) => ({ at, text }))
                    : [];
            } catch {
                return [];
            }
        });
        /** @type {number | null} */
        let at = null;
        const said = [...note.said].reverse().find((s) => {
            at =
                texts.find((t) => drawnOf(t.text) === drawnOf(s.line))?.at ??
                null;
            return at !== null;
        });
        if (said) {
            const isNew = tell(thread, note.id, {
                line: said.line,
                type: 'arrived',
            });
            log(thread, note.id, at);
            return isNew;
        }
        // its row leaves the file before his words are his again, so a stash that comes back never hands it in late
        return after(note.id, async () => {
            if (!note.joinId || !isLost(thread, note)) return false;
            const answer = await takeOutJoin(io, fileOf(thread), note.joinId);
            return (
                answer !== 'held' &&
                isLost(thread, note) &&
                tell(thread, note.id, {
                    reason: 'not taken, still yours',
                    type: 'takenBack',
                })
            );
        });
    }
}
