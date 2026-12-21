import type { EngineInterface } from 'claude-code';

import type { StashCap } from '../types/stash.d.ts';
import {
    PACE_KEYS,
    PACE_NEW_WINDOW,
    type PaceNumbers,
    type PaceRung,
    isPaceHeld,
    isPaceLineDue,
    isSameWindow,
    paceLine,
    paceRung,
} from './pace.ts';
import { TRANSCRIPT_TAIL, capOf } from './parse.ts';
import { isSeated, registry } from './roster.ts';
import {
    MAIN_ROLE,
    WING_ROLE,
    currentId,
    homeDir,
    selfRecord,
} from './session-identity.ts';
import { partsShown, readNumber } from './settings-store.ts';
import {
    type SubmitOutcome,
    isTurnBusy,
    oweBack,
    selfSubmit,
    setTurnAfk,
    turn,
} from './turn.ts';
import { paceMeterOf } from './usage.ts';
import { errorText, resetObject } from './util.ts';

// 💨 and ⏰, fleet-wide: keep-warm writes them, the wiring copies them into the fleet's shelf
export const AFK_KEY = 'afk';
// the waker: one global switch, off by default; when on, a session stopped on the 5h cap gets one resume at the reset
export const WAKER_KEY = 'waker';
// 🔥 keep warm: `hot:<sid>`, this session's ping clock, `{ since }` on with `hours` its own cool-off, `{ off: true }`
// dima's off
export const HOT = 'hot:';
// off is a written value, so a seat's default arms only a key never written
export const hotOf = (key: unknown) =>
    key && (key as { off?: boolean }).off !== true ? (key as Hot) : undefined;
type Hot = { hours?: number; since: number };
// who pressed 💨: his hand, or the Mac's idle clock (FRM-767). a record without it counts him away and is no yes of his
export type PressedBy = 'clock' | 'hand';
// `awayBy`: on an off record, who had turned on the 💨 it ended
export type Afk = {
    at?: number;
    awayBy?: PressedBy;
    by?: PressedBy;
    on?: boolean;
    wakerBefore?: boolean;
};
async function readAfk($: EngineInterface) {
    return (await $.store.get(AFK_KEY)) as Afk | undefined;
}

const CAP = { key: 'cap', plugin: 'x-mod-stash' } as const;
// the last real turn's end, kept in `$.state` so a mod reload never re-arms a cooled thread
const HOT_REAL_END = { key: 'hotRealEnd', plugin: 'x-mod-stash' } as const;

// the band's three switches as this process holds them: 💨 afk, ⏰ the waker, 🔥 keep-hot; read through `warm`
const loaded = () => ({
    afk: false,
    afkBy: undefined as PressedBy | undefined,
    // since: the turn end the next ping counts from; only dima's click turns it off, a 5h reset never does
    hot: undefined as Hot | undefined,
    // the armed 🔥 timer's token: a turn start, a newer ping or a quit takes it over, so an older timer never fires
    hotRun: {},
    isWaker: false,
    // a poll during a press would read the store before its write lands and undo it, so load and followHot sit it out
    pressing: 0,
    // the last real turn's end: a thread whose every turn since was a keep-hot ping cools past its limit
    realEndedAt: undefined as number | undefined,
    // the seat's role as last read: a threads.json read that fails never shortens a clio seat to the default
    role: undefined as string | undefined,
});
const state = loaded();
export const warm: Readonly<typeof state> = state;
// the module copy alone, no store write: a load's read, a press's flip before its write, and the flip's rollback
export const holdAfk = (on: boolean, by?: PressedBy) => {
    state.afk = on;
    state.afkBy = by;
};
export const holdWaker = (on: boolean) => {
    state.isWaker = on;
};
export const holdHot = (hot: Hot | undefined) => {
    state.hot = hot;
};
export const pressBegin = () => {
    state.pressing++;
};
export const pressEnd = () => {
    state.pressing--;
};

export async function saveHot($: EngineInterface) {
    const sid = await currentId($);
    if (!sid) return;
    await $.store.set(HOT + sid, state.hot ?? { off: true });
}

// 🔥 set, never flipped: on keeps a running hot's start, else counts from now mid-turn or from the last turn's end;
// `hours` from herdr's menu sets the thread's own cool-off, null drops it back to its seat's default
export async function setHot(
    $: EngineInterface,
    on: boolean,
    hours?: number | null,
) {
    const now = await $.clock.now();
    const was = state.hot ?? {
        since: turn.isBusy ? now : (turn.endedAt ?? now),
    };
    const { hours: _, ...seatDefault } = was;
    state.hot = !on
        ? undefined
        : hours === undefined
          ? was
          : hours === null
            ? seatDefault
            : { ...was, hours };
    await saveHot($);
}

// ⏰'s one writer: every write stamps its time, so the latest press wins whichever band it came from (FRM-568)
// `at`: the press's own time, so a later press read in the same poll still outranks it; a cc press stamps now
export async function writeWaker($: EngineInterface, on: boolean, at?: number) {
    await $.store.set(WAKER_KEY, { at: at ?? (await $.clock.now()), on });
}

// ⏰ set, never flipped; a set during afk is what afk off puts back
export async function setWaker($: EngineInterface, on: boolean, at?: number) {
    state.isWaker = on;
    await writeWaker($, on, at);
    const away = await readAfk($);
    if (away?.on) await $.store.set(AFK_KEY, { ...away, wakerBefore: on });
}

