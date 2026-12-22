import type { EngineInterface } from 'claude-code';

import { pressTicks } from './rules.ts';

// dima's ticks: x-mod-stash writes them into its own $.state from his 🛎️ press alone, and any plugin reads another's
// value while only its owner writes it — so no Bash, Edit, Write or orbit op can forge one, and it is this session's
// own (FRM-427)
const TICKS = { key: 'ticks', plugin: 'x-mod-stash' } as const;
const SPENT = { key: 'spent', plugin: 'x-mod-guard' } as const;
// a tick counts for 2 h: a yes for this afternoon's push never unlocks tonight's (dima's o2)
const TICK_MS = 2 * 60 * 60 * 1000;
// a tick is spent per use: `scope` names what it authorized (a command, a pr, a sign), so one ask quoting a guarded
// command and a pr carries both once. it is spent as it is found, so a call beside it never finds it free; a use counts
// only when its command runs, so a refusal or a failed run hands it back for the retry (three re-ticks on 2026-11-05)
// the ask quotes the whole guarded command in one backtick span, spacing aside, never only a target its refusal names
// (dima's tick on the sixth sense's ask, 2026-10-28: `git push origin main` never unlocks `git push --mirror origin`)
const spaced = (text: string) => text.trim().replace(/\s+/g, ' ');
export const guardedOf = (command: string) =>
    spaced(command.replace(/\s#\s*dima-ok:.*$/, ''));
export const quotesCommand = (command: string) => (t: Tick) =>
    t.targets.some((q) => spaced(q) === guardedOf(command));
// markAt: the time x-mod-stash marked the press's ask, so spending the press spends the mark that stands for it once
// x-herdr-orbit prunes the press (12b's live click: his one press ran the brake twice)
export type Tick = {
    id: string;
    text: string;
    targets: string[];
    at: number;
    markAt?: number;
};
// his presses on x-herdr-orbit for this session (FRM-544 slice 1, reversing FRM-552's decision 4 on his word); no rule
// keeps an agent's write out of that folder since FRM-581, the check below is what stands; a file that cannot be read is no tick
async function herdrPresses($: EngineInterface) {
    const sid = await $.session.id().catch(() => undefined);
    const home = await $.env.get('HOME').catch(() => undefined);
    if (!sid || !home) return { asks: [], text: '' };
    const text = await $.fs
        .read(`${home}/.claude/shelf/orbit-ticks/${sid}.jsonl`)
        .catch(() => '');
    const { value: orbit } = await $.state
        .get(STASH_ORBIT)
        .catch(() => ({ value: undefined }));
    return { asks: orbit?.asks ?? [], text };
}
type Recorded = Tick & { pressedAt?: number };
type Presses = Awaited<ReturnType<typeof herdrPresses>>;
function herdrTicks({ asks, text }: Presses): Recorded[] {
    // a press counts only while this session's own orbit, x-mod-stash's owner-written `$.state`, holds that ask with its
    // text and his accepted mark: his take-back on the seat board ends it, and a press a forged store aimed here
    // matches no ask of this seat's that he accepted (wisphunter on 15a31816)
    // a press carrying a pick holds only while the ask still has it: a follow that swaps the pick after his press
    // never moves his tick to the new command (FRM-661)
    const pressed = pressTicks(text).flatMap((t) => {
        const a = asks.find(
            (a) =>
                `herdr:${a.id}` === t.id &&
                a.text === t.text &&
                (t.pick === undefined || a.pick === t.pick) &&
                a.mark === 'accepted',
        );
        if (!a) return [];
        return typeof a.markedAt === 'number'
            ? [{ ...t, markAt: a.markedAt }]
            : [t];
    });
    // x-herdr-orbit prunes a press from the file once x-mod-stash has taken it, so his next press there drops it: the
    // accepted mark x-mod-stash kept from it stands for the press, at the time it was marked (wing 1's o13, 19:08)
    const marked = asks.flatMap((a) =>
        a.mark === 'accepted' &&
        a.isHerdrMark &&
        typeof a.markedAt === 'number' &&
        !pressed.some((t) => t.id === `herdr:${a.id}`) &&
        // a press there at or past the mark is read above, or a ↩️ that takes it back (FRM-661: a swapped pick)
        !pressedSince(text, a.id, a.markedAt)
            ? pressTicks(
                  JSON.stringify({
                      at: a.markedAt,
                      id: a.id,
                      pick: a.pick,
                      text: a.text,
                      verdict: 'tick',
                  }),
              )
            : [],
    );
    return [...pressed, ...marked];
}
// an untick or a 🔁 there since a recorded tick's own press takes that tick back, a tick after it being another one: the
// ticked command's own call may be the one that would read it, so the record still stands (FRM-768)
const isTakenBack = (t: Recorded, { asks, text }: Presses) =>
    pressedSince(
        text,
        t.id,
        t.pressedAt ?? asks.find((a) => a.id === t.id)?.pressedAt ?? t.at,
        (verdict) => verdict === 'untick' || verdict === 'replay',
    );
const pressedSince = (
    text: string,
    id: string,
    at: number,
    isCounted = (_verdict: unknown) => true,
) =>
    text.split('\n').some((line) => {
        try {
            const p = JSON.parse(line) as Record<string, unknown>;
            return (
                p.id === id &&
                typeof p.at === 'number' &&
                p.at >= at &&
                isCounted(p.verdict)
            );
        } catch {
            return false;
        }
    });
const STASH_ORBIT = { key: 'orbit', plugin: 'x-mod-stash' } as const;
export async function tickFor(
    $: EngineInterface,
    scopeOf: string | ((tick: Tick) => string),
    covers: (tick: Tick) => boolean,
    spends: string[],
) {
    return spentQueue(() => takeTick($, scopeOf, covers, spends));
}
async function takeTick(
    $: EngineInterface,
    scopeOf: string | ((tick: Tick) => string),
    covers: (tick: Tick) => boolean,
    spends: string[],
) {
    const scope = (t: Tick) =>
        typeof scopeOf === 'string' ? scopeOf : scopeOf(t);
    const { value: recorded = [] } = await $.state
        .get(TICKS)
        .catch(() => ({ value: [] }));
    const presses = await herdrPresses($);
    const seatTicks = recorded.filter((t) => !isTakenBack(t, presses));
    const ticks: Recorded[] = [...seatTicks, ...herdrTicks(presses)];
    const spent = await readSpent($);
    const now = await $.clock.now();
    // one press, however it is read: a record made from a herdr press is spent as that press, and the press as the record
    const keys = (t: Recorded) => [
        ...[t.at, t.markAt]
            .filter((at) => at !== undefined)
            .map((at) => `${t.id}@${at}:${scope(t)}`),
        ...(t.pressedAt === undefined
            ? []
            : [`herdr:${t.id}@${t.pressedAt}:${scope(t)}`]),
    ];
    const tick = [...ticks].reverse().find(
        (t) =>
            // from his press, never from its record: its spent key goes at 2 h, and the record must be shut by then
            now - (t.pressedAt ?? t.at) <= TICK_MS &&
            t.at <= now &&
            covers(t) &&
            !keys(t).some((k) => spent.includes(k)),
    );
    if (!tick) return undefined;
    // x-mod-stash records a herdr press it absorbed as a tick of its own, and he may tick a ticked ask again: whatever
    // stands for one ask now is one word of his, spent together
    const used = ticks
        .filter((t) => askOf(t) === askOf(tick) && covers(t))
        .flatMap(keys)
        // what an earlier run spent stays spent, whatever this one hands back
        .filter((k) => !spent.includes(k));
    // a spend lives as long as its tick, never a count: the 51st spend once revived the 1st's word
    await writeSpent($, [
        ...spent.filter((k) => now - spentAt(k) <= TICK_MS),
        ...used,
    ]);
    spends.push(...used);
    return tick;
}

const askOf = (t: Tick) => t.id.replace(/^herdr:/, '');
const spentAt = (key: string) =>
    Number(key.split('@')[1]?.split(':')[0]) || Number.POSITIVE_INFINITY;
// a call that failed or was refused never spends his word: the retry passes on it
export async function unspend($: EngineInterface, spends: string[]) {
    if (!spends.length) return;
    await spentQueue(async () => {
        const spent = await readSpent($);
        await writeSpent(
            $,
            spent.filter((k) => !spends.includes(k)),
        );
    });
}
// a read of `$.state` inside one dispatch sees the moment it began, so one from before this process's last write never wins
let spentKept: { value: string[]; version: number } = { value: [], version: 0 };
async function readSpent($: EngineInterface) {
    const { value = [], version } = await $.state.get(SPENT);
    if (version >= spentKept.version) spentKept = { value, version };
    return spentKept.value;
}
async function writeSpent($: EngineInterface, value: string[]) {
    const { version } = await $.state.set(SPENT, value);
    spentKept = { value, version };
}
// twin serial — a copy lives in x-mod-holds and x-mod-stash; the twins lint keeps them equal
// one job at a time over a read-change-write that spans awaits: each waits for the one before, and a throw never stops
// the queue
export function serial() {
    let tail: Promise<unknown> = Promise.resolve();
    const locked = <T>(job: () => Promise<T>) => {
        const run = tail.then(job);
        tail = run.catch(() => undefined);
        return run;
    };
    const reset = () => {
        tail = Promise.resolve();
    };
    return Object.assign(locked, { reset });
}
// twin end
// parallel calls read and change the one list: each takes its turn
const spentQueue = serial();
// a quit or a /clear starts `$.state` over, and this copy with it
export function resetSpent() {
    spentKept = { value: [], version: 0 };
    spentQueue.reset();
}
