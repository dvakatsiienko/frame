import type { EngineInterface } from 'claude-code';

import {
    MAIN_ROLE,
    WING_ROLE,
    currentId,
    homeDir,
    selfRecord,
    sessionName,
} from './session-identity.ts';
import { partsShown } from './settings-store.ts';

// the main seat moved by `x thread rename --role` (FRM-596): x writes the thread records and a note per moved session at
// once, but a busy thread hears its prompt hook only at its next prompt and keeps its old live name until a /rename. this
// side tells the note at the thread's next tool step and renames the thread itself at its turn's end

// `seat-told:<sid>`: the note this session was told, by its write time and line, so a note x writes again (a switch
// back, the prompt hook having taken the one before) is told again
export const SEAT_TOLD = 'seat-told:';
// `seat-seen:<sid>`: the record name this session saw at its start or its last turn end; only a change of it renames,
// so a hand /rename that leaves the record as it was stays, and a rename that did not take is never retried
export const SEAT_SEEN = 'seat-seen:';
// x's note for a session (`seatNotePath`, x/go/thread_role.go), read here and never removed: clio's prompt hook stays its
// reader at the next prompt
const seatNoteFile = (home: string, sid: string) =>
    `${home}/.local/state/clio/seat-notes/${sid}`;
// one key per name: spacing, a joiner or a variation selector never tells two names apart (x's `sameName`)
const nameKey = (name: string) => name.replace(/\s|\u200d|\ufe0f/gu, '');

// the note this step has not told yet; the caller marks it told once the line is on its way, so a step that throws
// before that tells it at the next
export async function seatNoteStep($: EngineInterface) {
    const sid = await currentId($);
    const home = await homeDir($).catch(() => undefined);
    if (!sid || !home || !(await partsShown($))('stash.seat')) return undefined;
    const file = seatNoteFile(home, sid);
    const line = (await $.fs.read(file).catch(() => '')).trim();
    if (!line) return undefined;
    const at = (await $.fs.stat(file).catch(() => undefined))?.mtimeMs ?? 0;
    const note = `${at} ${line}`;
    if ((await $.store.get(SEAT_TOLD + sid).catch(() => undefined)) === note)
        return undefined;
    return {
        line: `🪑 the main seat moved while you worked: ${line}. read your role from that line before your next step`,
        note,
        sid,
    };
}
export async function markSeatTold(
    $: EngineInterface,
    told: { note: string; sid: string } | undefined,
) {
    if (told) await $.store.set(SEAT_TOLD + told.sid, told.note);
}

// a seat thread's record name at its start, so a switch in its first turn renames at that turn's end
export async function seeSeat($: EngineInterface) {
    const sid = await currentId($);
    if (!sid || !(await partsShown($))('stash.seat')) return;
    const record = await selfRecord($);
    if (
        !record?.display ||
        (record.role !== MAIN_ROLE && record.role !== WING_ROLE)
    )
        return;
    if ((await $.store.get(SEAT_SEEN + sid)) === undefined)
        await $.store.set(SEAT_SEEN + sid, record.display);
}

// a seat's thread whose record moved since its last turn end, while its live name lags it, renames itself; cc runs
// the command once the session is idle. the first turn end only notes the record
export async function followSeatName($: EngineInterface) {
    const sid = await currentId($);
    if (!sid || !(await partsShown($))('stash.seat')) return;
    const record = await selfRecord($);
    const display = record?.display;
    if (!display || (record.role !== MAIN_ROLE && record.role !== WING_ROLE))
        return;
    const seen = await $.store.get(SEAT_SEEN + sid);
    if (seen === display) return;
    await $.store.set(SEAT_SEEN + sid, display);
    const live = await sessionName($);
    if (
        seen === undefined ||
        (live !== undefined && nameKey(live) === nameKey(display))
    )
        return;
    await $.command.run({ args: display, command: 'rename' });
}

// a /clear leaves no seat key behind; a quit keeps both, so a thread resumed after a switch renames at its first turn end
// and is never told an old note again (the start's prune takes them a week on)
export async function forgetSeat(
    $: EngineInterface,
    sid: string,
    isExit: boolean,
) {
    if (isExit) return;
    await $.store.delete(SEAT_TOLD + sid).catch(() => undefined);
    await $.store.delete(SEAT_SEEN + sid).catch(() => undefined);
}