// 💨 set, never flipped: afk on turns ⏰ on, afk off puts back what ⏰ was before it; a press on ⏰ meanwhile still counts
export async function setAfk(
    $: EngineInterface,
    on: boolean,
    by: PressedBy | undefined,
    at?: number,
) {
    const was = await readAfk($);
    if (by === 'clock' && !(await isClockPressDue($, on, was, at))) return was;
    const wakerWas = (await $.store.get(WAKER_KEY)) as
        | { on?: boolean }
        | undefined;
    holdAfk(on, by);
    const stamp = at ?? (await $.clock.now());
    await $.store.set(AFK_KEY, {
        at: stamp,
        by,
        on,
        ...(on
            ? { wakerBefore: was?.on ? was.wakerBefore : wakerWas?.on === true }
            : { awayBy: was?.on ? was.by : was?.awayBy }),
    });
    // afk on again: a «afk off» no typed turn took yet is stale
    if (on) await $.store.delete(AFK_OFF_OWED_KEY);
    if (on || was?.wakerBefore !== undefined) {
        state.isWaker = on || was?.wakerBefore === true;
        await writeWaker($, state.isWaker, stamp);
    }
    return was;
}
// the clock turns on only a 💨 that is off, so it never takes his own press, and turns off only one in effect
async function isClockPressDue(
    $: EngineInterface,
    on: boolean,
    was: Afk | undefined,
    at?: number,
) {
    if (!(await partsShown($))('stash.afk') || on === (was?.on === true))
        return false;
    if (on) return true;
    const away = await awayOf($);
    return !away || (at ?? (await $.clock.now())) >= away.from;
}

// 💨 takes effect only after a quiet grace (FRM-751:W4–W5): the press starts it, each line he types inside it starts it
// again, so «i'm afk» sent right after the press never ends it; once in effect, his next typed line does
// his last line inside the grace lives under its own key, so its write never rewrites the afk key a press from another
// session may have just changed; one from an earlier press is older than the new press, and counts for nothing
// a press by the clock has no grace: he was away for its whole wait
const AFK_TYPED_KEY = 'afk-typed';
// the «afk off» a dropped turn took with it: his next typed turn says it, in whichever thread
const AFK_OFF_OWED_KEY = 'afk-off-owed';
async function awayOf($: EngineInterface) {
    const away = await readAfk($).catch(() => undefined);
    if (!away?.on || typeof away.at !== 'number') return undefined;
    if (away.by === 'clock')
        return { by: away.by, from: away.at, last: away.at };
    const typed = await $.store.get(AFK_TYPED_KEY).catch(() => undefined);
    const last = typeof typed === 'number' ? Math.max(away.at, typed) : away.at;
    const graceMs = (await readNumber($, 'afk-grace')) * 1000;
    return { by: away.by, from: last + graceMs, last };
}
// when 💨 takes or took effect, for herdr's light: null while it is off
export async function afkFrom($: EngineInterface) {
    return (await awayOf($))?.from ?? null;
}
// 💨 in effect, its grace passed: since when, and who pressed it; undefined while he is not away or the grace still runs
export async function afkInEffect($: EngineInterface) {
    const a = await awayOf($);
    return a && (await $.clock.now()) >= a.from
        ? { by: a.by, since: a.from }
        : undefined;
}
// a marked ask carrying his steer was typed by its press; a plain tick was not
export const steerTypedAt = (
    asks: readonly { markedAt?: number; pressedAt?: number; steer?: string }[],
) =>
    asks.reduce<number | undefined>((latest, a) => {
        const at = a.pressedAt ?? a.markedAt;
        return a.steer?.trim() && at !== undefined && at > (latest ?? 0)
            ? at
            : latest;
    }, undefined);
// what he typed last, of the times given, turns 💨 off through `setAfk`; the line that turn says and when he typed, or
// undefined when it stays on. a turn that never ran gives it back (`afkOffGivenBack`). it never throws: its callers have already taken his rows and marks
export async function afkOffByTyping(
    $: EngineInterface,
    ...times: (number | undefined)[]
) {
    const typedAt = Math.max(...times.map((t) => t ?? 0));
    if (!typedAt) return undefined;
    if (await endAfkByTyping($, typedAt)) {
        // the turn already knows: its next step adds no «back from afk» line
        setTurnAfk(undefined);
        return {
            at: typedAt,
            line: `${afkOffLine(typedAt)}${await shiftParks($)}`,
        };
    }
    const owedAt = await takeOffOwed($, typedAt);
    return owedAt === undefined
        ? undefined
        : {
              at: owedAt,
              line: `${afkOffLine(owedAt)}${await shiftParks($)}`,
          };
}
export type AfkOff = NonNullable<Awaited<ReturnType<typeof afkOffByTyping>>>;
// 💨 stays off, he did type; the line a dropped turn took waits for his next typed one, and a shift hears it sooner
export async function afkOffGivenBack($: EngineInterface, off: AfkOff) {
    oweBack();
    await $.store.set(AFK_OFF_OWED_KEY, off.at);
}
const BACK_NOTE = 'dima is back from afk: orbit and pings reach him again';
// a turn that knew him away learns he is back
export async function backNote($: EngineInterface) {
    return `${BACK_NOTE}${await shiftParks($)}`;
}
// a shift idle between turns when 💨 went off has no step to tell: its next turn, whoever starts it, parks
export async function shiftBackNote($: EngineInterface) {
    // 💨 pressed on again, its grace still running: he is leaving, not back
    if (await awayOf($)) return undefined;
    return (await shiftParks($)) ? await backNote($) : undefined;
}
// what a line saying he is back adds in a thread whose shift runs (FRM-755): the step it is in ends first, then it parks.
// a 💨 the clock had turned on never started the shift, so its end parks nothing; the turn's own memory holds his press
// when the clock pressed again before this thread's next turn
async function shiftParks($: EngineInterface) {
    const afk = await readAfk($).catch(() => undefined);
    if (afk?.awayBy !== 'hand' && turn.awayBy !== 'hand') return '';
    const sid = await currentId($);
    const key = (await $.store.get(PACE + sid).catch(() => undefined)) as
        | { since?: number }
        | undefined;
    return (await isShiftOn($, key))
        ? '. your shift finishes the step it is in, then parks'
        : '';
}
export const AFK_OFF = 'afk off: ';
const afkOffLine = (at: number) =>
    `${AFK_OFF}dima typed at ${new Date(at).toTimeString().slice(0, 5)}`;
