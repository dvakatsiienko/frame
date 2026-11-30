import type { EngineInterface } from 'claude-code';

import {
    MAIN_ROLE,
    WING_ROLE,
    currentId,
    selfRecord,
    sessionName,
} from './session-identity.ts';
import { partsShown } from './settings-store.ts';

// the main seat moved by `x thread rename --role` (FRM-596): x writes the thread records and a note per moved session at
// once, but a busy thread hears its prompt hook only at its next prompt and keeps its old live name until a /rename. this
// side tells the note at the thread's next tool step and renames the thread itself at its turn's end

// `seat-told:<sid>`: the note line this session was told; gone with the note, so the next switch's line is told again
const SEAT_TOLD = 'seat-told:';
// `seat-seen:<sid>`: the record name this session last saw at a turn end; only a change of it renames, so a hand
// /rename that leaves the record as it was stays, and a rename that did not take is never retried
const SEAT_SEEN = 'seat-seen:';
// x's note for a session (`seatNotePath`, x/go/thread_role.go), read here and never removed: clio's prompt hook stays its
// reader at the next prompt
const seatNoteFile = (home: string, sid: string) =>
    `${home}/.local/state/clio/seat-notes/${sid}`;
// one key per name: spacing, a joiner or a variation selector never tells two names apart (x's `sameName`)
const nameKey = (name: string) => name.replace(/\s|\u200d|\ufe0f/gu, '');

export async function seatNoteStep($: EngineInterface) {
    const sid = await currentId($);
    const home = await $.env.get('HOME').catch(() => undefined);
    if (!sid || !home || !(await partsShown($))('stash.seat')) return [];
    const line = (
        await $.fs.read(seatNoteFile(home, sid)).catch(() => '')
    ).trim();
    const told = await $.store.get(SEAT_TOLD + sid).catch(() => undefined);
    if (!line) {
        if (told !== undefined) await $.store.delete(SEAT_TOLD + sid);
        return [];
    }
    if (told === line) return [];
    await $.store.set(SEAT_TOLD + sid, line);
    return [
        `🪑 the main seat moved while you worked: ${line}. read your role from that line before your next step`,
    ];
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

// a conversation that ends leaves no seat key behind
export async function forgetSeat($: EngineInterface, sid: string) {
    await $.store.delete(SEAT_TOLD + sid).catch(() => undefined);
    await $.store.delete(SEAT_SEEN + sid).catch(() => undefined);
}