// taken once by the first turn he typed after it; every other session finds none
async function takeOffOwed($: EngineInterface, typedAt: number) {
    const owedAt = await $.store.get(AFK_OFF_OWED_KEY).catch(() => undefined);
    if (typeof owedAt !== 'number' || typedAt < owedAt) return undefined;
    try {
        await $.store.delete(AFK_OFF_OWED_KEY);
        return owedAt;
    } catch {
        return undefined;
    }
}
// his typing at `typedAt` ends 💨 when its grace has passed, inside the grace it is kept as his last typing; whether
// 💨 went off
async function endAfkByTyping($: EngineInterface, typedAt: number) {
    try {
        if (!(await partsShown($))('stash.afk')) return false;
        const a = await awayOf($);
        // a line typed before the press, or one already pushed in, moves nothing
        if (!a || typedAt <= a.last) return false;
        if (typedAt < a.from) {
            await $.store.set(AFK_TYPED_KEY, typedAt);
            return false;
        }
        // his typing's own time: a ⏰ or 💨 press he made after it, read in the same poll, still wins
        await setAfk($, false, 'hand', typedAt);
        return true;
    } catch (err) {
        $.ui.log(
            `x-mod-stash: afk did not switch off on his typing: ${errorText(err)}`,
        );
        return false;
    }
}

// his own 💨 afk on, never the clock's, keeps every remote-controlled session warm too, as if its 🔥 were on (o161): each session's own stash
// pings itself, counted from its last turn end
export async function isAfkWarm($: EngineInterface) {
    if (
        !state.afk ||
        state.afkBy !== 'hand' ||
        !(await partsShown($))('stash.afk')
    )
        return false;
    const sid = await currentId($);
    return (await registry($).catch(() => [])).some(
        (r) => r.base.sid === sid && r.isBridged,
    );
}

// a ping at 100 % only comes back as the cap's error
export async function isWindowSpent($: EngineInterface) {
    const m = await paceMeterOf($).catch(() => undefined);
    return Boolean(m && m.resetsAt > m.now && m.used >= 100);
}

// the view's two doors a band timer reaches: the wiring builds them per call, so the band never imports the view
export type ViewDoors = {
    load: () => Promise<void>;
    publish: () => Promise<void>;
};

export const POLL_MS = 4000;
export const MINUTE_MS = 60_000;
// the prompt cache's own lifetime
const CACHE_MS = 60 * MINUTE_MS;
// a parked thread's keep-hot reply, one emoji of these (FRM-752): dima's handpicked set first (rules/fleet-output-format.md § emoji),
// then one bright fill; the ping stays one fixed string, so prompt-notes knows it and the cache warms the same
export const KEEP_HOT_EMOJI = [
    '🐋',
    '🐬',
    '🐠',
    '🫍',
    '🦈',
    '🐆',
    '🪶',
    '🐉',
    '🐦‍🔥',
    '🪸',
    '🌼',
    '🌻',
    '🌞',
    '🌘',
    '🌗',
    '🌔',
    '🪐',
    '💫',
    '💨',
    '🛼',
    '🫟',
    '🎑',
    '🌠',
    '🌌',
    '🧞‍♂️',
    '🦅',
    '🌈',
] as const;
export const PING = `x-mod-stash keep-hot ping: answer with one emoji from this set, nothing else: ${KEEP_HOT_EMOJI.join(' ')}`;
// what waits for the thread when its ping is due (FRM-729:W10): his ready herdr rows and his ticks, taken, as one
// prompt's text, with the door that puts them back; the wiring composes it, since this owner may not import a feature
export type CatchUp = () => Promise<
    { giveBack: () => Promise<void>; text: string } | undefined
>;
let catchUp: CatchUp | undefined;
export const holdCatchUp = (compose: CatchUp) => {
    catchUp = compose;
};
// a due ping that finds his words waiting becomes a real turn carrying them; else it stays the one-character ping
async function sendPing($: EngineInterface, view: ViewDoors) {
    const waiting = await catchUp?.().catch((err: unknown) => {
        $.ui.log(
            `x-mod-stash keep-hot: the catch-up was not read: ${errorText(err)}`,
        );
        return undefined;
    });
    // his prompt may have started a turn while the take awaited: his items go back for it, and this ping tries later
    if (waiting && turn.isBusy) {
        await waiting.giveBack();
        return 'dropped';
    }
    if (!waiting)
        return selfSubmit($, 'keep-hot', PING, true, () =>
            prepareTurn($, view),
        );
    $.ui.log('x-mod-stash keep-hot: the ping carries what waited');
    const outcome: SubmitOutcome = await selfSubmit(
        $,
        'catch-up',
        waiting.text,
        false,
        () => prepareTurn($, view),
    );
    if (outcome !== 'landed') await waiting.giveBack();
    return outcome;
}
// a few seconds past the reset, so the window has turned before the resume goes out
export const WAKE_SLACK_MS = 5000;
// the window this process already sent its last ping in: a refused one never retries every poll
let lateWindow: number | undefined;

// the pace watch (FRM-500): `pace:<id>` not holding `{ off: true }` switches it on for that session, its own stash reads the meter on the idle poll
// and tells the session only when the 5h window changes its rung, no model between
export const PACE = 'pace:';
export const PACE_RUNG = 'pace-rung:';
export const PACE_CLAIM = 'pace-claim:';
export const PACE_WAKER = 'pace-waker:';
const PACE_CLAIM_MS = 30_000;
const PACE_LATE_MS = 5 * 60 * MINUTE_MS;
const PACE_ME = `${Math.random()}`;
// off is a written value, so the coordinator's default arms only a key never written; `since` marks a shift's start, the one
// that also moves ⏰
export const isPaceOn = (key: unknown) =>
    Boolean(key) && (key as { off?: boolean }).off !== true;
// past a reset the waker's own resume fires first, so a shift's expiry never turns ⏰ off under it
const PACE_EXPIRY_MS = WAKE_SLACK_MS + POLL_MS;
// a line on its way: a submit may resolve only at its turn's end, and its rung moves after that
let isPaceSending = false;
type PaceKept = { resetsAt: number; rung: PaceRung };
let paceUnsaved: { stored: PaceKept | undefined } | undefined;

async function paceNumbers($: EngineInterface) {
    const out = {} as PaceNumbers;
    for (const k of PACE_KEYS) out[k] = await readNumber($, k);
    return out;
}

// the line went out: its rung stands, or the reset's line clears it
async function paceSent(
    $: EngineInterface,
    sid: string,
    stored: PaceKept | undefined,
) {
    try {
        if (stored) await $.store.set(PACE_RUNG + sid, stored);
        else await $.store.delete(PACE_RUNG + sid);
        paceUnsaved = undefined;
    } catch {
        // the line went out: a store that refuses the rung must not buy a turn per poll
        paceUnsaved = { stored };
    }
}

// the line this poll owes, none when the rung stands; the stored rung of another window counts as none
async function paceDue($: EngineInterface, sid: string) {
    if (!isPaceOn(await $.store.get(PACE + sid))) return undefined;
    if (!(await partsShown($))('stash.pace-watch')) return undefined;
    let kept = paceUnsaved
        ? paceUnsaved.stored
        : ((await $.store.get(PACE_RUNG + sid)) as PaceKept | undefined);
    // the clock says a window ended, never a meter write: a frozen file is what a stopped fleet leaves
    const clockNow = await $.clock.now();
    if (kept && clockNow >= kept.resetsAt) {
        // a watch off for a whole window has no reset to tell of
        if (isPaceHeld(kept.rung) && clockNow - kept.resetsAt < PACE_LATE_MS)
            return { line: PACE_NEW_WINDOW, stored: undefined };
        await $.store.delete(PACE_RUNG + sid);
        kept = undefined;
    }
    const meter = await paceMeterOf($);
    if (!meter) return undefined;
    const isSame = kept && isSameWindow(kept.resetsAt, meter.resetsAt);
    const numbers = await paceNumbers($);
    const rung = paceRung(meter, isSame ? kept?.rung : undefined, numbers);
    // a held rung waits for the clock's reset, whatever a meter a few seconds off says
    const isPastReset = meter.resetsAt <= meter.now;
    if (kept && (!isSame || (!rung && !(isPastReset && isPaceHeld(kept.rung)))))
        await $.store.delete(PACE_RUNG + sid);
    if (!rung || rung === 'between') return undefined;
    if (!isPaceLineDue(rung, isSame ? kept?.rung : undefined)) return undefined;
    return {
        line: paceLine(rung, meter, numbers),
        stored: { resetsAt: meter.resetsAt, rung: rung as PaceRung },
    };
}

// one poller's line: a claim younger than PACE_CLAIM_MS is another process's, and a write it lost reads back as theirs
async function paceClaim($: EngineInterface, sid: string) {
    const now = await $.clock.now();
    const was = (await $.store.get(PACE_CLAIM + sid)) as
        | { at: number; by: string }
        | undefined;
    if (was && was.by !== PACE_ME && now - was.at < PACE_CLAIM_MS) return false;
    await $.store.set(PACE_CLAIM + sid, { at: now, by: PACE_ME });
    const held = (await $.store.get(PACE_CLAIM + sid)) as
        | { by: string }
        | undefined;
    return held?.by === PACE_ME;
}

// idle: the line is the turn; the rung moves only once it entered, so a refused one is sent again by the next poll
async function paceTick($: EngineInterface, view: ViewDoors) {
    const sid = await currentId($);
    if (!sid || isPaceSending || (await isTurnBusy($))) return;
    const due = await paceDue($, sid);
    if (!due || !(await paceClaim($, sid))) return;
    isPaceSending = true;
    try {
        const outcome = await selfSubmit($, 'pace', due.line, false, () =>
            prepareTurn($, view),
        );
        if (outcome === 'landed') await paceSent($, sid, due.stored);
        else await armHot($, view);
        await $.store.delete(PACE_CLAIM + sid);
    } finally {
        isPaceSending = false;
    }
}

// busy: the line joins the running step
export async function paceStep($: EngineInterface) {
    const sid = await currentId($);
    const due = sid && !isPaceSending ? await paceDue($, sid) : undefined;
    if (!sid || !due || !(await paceClaim($, sid))) return undefined;
    await paceSent($, sid, due.stored);
    await $.store.delete(PACE_CLAIM + sid);
    return due.line;
}

// a hidden part is off whole, and its expiry runs only while shown, so a `since` it left behind means no shift
export async function isShiftOn(
    $: EngineInterface,
    key: { since?: number } | undefined,
) {
    return (
        key?.since !== undefined && (await partsShown($))('stash.pace-watch')
    );
}

// the ⏰ waker follows the key: on at the start with what it found kept, put back at the end or when the start's window
// reset; a state dima changed since is his
async function paceWaker($: EngineInterface, view: ViewDoors) {
    const sid = await currentId($);
    if (!sid) return;
    const key = (await $.store.get(PACE + sid)) as
        | { off?: boolean; since?: number; was?: unknown }
        | undefined;
    const isWatched = await isShiftOn($, key);
    const note = (await $.store.get(PACE_WAKER + sid)) as
        | { since?: number; until?: number; wasOn: boolean }
        | undefined;
    const waker = (await $.store.get(WAKER_KEY)) as
        | { on?: boolean }
        | undefined;
    const now = await $.clock.now();
    if (isWatched) {
        // the window a start expires with: only one still ahead, so an old file never ends a shift it just began
        const ahead = (await paceMeterOf($).catch(() => undefined))?.resetsAt;
        const until = note?.until ?? (ahead && ahead > now ? ahead : undefined);
        if (!note) {
            const wasOn = waker?.on === true;
            await $.store.set(PACE_WAKER + sid, {
                since: key?.since,
                wasOn,
                ...(until ? { until } : {}),
            });
            if (!wasOn) await writeWaker($, true);
            return;
        }
        // a second start means ⏰ on, he may have forgotten it (W1958); the end still restores what the first one found
        if (key?.since !== note.since) {
            await $.store.set(PACE_WAKER + sid, { ...note, since: key?.since });
            if (waker?.on !== true) await writeWaker($, true);
            // a held afk puts its copy back at its end
            const away = (await $.store.get(AFK_KEY)) as
                | { on?: boolean }
                | undefined;
            if (away?.on)
                await $.store.set(AFK_KEY, { ...away, wakerBefore: true });
            return;
        }
        if (until === undefined) return;
        if (note.until === undefined)
            await $.store.set(PACE_WAKER + sid, { ...note, until });
        if (now <= until + PACE_EXPIRY_MS) return;
        // a shift ends where it found the key; a seat's default fills a key it found empty
        if (key?.was) await $.store.set(PACE + sid, key.was);
        else await $.store.delete(PACE + sid);
        await seatDefaults($, view).catch(() => undefined);
    }
    if (!note) return;
    if (!note.wasOn) {
        // a held afk puts this back at its end, so its copy is the one to change
        const away = (await $.store.get(AFK_KEY)) as
            | { on?: boolean }
            | undefined;
        if (away?.on)
            await $.store.set(AFK_KEY, { ...away, wakerBefore: false });
        else await writeWaker($, false);
    }
    await $.store.delete(PACE_WAKER + sid);
}

// a coordinator seat that wrote no pace key while the all-sessions part was off: the poll arms it once the part is back
let isPaceSeatHeld = false;
// every 4 s in every session, so one with no watch stops at two reads
export async function pacePoll($: EngineInterface, view: ViewDoors) {
    const sid = await currentId($);
    if (sid && isPaceSeatHeld && (await partsShown($))('stash.pace-watch')) {
        isPaceSeatHeld = false;
        if ((await $.store.get(PACE + sid)) === undefined)
            await $.store.set(PACE + sid, { on: true });
    }
    if (
        !sid ||
        !(
            (await $.store.get(PACE + sid)) ||
            (await $.store.get(PACE_WAKER + sid))
        )
    )
        return;
    await paceWaker($, view);
    await paceTick($, view);
}

// a seat starts on: 🔋 the coordinator's, 🔥 every session's at its start and a seated member's at every turn end too
// (FRM-729:W11); a written key, off included, stands
export async function seatDefaults(
    $: EngineInterface,
    view: ViewDoors,
    isStart = false,
) {
    const sid = await currentId($);
    if (!sid) return;
    const now = await $.clock.now();
    const role = (await selfRecord($))?.role;
    if (role === MAIN_ROLE && (await $.store.get(PACE + sid)) === undefined) {
        if ((await partsShown($))('stash.pace-watch'))
            await $.store.set(PACE + sid, { on: true });
        else isPaceSeatHeld = true;
    }
    if (
        (isStart || isSeated(role)) &&
        (await $.store.get(HOT + sid)) === undefined
    ) {
        await $.store.set(HOT + sid, { since: now });
        await followHot($, view);
    }
}

// the wiring's share of every turn start: a ping armed before it never fires, the poll's state is read fresh, and the
// turn keeps who holds 💨 while dima is afk
export async function prepareTurn($: EngineInterface, view: ViewDoors) {
    state.hotRun = {};
    await view.load();
    return afkInEffect($).catch(() => undefined);
}

// a stray thread stays warm 5 h of pings, about one rewrite of its cache (a read is 0.1×, a write 1.25×); a clio seat
// stays 24 h, so a 24/7 coordinator keeps warm overnight and a forgotten one stops within a day (FRM-729:W14, W15)
const CLIO_SEAT_HOURS = 24;
const HOUR_MS = 60 * MINUTE_MS;
export async function coolHours($: EngineInterface) {
    if (state.hot?.hours !== undefined) return state.hot.hours;
    state.role =
        (await selfRecord($).catch(() => undefined))?.role ?? state.role;
    if (state.role === MAIN_ROLE || state.role === WING_ROLE)
        return CLIO_SEAT_HOURS;
    return readNumber($, 'hot-hours');
}
async function isCooled($: EngineInterface, now: number) {
    if (state.realEndedAt === undefined) return false;
    return now - state.realEndedAt >= (await coolHours($)) * HOUR_MS;
}

export async function armHot($: EngineInterface, view: ViewDoors) {
    const mine = {};
    state.hotRun = mine;
    if (turn.isBusy) return;
    const now = await $.clock.now();
    // idle counts from the thread's last turn end whatever happened since (a press, a reload, /clear, /resume, a ping):
    // the cache's own age (FRM-729:W13); an end it cannot read counts as a dead cache, never as a fresh one
    const isOn = Boolean(state.hot) || (await isAfkWarm($));
    const since = isOn ? turn.endedAt : undefined;
    if (since === undefined) return;
    // a cache past its hour is gone: a ping would pay a whole rewrite he never chose, so the next real turn re-arms
    if (now - since >= CACHE_MS) return;
    const everyMs = (await readNumber($, 'hot-minutes')) * MINUTE_MS;
    $.clock.after(Math.max(0, since + everyMs - now), () =>
        fireHot($, view, mine, since),
    );
}
async function fireHot(
    $: EngineInterface,
    view: ViewDoors,
    mine: object,
    since: number,
) {
    // a chip may have deleted the key since the last poll: a change re-arms, so this timer goes stale
    await followHot($, view).catch(() => undefined);
    if (turn.isBusy || mine !== state.hotRun) return;
    if (!state.hot && !(await isAfkWarm($))) return;
    if (!(await partsShown($))('stash.hot')) return;
    const now = await $.clock.now();
    if (now - since >= CACHE_MS || (await isCooled($, now))) return;
    // a spent 5h window takes no ping: it goes just past the reset, while the cache still lives then
    const m = await paceMeterOf($).catch(() => undefined);
    if (m && m.resetsAt > m.now && m.used >= 100) {
        $.clock.after(m.resetsAt + WAKE_SLACK_MS - now, () =>
            fireHot($, view, mine, since),
        );
        return;
    }
    $.ui.log('x-mod-stash keep-hot: pinged the idle session');
    const outcome = await sendPing($, view);
    // a ping that never went in tries again a few minutes on, never in a loop at once; its clock stays the last real
    // turn's end, so a cache that died meanwhile gets none
    if (outcome === 'landed' || !state.hot) return;
    // the ping's own turn start took the token, so the retry holds a new one
    const retry = {};
    state.hotRun = retry;
    $.clock.after(HOT_RETRY_MS, () => fireHot($, view, retry, since));
}
const HOT_RETRY_MS = 5 * MINUTE_MS;

// a /clear or a /resume moves to another conversation: the old one's armed ping goes, the new id's 🔥 key is read, and
// the clock stays the thread's last turn end (FRM-729:W13)
export async function restartHot($: EngineInterface, view: ViewDoors) {
    state.hotRun = {};
    // the thread's own cool-off goes with it to its new conversation
    const ownHours = state.hot?.hours;
    await holdRealEnd($, await $.clock.now());
    const sid = await currentId($);
    const stored = sid ? hotOf(await $.store.get(HOT + sid)) : undefined;
    state.hot = stored && {
        ...(ownHours === undefined ? {} : { hours: ownHours }),
        ...stored,
        since: turn.endedAt ?? (await $.clock.now()),
    };
    if (state.hot && ownHours !== undefined && stored?.hours === undefined)
        await saveHot($);
    await armHot($, view);
}

// a cache that would die before the reset gets one last ping; that ping's own turn puts it past the reset, so it fires once
export async function hotLate($: EngineInterface, view: ViewDoors) {
    if (!state.hot || turn.isBusy || turn.endedAt === undefined) return;
    if (!(await partsShown($))('stash.hot')) return;
    const m = await paceMeterOf($);
    if (!m || m.resetsAt <= m.now || m.used >= 100) return;
    const lateMs = (await readNumber($, 'hot-late')) * MINUTE_MS;
    if (m.resetsAt - m.now > lateMs) return;
    if (turn.endedAt + CACHE_MS >= m.resetsAt) return;
    // the same two rests as the 50-min ping: a cache past its hour, a thread that cooled
    if (m.now - turn.endedAt >= CACHE_MS) return;
    if (await isCooled($, m.now)) return;
    if (lateWindow === m.resetsAt) return;
    lateWindow = m.resetsAt;
    $.ui.log('x-mod-stash keep-hot: the last ping before the reset');
    const outcome = await sendPing($, view);
    if (outcome !== 'landed') await armHot($, view);
}

// 🔥 follows its store key idle or not: a 🌌 sessions row's chip writes it from another session, so the poll takes the
// change and arms or cancels the ping with no turn (FRM-499); it only reads, since a write back could undo a press
// made between its read and its write
export async function followHot($: EngineInterface, view: ViewDoors) {
    if (state.pressing) return;
    const sid = await currentId($);
    if (!sid) return;
    const stored = hotOf(await $.store.get(HOT + sid));
    if (Boolean(stored) === Boolean(state.hot)) return;
    const now = await $.clock.now();
    state.hot = stored && {
        ...stored,
        since: turn.isBusy ? now : (turn.endedAt ?? now),
    };
    await armHot($, view);
    await view.publish();
}

// a row's 🔥 chip: writes or deletes that session's key; its own stash arms the ping at its next poll
export async function pressHot(
    $: EngineInterface,
    sid: string,
    view: ViewDoors,
) {
    await $.store.set(
        HOT + sid,
        hotOf(await $.store.get(HOT + sid))
            ? { off: true }
            : { since: await $.clock.now() },
    );
    if (sid === (await currentId($))) await followHot($, view);
    await view.load();
}

// a 💨 press whose write failed: the key goes back to what the press read
export async function restoreAfk($: EngineInterface, was: Afk | undefined) {
    await $.store.set(AFK_KEY, was ?? { on: false }).catch(() => undefined);
}

export const AUTO_WIND = 'second-wind-auto:';
export type AutoWind = { on: boolean; at: number };
// 🍃 second-wind-auto, per session (W1909–W1918, his ticks o38, o40): a press writes `{ on, at }`; unpressed, every
// thread is on, the coordinator's too (FRM-634, his tick); his own 💨 afk on or a shift turn a coordinator's pressed-off one on at
// read time, never by a write, and a press after the override's start wins until the next one
export async function isAutoWind($: EngineInterface) {
    if (!(await partsShown($))('stash.second-wind-auto')) return false;
    const sid = await currentId($);
    if (!sid) return false;
    const pressed = (await $.store.get(AUTO_WIND + sid)) as
        | AutoWind
        | undefined;
    if ((await selfRecord($))?.role !== MAIN_ROLE) return pressed?.on ?? true;
    const away = await readAfk($);
    const shift = (await $.store.get(PACE + sid)) as
        | { since?: number }
        | undefined;
    const starts = [
        away?.on && away.by === 'hand' ? (away.at ?? 0) : undefined,
        shift?.since,
    ].filter((t): t is number => typeof t === 'number');
    const since = starts.length ? Math.max(...starts) : undefined;
    if (since !== undefined && (!pressed || pressed.at < since)) return true;
    return pressed?.on ?? true;
}

// the 5h cap ends the turn as an API error with this text; the weekly cap and spent credits read otherwise
// (8 rows in the transcripts, 2026-10-08)
const CAPPED = /hit your session limit/i;
const RESUME =
    'x-mod-stash waker: the 5h window reset. pick up where you stopped.';
// the last few error-ended turns as the hook saw them, so the cap's real text is measured, never inferred (riders 11-02)
const CAP_SEEN = 'cap-seen';
const CAP_SEEN_MAX = 5;
// the 5h reset as the last session.measure reported it, and this session's cap state
let fiveHourResetsAt: number | undefined;
// the 5h window's fill at the last measure: an error end this full is read as the cap when no entry names it (FRM-488)
let fiveHourPercent: number | undefined;
const CAP_FULL_PERCENT = 95;
let cap: StashCap | undefined;
let capRun: object = {};
async function keepCapSeen(
    $: EngineInterface,
    text: string,
    isCapped: boolean,
    isUnread = false,
) {
    const kept =
        ((await $.store.get(CAP_SEEN).catch(() => undefined)) as
            | { at: number; isCapped: boolean; isUnread?: true; text: string }[]
            | undefined) ?? [];
    const seen = {
        at: await $.clock.now(),
        isCapped,
        ...(isUnread ? { isUnread: true as const } : {}),
        text: text.slice(0, 300),
    };
    await $.store
        .set(CAP_SEEN, [...kept, seen].slice(-CAP_SEEN_MAX))
        .catch(() => undefined);
}
// the reset a cap waits on: the one its entry named, unless that is already past (a text reset read to the minute),
// then the 5h reset the last measure named
const resetOf = (named: number | undefined, now: number) =>
    named !== undefined && named > now ? named : fiveHourResetsAt;
async function capFromTranscript($: EngineInterface) {
    const sid = await currentId($);
    const home = await homeDir($).catch(() => undefined);
    if (!sid || !home) return undefined;
    const out = await $.process
        .run(['sh', '-c', TRANSCRIPT_TAIL, 'sh', home, sid])
        .catch(() => undefined);
    return out ? capOf(out.stdout) : undefined;
}
// a capped session's resume, armed for the reset it waits on; a turn start or a new cap takes capRun over, so an old timer
// never fires
export async function armWake(
    $: EngineInterface,
    view: ViewDoors,
    retryMs = 0,
    tries = 0,
) {
    const mine = {};
    capRun = mine;
    const at = cap?.resetsAt;
    if (at === undefined || cap?.sentFor === at) return;
    const wait = at + WAKE_SLACK_MS - (await $.clock.now());
    $.clock.after(Math.max(retryMs, wait), async () => {
        if (mine !== capRun || turn.isBusy || !cap) return;
        const waker = (await $.store.get(WAKER_KEY)) as
            | { on?: boolean }
            | undefined;
        const isWaking =
            waker?.on === true && (await partsShown($))('stash.waker');
        // the reset is spent at its fire with ⏰ off: flipped on later, it never wakes a reset already past (o102); with ⏰
        // on, only a resume that landed spends it, so a dropped or refused one is tried again, up to WAKE_TRIES
        if (isWaking) {
            const outcome = await selfSubmit($, 'waker', RESUME, false, () =>
                prepareTurn($, view),
            );
            if (outcome !== 'landed' && tries < WAKE_TRIES) {
                if (mine === capRun)
                    await armWake($, view, WAKE_RETRY_MS, tries + 1);
                return;
            }
            if (outcome === 'landed')
                $.ui.log(
                    'x-mod-stash waker: resumed the session after the 5h reset',
                );
        }
        if (!cap) return;
        cap = { ...cap, sentFor: at };
        await $.state.set(CAP, cap).catch(() => undefined);
    });
}
const WAKE_RETRY_MS = 5 * MINUTE_MS;
const WAKE_TRIES = 6;
// a start or a reload takes back the last real turn's end `$.state` kept; none kept (a fresh start, a store from before
// the clock) waits for the next turn end
export async function restoreHotClock($: EngineInterface) {
    const kept = (await $.state.get(HOT_REAL_END).catch(() => undefined))
        ?.value;
    state.realEndedAt = typeof kept === 'number' ? kept : undefined;
}
async function holdRealEnd($: EngineInterface, at: number) {
    state.realEndedAt = at;
    await $.state.set(HOT_REAL_END, at).catch(() => undefined);
}
// a reload hands back the cap `$.state` kept
export function holdCap(kept: StashCap | undefined) {
    cap = kept;
}
// a stop on the 5h cap waits for the reset; any other end clears it
export async function capAtTurnEnd(
    $: EngineInterface,
    isError: boolean,
    answer: string,
    view: ViewDoors,
) {
    // a stop on the 5h cap waits for the reset; any other end clears it. the cap ends the turn with an empty answer,
    // so an error end reads the transcript's last entry for the cap text and the reset it names (FRM-488)
    const read =
        isError && !CAPPED.test(answer)
            ? await capFromTranscript($)
            : undefined;
    // the signals rank: the entry's typed field or its words, the answer's words, then a 5h window this full
    const isFull = (fiveHourPercent ?? 0) >= CAP_FULL_PERCENT;
    // a keep-hot ping's end is no stop of the thread's own: an idle thread is never prodded for it, and a cap a real
    // turn set before it keeps its resume
    if (turn.pinged) return;
    cap =
        isError && (read || CAPPED.test(answer) || isFull)
            ? { resetsAt: resetOf(read?.resetsAt, await $.clock.now()) }
            : undefined;
    await $.state.set(CAP, cap ?? null).catch(() => undefined);
    // a cap only the full window named is a shape the hook could not read: never silent (dima, 2026-11-02)
    const isUnread = cap !== undefined && !read && !CAPPED.test(answer);
    if (isError || /session limit/i.test(answer))
        await keepCapSeen($, read?.text ?? answer, cap !== undefined, isUnread);
    if (isUnread) $.ui.toast('⏰ waker: an unrecognised cap — check FRM-488');
    await armWake($, view);
}
// the 5h window's fill and reset, as each measure names them
export async function capAtMeasure(
    $: EngineInterface,
    percentUsed: number | undefined,
    resetsAt: number | undefined,
    view: ViewDoors,
) {
    if (percentUsed !== undefined) fiveHourPercent = percentUsed;
    if (resetsAt === undefined) return;
    fiveHourResetsAt = resetsAt;
    // capped before any measure named the reset: wait for this one
    if (cap && cap.resetsAt === undefined) {
        cap = { ...cap, resetsAt };
        await $.state.set(CAP, cap).catch(() => undefined);
        await armWake($, view);
    }
}

// 🔥 at a turn's end: the store's key read back, its clock counted from this end, the ping armed
export async function hotAtTurnEnd($: EngineInterface, view: ViewDoors) {
    // the store is 🔥's truth: crow writes its key after session.start, and a written off turns it off
    const sid = await currentId($);
    if (sid) holdHot(hotOf(await $.store.get(HOT + sid).catch(() => warm.hot)));
    // it counts from this turn's end, kept in $.state; it never writes the key back, which once undid a 🌌 sessions
    // chip's delete landing between this read and the write (FRM-499)
    if (warm.hot)
        holdHot({
            ...warm.hot,
            since: turn.endedAt ?? (await $.clock.now()),
        });
    if (!turn.pinged || state.realEndedAt === undefined)
        await holdRealEnd($, turn.endedAt ?? (await $.clock.now()));
    await armHot($, view);
}

// 🔥 and 🍃 of a conversation that leaves: a /clear drops both; an exit keeps the auto wind, and 🔥 only when dima
// switched it off, so a resume of this id keeps his off (a seat's default fills only a key never written)
export async function forgetWarm(
    $: EngineInterface,
    sid: string,
    isExit: boolean,
) {
    // an exit keeps dima's off and a thread's own cool-off, so a resume of this id finds both
    const heat = isExit ? await $.store.get(HOT + sid) : undefined;
    const isKept = heat && (!hotOf(heat) || hotOf(heat)?.hours !== undefined);
    if (!isKept) await $.store.delete(HOT + sid);
    if (!isExit || !(await $.store.get(AUTO_WIND + sid)))
        await $.store.delete(AUTO_WIND + sid);
}

export function resetKeepWarm() {
    resetObject(state, loaded());
    lateWindow = undefined;
    catchUp = undefined;
    isPaceSending = false;
    paceUnsaved = undefined;
    isPaceSeatHeld = false;
    fiveHourResetsAt = undefined;
    fiveHourPercent = undefined;
    cap = undefined;
    capRun = {};
}
