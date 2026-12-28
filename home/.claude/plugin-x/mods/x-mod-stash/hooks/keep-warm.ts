import type { EngineInterface } from 'claude-code';

import {
  countHandoffAsk,
  isHandoffAsked,
  isHandoffDue,
} from './last-handoff.ts';
import { parkedLanes } from './pace-park.ts';
import { isSeated, registry } from './roster.ts';
import {
  currentId,
  homeDir,
  isWatchSeat,
  MAIN_ROLE,
  selfRecord,
  WING_ROLE,
} from './session-identity.ts';
import {
  herdrRow,
  partsShown,
  readNumber,
  saveKnobNumber,
  setPartShown,
} from './settings-store.ts';
import {
  hearOff,
  isTurnBusy,
  oweBack,
  selfSubmit,
  setTurnAfk,
  type SubmitOutcome,
  turn,
} from './turn.ts';
import { markRefused, paceMeterOf, usageFile } from './usage.ts';
import { errorText, resetObject } from './util.ts';
import {
  isLineDue,
  isRungHeld,
  isRungParked,
  isSameWindow,
  LIMIT_ROWS,
  limitResetOf,
  WAKER_KEYS,
  wakerHere,
  type WakerKept,
  wakerLifted,
  wakerLine,
  wakerNewWindow,
  type WakerNumbers,
  wakerRung,
} from './waker.ts';

// 💨, fleet-wide: keep-warm writes it, the wiring copies it into the fleet's shelf
export const AFK_KEY = 'afk';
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
  at?:     number;
  awayBy?: PressedBy;
  by?:     PressedBy;
  on?:     boolean;
};
async function readAfk($: EngineInterface) {
  return (await $.store.get(AFK_KEY)) as Afk | undefined;
}

// the last real turn's end, kept in `$.state` so a mod reload never re-arms a cooled thread
const HOT_REAL_END = { key: 'hotRealEnd', plugin: 'x-mod-stash' } as const;

// the band's two switches as this process holds them: 💨 afk, 🔥 keep-hot; read through `warm`
const loaded = () => ({
  afk:         false,
  afkBy:       undefined as PressedBy | undefined,
  // since: the turn end the next ping counts from; only dima's click turns it off, a 5h reset never does
  hot:         undefined as Hot | undefined,
  // the armed 🔥 timer's token: a turn start, a newer ping or a quit takes it over, so an older timer never fires
  hotRun:      {},
  // a poll during a press would read the store before its write lands and undo it, so load and followHot sit it out
  pressing:    0,
  // the last real turn's end: a thread whose every turn since was a keep-hot ping cools past its limit
  realEndedAt: undefined as number | undefined,
  // the seat's role as last read: a threads.json read that fails never shortens a clio seat to the default
  role:        undefined as string | undefined,
});
const state = loaded();
export const warm: Readonly<typeof state> = state;
// the module copy alone, no store write: a load's read, a press's flip before its write, and the flip's rollback
export const holdAfk = (on: boolean, by?: PressedBy) => {
  state.afk = on;
  state.afkBy = by;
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

// 💨 set, never flipped
export async function setAfk(
  $: EngineInterface,
  on: boolean,
  by: PressedBy | undefined,
  at?: number,
) {
  const was = await readAfk($);
  if (by === 'clock' && !(await isClockPressDue($, on, was, at))) return was;
  holdAfk(on, by);
  await $.store.set(AFK_KEY, {
    at: at ?? (await $.clock.now()),
    by,
    on,
    ...(on ? {} : { awayBy: was?.on ? was.by : was?.awayBy }),
  });
  // afk on again: a «afk off» no typed turn took yet is stale
  if (on) await $.store.delete(AFK_OFF_OWED_KEY);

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
  if (away.by === 'clock') return { by: away.by, from: away.at, last: away.at };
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
  asks: readonly { pressedAt?: number; steer?: string }[],
) =>
  asks.reduce<number | undefined>((latest, a) => {
    const at = a.pressedAt;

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
    hearOff(typedAt);

    return {
      at:   typedAt,
      line: `${ afkOffLine(typedAt) }${ await returnTells($) }${ await shiftParks($) }`,
    };
  }
  const owedAt = await takeOffOwed($, typedAt);

  return owedAt === undefined
    ? undefined
    : {
        at:   owedAt,
        line: `${ afkOffLine(owedAt) }${ await returnTells($) }${ await shiftParks($) }`,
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
  return `${ BACK_NOTE }${ await returnTells($) }${ await shiftParks($) }`;
}
// what waits for him opens his return, in the seats he talks to alone (FRM-786): the list keeps what he saw, so none is told twice
export const RETURN_TELLS =
  '. in a turn he started: answer him first, then one topic from `x operator-updates --check` and how many wait; in any other turn print nothing of it';
async function returnTells($: EngineInterface) {
  const role = (await selfRecord($).catch(() => undefined))?.role;

  return role === MAIN_ROLE || role === WING_ROLE ? RETURN_TELLS : '';
}
// a seat idle between turns when 💨 went off has no step to tell: its next turn, whoever starts it, parks a shift and opens his list
export async function shiftBackNote($: EngineInterface) {
  // 💨 pressed on again, its grace still running: he is leaving, not back
  if (await awayOf($)) return undefined;

  const isOwed = (await returnTells($)) || (await shiftParks($));

  return isOwed ? await backNote($) : undefined;
}
// what a line saying he is back adds in a thread whose shift runs (FRM-755): the step it is in ends first, then it parks.
// a 💨 the clock had turned on never started the shift, so its end parks nothing; the turn's own memory holds his press
// when the clock pressed again before this thread's next turn
async function shiftParks($: EngineInterface) {
  const afk = await readAfk($).catch(() => undefined);
  if (afk?.awayBy !== 'hand' && turn.awayBy !== 'hand') return '';
  const sid = await currentId($);
  const key = (await $.store.get(WAKER + sid).catch(() => undefined)) as
    | { since?: number }
    | undefined;

  return (await isShiftOn($, key))
    ? '. your shift finishes the step it is in, then parks'
    : '';
}
export const AFK_OFF = 'afk off: ';
const afkOffLine = (at: number) =>
  `${ AFK_OFF }dima typed at ${ new Date(at).toTimeString().slice(0, 5) }`;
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
// herdr's row «turns off by itself», the one its idle clock reads for a touch; off, only his own press ends 💨
async function isEndedByItself($: EngineInterface) {
  const home = (await homeDir($).catch(() => undefined)) ?? '';

  return (await herdrRow($, home, 'stash.afk.clock.off')) !== false;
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
    if (!(await isEndedByItself($))) return false;
    // his typing's own time: a 💨 press he made after it, read in the same poll, still wins
    await setAfk($, false, 'hand', typedAt);

    return true;
  } catch (err) {
    $.ui.log(
      `x-mod-stash: afk did not switch off on his typing: ${ errorText(err) }`,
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
  load:    () => Promise<void>;
  publish: () => Promise<void>;
};

export const POLL_MS = 4000;
export const MINUTE_MS = 60_000;
// the prompt cache's own lifetime
const CACHE_MS = 60 * MINUTE_MS;
// a parked thread's keep-hot reply, one emoji of these (FRM-752): dima's handpicked set first (x:top-seven § emojis),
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
export const PING = `x-mod-stash keep-hot ping: answer with one emoji from this set, nothing else: ${ KEEP_HOT_EMOJI.join(' ') }`;
// the last ping of a thread that leaves no handoff: his «after 5 hours: the last ping asks the thread for a handoff»
// (FRM-784:W8); a ping's turn, so the thread cools after it as after any other
export const LAST_PING = `x-mod-stash keep-hot ping: the last one before this thread goes cold. write your handoff now with x:handoff, or \`x handoff write\` where that skill is missing (audience: your own role token, slug <lane or topic>-<n>), so a fresh thread can take over from it. start no other work, send no message and ask nothing; then answer with one emoji.`;
export const isPingText = (text: string) => text === PING || text === LAST_PING;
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
async function sendPing(
  $: EngineInterface,
  view: ViewDoors,
  owesHandoff: boolean,
) {
  const waiting = await catchUp?.().catch((err: unknown) => {
    $.ui.log(
      `x-mod-stash keep-hot: the catch-up was not read: ${ errorText(err) }`,
    );

    return undefined;
  });
  // his prompt may have started a turn while the take awaited: his items go back for it, and this ping tries later
  if (waiting && turn.isBusy) {
    await waiting.giveBack();

    return 'dropped';
  }
  if (!waiting) {
    if (owesHandoff) await countHandoffAsk($, 1);
    const sent = await selfSubmit(
      $,
      'keep-hot',
      owesHandoff ? LAST_PING : PING,
      true,
      () => prepareTurn($, view),
    );
    if (owesHandoff && sent !== 'landed') await countHandoffAsk($, -1);

    return sent;
  }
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
// a few seconds past the reset, so the window has turned before 🔥 is armed again
const WAKE_SLACK_MS = 5000;
// the window this process already sent its last ping in: a refused one never retries every poll
let lateWindow: number | undefined;

// the waker (FRM-500): `waker:<id>` not holding `{ off: true }` switches it on for that session, its own stash reads the meter on the idle poll
// and tells the session only when the 5h window changes its rung, no model between
export const WAKER = 'waker:';
export const WAKER_RUNG = 'waker-rung:';
export const WAKER_CLAIM = 'waker-claim:';
// the reset a watched thread that met the 5h limit waits for
export const WAKER_LIMIT = 'waker-limit:';
// the reset whose line went out: the meter and a refusal name one reset seconds apart, and it owes one line
export const WAKER_TOLD = 'waker-told:';
const WAKER_CLAIM_MS = 30_000;
const WAKER_LATE_MS = 5 * 60 * MINUTE_MS;
const WAKER_ME = `${ Math.random() }`;
// off is a written value, so the coordinator's default arms only a key never written; `since` marks a shift's start
export const isWatchOn = (key: unknown) =>
  Boolean(key) && (key as { off?: boolean }).off !== true;
// WAKER_TOLD as this process knows it: a store that refuses the write buys no second line
let toldReset: number | undefined;
let wakerUnsaved: { stored: WakerKept | undefined } | undefined;

// a line this poll owes and what it changes: a new rung, or the reset it tells of; `kept` is the rung it found
type WakerDue = {
  kept?:   WakerKept;
  line:    string;
  reset?:  number;
  stored?: WakerKept;
};

async function wakerNumbers($: EngineInterface) {
  const out = {} as WakerNumbers;

  for (const k of WAKER_KEYS) out[ k ] = await readNumber($, k);

  return out;
}

// written before the line goes, since a submit may resolve only at its turn's end: that turn's own steps, or a reload
// inside it, find the line told
async function wakerTell($: EngineInterface, sid: string, due: WakerDue) {
  try {
    if (due.stored) await $.store.set(WAKER_RUNG + sid, due.stored);
    else {
      toldReset = due.reset;
      await $.store.set(WAKER_TOLD + sid, due.reset);
      await $.store.delete(WAKER_RUNG + sid);
      await $.store.delete(WAKER_LIMIT + sid);
    }
    wakerUnsaved = undefined;
  } catch {
    // a store that refuses the rung must not buy a turn per poll
    wakerUnsaved = { stored: due.stored };
  }
}

// the line never entered: what it stood on comes back, unless a later line took its place meanwhile; a store that
// refuses that too leaves it to this process
async function wakerUntell($: EngineInterface, sid: string, due: WakerDue) {
  if (due.reset !== undefined) toldReset = 0;
  wakerUnsaved = { stored: due.kept };
  try {
    const now = (await $.store.get(WAKER_RUNG + sid)) as WakerKept | undefined;
    if (now?.at === due.stored?.at) {
      if (due.reset !== undefined) {
        await $.store.delete(WAKER_TOLD + sid);
        await $.store.set(WAKER_LIMIT + sid, due.reset);
      }
      if (due.kept) await $.store.set(WAKER_RUNG + sid, due.kept);
      else await $.store.delete(WAKER_RUNG + sid);
    }
    wakerUnsaved = undefined;
  } catch {}
}

// a turn's end, clean inside the grace or cut by the limit (its end names an error, seen at five cuts on 21 Dec): a
// watched thread keeps the reset it waits for until its line went out, and any thread tells the fleet's usage file, whose
// figure may still read under 100 %
export async function limitAtTurnEnd($: EngineInterface) {
  const sid = await currentId($);
  const home = await homeDir($).catch(() => undefined);
  if (!sid || !home) return;
  const [ meter, file, rows ] = await Promise.all([
    paceMeterOf($),
    usageFile($),
    $.process.run([ 'sh', '-c', LIMIT_ROWS, 'sh', home, sid ]),
  ]);
  const weekly = file?.rate_limits?.seven_day?.used_percentage;
  const reset = limitResetOf(
    rows.stdout,
    await $.clock.now(),
    meter && {
      isWeeklySpent: typeof weekly === 'number' && weekly >= 100,
      resetsAt:      meter.resetsAt,
    },
  );
  if (!isWatchOn(await $.store.get(WAKER + sid)))
    await $.store.delete(WAKER_LIMIT + sid);
  else if (reset !== undefined && !(await isTold($, sid, reset)))
    await $.store.set(WAKER_LIMIT + sid, reset);
  // a grace note names no quota, so only a refused request speaks for the fleet
  const refused = limitResetOf(rows.stdout, await $.clock.now());
  if (refused !== undefined) await markRefused($, refused);
}

async function isTold($: EngineInterface, sid: string, reset: number) {
  const told = toldReset ?? (await $.store.get(WAKER_TOLD + sid));

  return typeof told === 'number' && isSameWindow(told, reset);
}

async function keptRung($: EngineInterface, sid: string) {
  return wakerUnsaved
    ? wakerUnsaved.stored
    : ((await $.store.get(WAKER_RUNG + sid)) as WakerKept | undefined);
}

// the line this poll owes, none when the rung stands; the stored rung of another window counts as none
async function wakerDue(
  $: EngineInterface,
  sid: string,
): Promise<WakerDue | undefined> {
  if (!isWatchOn(await $.store.get(WAKER + sid))) return undefined;
  if (!(await partsShown($))('stash.waker-watch')) return undefined;
  let kept = await keptRung($, sid);
  const isMain = (await selfRecord($))?.role === MAIN_ROLE;
  // the clock says a window ended, never a meter write: a frozen file is what a stopped fleet leaves
  const clockNow = await $.clock.now();
  // a met limit has no bound: a mac asleep past the reset still wakes who it stopped
  const limit = (await $.store.get(WAKER_LIMIT + sid)) as number | undefined;
  if (
    limit !== undefined &&
    clockNow >= limit &&
    !(await isTold($, sid, limit))
  )
    return {
      kept,
      line:  wakerNewWindow(limit, await paceMeterOf($)),
      reset: limit,
    };
  if (kept && clockNow >= kept.resetsAt) {
    // a watch off for a whole window has no reset to tell of
    if (
      isRungHeld(kept.rung) &&
      clockNow - kept.resetsAt < WAKER_LATE_MS &&
      !(await isTold($, sid, kept.resetsAt))
    )
      return {
        kept,
        line:  wakerNewWindow(kept.resetsAt, await paceMeterOf($)),
        reset: kept.resetsAt,
      };
    await $.store.delete(WAKER_RUNG + sid);
    kept = undefined;
  }
  const meter = await paceMeterOf($);
  if (!meter || (await isTold($, sid, meter.resetsAt))) return undefined;
  // another thread met the limit while this one sat idle
  if (
    meter.isRefused &&
    meter.resetsAt > meter.now &&
    !(limit !== undefined && isSameWindow(limit, meter.resetsAt))
  )
    await $.store.set(WAKER_LIMIT + sid, meter.resetsAt);
  const isSame = kept && isSameWindow(kept.resetsAt, meter.resetsAt);
  const was = isSame ? kept : undefined;
  const told = was?.isMuted ? undefined : was;
  // 💨 alone makes the fleet park; the rungs are kept as they come, so the reset still owes its line
  const isAway = Boolean(await afkInEffect($));
  if (!isAway && told && isRungHeld(told.rung))
    return {
      kept:   was,
      line:   wakerLifted(meter),
      stored: {
        ...told,
        at:         meter.now,
        isHereTold: told.rung === 'stop',
        isMuted:    true,
      },
    };
  const numbers = await wakerNumbers($);
  const lanes = await parkedLanes($, meter.resetsAt, told?.at);
  // a park called in words since the last line stands like the waker's own
  const isCalled = (lanes.calledAt ?? 0) > (told?.at ?? 0);
  const rung = wakerRung(
    meter,
    isCalled ? 'park-over' : told?.rung,
    numbers,
    lanes.calledAt !== undefined ||
      (lanes.isUnderRung && isRungParked(told?.rung)),
  );
  // a held rung waits for the clock's reset, whatever a meter a few seconds off says
  const isPastReset = meter.resetsAt <= meter.now;
  if (kept && (!isSame || (!rung && !(isPastReset && isRungHeld(kept.rung)))))
    await $.store.delete(WAKER_RUNG + sid);
  if (!rung || rung === 'between') return undefined;
  // an alarm ends the window's ladder, whoever heard it
  if (was?.rung === 'stop' && rung !== 'stop') return undefined;
  if (!(isCalled && rung === 'resume') && !isLineDue(rung, meter, told))
    return undefined;
  // the lanes it woke in the last hour are spending already
  if (
    rung === 'burn' &&
    told?.rung === 'resume' &&
    (told.at ?? 0) >= meter.resetsAt - numbers[ 'waker-burn' ] * MINUTE_MS
  )
    return undefined;
  const stored: WakerKept = {
    at:       meter.now,
    isAgain:  told?.rung === rung,
    resetsAt: meter.resetsAt,
    rung,
    used:     meter.used,
  };
  if (isAway || !isRungHeld(rung))
    return { kept: was, line: wakerLine(rung, meter, isMain), stored };
  stored.isMuted = true;
  if (rung === 'stop' && isMain && !was?.isHereTold) {
    stored.isHereTold = true;

    return { kept: was, line: wakerHere(meter.used), stored };
  }
  if (rung !== was?.rung) await $.store.set(WAKER_RUNG + sid, stored);

  return undefined;
}

// one poller's line: a claim younger than WAKER_CLAIM_MS is another process's, and a write it lost reads back as theirs
async function wakerClaim($: EngineInterface, sid: string) {
  const now = await $.clock.now();
  const was = (await $.store.get(WAKER_CLAIM + sid)) as
    | { at: number; by: string }
    | undefined;
  if (was && was.by !== WAKER_ME && now - was.at < WAKER_CLAIM_MS) return false;
  await $.store.set(WAKER_CLAIM + sid, { at: now, by: WAKER_ME });
  const held = (await $.store.get(WAKER_CLAIM + sid)) as
    | { by: string }
    | undefined;

  return held?.by === WAKER_ME;
}

// idle: the line is the turn; a refused one gives its rung back, so the next poll sends it again
async function wakerTick($: EngineInterface, view: ViewDoors) {
  const sid = await currentId($);
  if (!sid || (await isTurnBusy($))) return;
  const due = await wakerDue($, sid);
  if (!due || !(await wakerClaim($, sid))) return;
  await wakerTell($, sid, due);
  const outcome = await selfSubmit($, 'waker', due.line, false, () =>
    prepareTurn($, view),
  );
  if (outcome !== 'landed') {
    await wakerUntell($, sid, due);
    await armHot($, view);
  }
  await $.store.delete(WAKER_CLAIM + sid);
}

// busy: the line joins the running step
export async function wakerStep($: EngineInterface) {
  const sid = await currentId($);
  const due = sid ? await wakerDue($, sid) : undefined;
  if (!sid || !due || !(await wakerClaim($, sid))) return undefined;
  await wakerTell($, sid, due);
  await $.store.delete(WAKER_CLAIM + sid);

  return due.line;
}

// a hidden part is off whole, and its expiry runs only while shown, so a `since` it left behind means no shift
async function isShiftOn(
  $: EngineInterface,
  key: { since?: number } | undefined,
) {
  return key?.since !== undefined && (await partsShown($))('stash.waker-watch');
}

// a shift nobody ended goes when the window it started in resets, never before a line that reset still owes: the key goes
// back to what the start found, and a seat's default fills one it found empty
async function wakerExpire($: EngineInterface, sid: string, view: ViewDoors) {
  const key = (await $.store.get(WAKER + sid)) as
    | { since?: number; until?: number; was?: unknown }
    | undefined;
  if (!key || !(await isShiftOn($, key))) return;
  const now = await $.clock.now();
  if (key.until === undefined) {
    // only a window still ahead, so an old file never ends a shift it just began
    const ahead = (await paceMeterOf($).catch(() => undefined))?.resetsAt;
    if (ahead && ahead > now)
      await $.store.set(WAKER + sid, { ...key, until: ahead });

    return;
  }
  const until = key.until;
  const kept = await keptRung($, sid);
  // the limit and the rung may name this reset seconds later than the meter did
  const isOwed = [
    await $.store.get(WAKER_LIMIT + sid),
    kept && isRungHeld(kept.rung) ? kept.resetsAt : undefined,
  ].some((t) => typeof t === 'number' && isSameWindow(t, until));
  if (now <= until || isOwed) return;
  if (key.was) await $.store.set(WAKER + sid, key.was);
  else await $.store.delete(WAKER + sid);
  await seatDefaults($, view).catch(() => undefined);
}

// a watched seat that wrote no key while the all-sessions part was off: the poll arms it once the part is back
let isSeatDeferred = false;
// every 4 s in every session, so one with no watch stops at two reads
export async function wakerPoll($: EngineInterface, view: ViewDoors) {
  const sid = await currentId($);
  if (sid && isSeatDeferred && (await partsShown($))('stash.waker-watch')) {
    isSeatDeferred = false;
    if ((await $.store.get(WAKER + sid)) === undefined)
      await $.store.set(WAKER + sid, { on: true });
  }
  if (!sid || !(await $.store.get(WAKER + sid))) return;
  await wakerTick($, view);
  await wakerExpire($, sid, view);
}

// until 2027-01-21: the waker was named pace. a thread takes its own old keys at its start, before its seat's default, so
// an old off stands; his numbers and the switch are copied, since a thread not reloaded yet still reads the old ones. a new
// key already written is never overwritten
let isPaceTaken = false;
async function takePaceKeys($: EngineInterface, sid: string) {
  for (const part of [ '', '-rung', '-limit' ]) {
    const [ was, is ] = [ `pace${ part }:${ sid }`, `waker${ part }:${ sid }` ];
    const old = await $.store.get(was);
    if (old === undefined) continue;
    if ((await $.store.get(is)) === undefined) await $.store.set(is, old);
    await $.store.delete(was);
  }

  for (const name of WAKER_KEYS) {
    if (!name.startsWith('waker-')) continue;
    const old = await $.store.get(name.replace('waker', 'pace'));
    if (typeof old === 'number' && (await $.store.get(name)) === undefined)
      await saveKnobNumber($, name, old);
  }
  const shown = (await $.store.get('shown')) as
    | Record<string, boolean>
    | undefined;
  if (
    shown?.[ 'stash.pace-watch' ] === false &&
    shown[ 'stash.waker-watch' ] === undefined
  )
    await setPartShown($, 'stash.waker-watch', false);
}

// a seat starts on: 🔋 main clio's and tilde's, 🔥 every session's at its start and a seated member's at every turn end too
// (FRM-729:W11); a written key, off included, stands
export async function seatDefaults(
  $: EngineInterface,
  view: ViewDoors,
  isStart = false,
) {
  const sid = await currentId($);
  if (!sid) return;
  const role = (await selfRecord($))?.role;
  // a move that failed runs again before a default could stand over his old off
  if (isStart) isPaceTaken = false;
  if (!isPaceTaken) {
    await takePaceKeys($, sid);
    isPaceTaken = true;
  }
  const now = await $.clock.now();
  if (isWatchSeat(role) && (await $.store.get(WAKER + sid)) === undefined) {
    if ((await partsShown($))('stash.waker-watch'))
      await $.store.set(WAKER + sid, { on: true });
    else isSeatDeferred = true;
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
// turn keeps who holds 💨 while dima is afk, or hears when it went off
export async function prepareTurn($: EngineInterface, view: ViewDoors) {
  state.hotRun = {};
  await view.load();
  const away = await afkInEffect($).catch(() => undefined);
  const kept = await readAfk($).catch(() => undefined);

  return { away, offAt: kept?.on ? undefined : kept?.at };
}

// a stray thread stays warm 5 h of pings, about one rewrite of its cache (a read is 0.1×, a write 1.25×); a clio seat
// stays 24 h, so a 24/7 coordinator keeps warm overnight and a forgotten one stops within a day (FRM-729:W14, W15)
const CLIO_SEAT_HOURS = 24;
const HOUR_MS = 60 * MINUTE_MS;
export async function coolHours($: EngineInterface) {
  if (state.hot?.hours !== undefined) return state.hot.hours;
  state.role = (await selfRecord($).catch(() => undefined))?.role ?? state.role;
  if (state.role === MAIN_ROLE || state.role === WING_ROLE)
    return CLIO_SEAT_HOURS;

  return readNumber($, 'hot-hours');
}
async function isCooled($: EngineInterface, now: number) {
  if (state.realEndedAt === undefined) return false;

  return now - state.realEndedAt >= (await coolHours($)) * HOUR_MS;
}

// no ping comes after one sent now, and the thread has no handoff to go cold with
async function isHandoffOwed($: EngineInterface, now: number) {
  const everyMs = (await readNumber($, 'hot-minutes')) * MINUTE_MS;

  return (
    (await isCooled($, now + everyMs)) &&
    (await isHandoffDue($).catch(() => false))
  );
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
  // asked and none came: the second ask waits minutes, never the ping's whole hour
  const isLate =
    (await isHandoffAsked($).catch(() => false)) &&
    (await isHandoffOwed($, now));
  const everyMs = isLate
    ? HOT_RETRY_MS
    : (await readNumber($, 'hot-minutes')) * MINUTE_MS;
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
  if (now - since >= CACHE_MS) return;
  const owesHandoff = await isHandoffOwed($, now);
  if (!owesHandoff && (await isCooled($, now))) return;
  // a spent 5h window takes no ping: it goes just past the reset, while the cache still lives then
  const m = await paceMeterOf($).catch(() => undefined);
  if (m && m.resetsAt > m.now && m.used >= 100) {
    $.clock.after(m.resetsAt + WAKE_SLACK_MS - now, () =>
      fireHot($, view, mine, since),
    );

    return;
  }
  $.ui.log('x-mod-stash keep-hot: pinged the idle session');
  const outcome = await sendPing($, view, owesHandoff);
  // a ping that never went in tries again a few minutes on, never in a loop at once; its clock stays the last real
  // turn's end, so a cache that died meanwhile gets none
  if (outcome === 'landed' || (!state.hot && !(await isAfkWarm($)))) return;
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
  const owesHandoff = await isHandoffOwed($, m.now);
  // the handoff's own ping was the last one
  if (!owesHandoff && (await isHandoffAsked($).catch(() => false))) return;
  lateWindow = m.resetsAt;
  $.ui.log('x-mod-stash keep-hot: the last ping before the reset');
  const outcome = await sendPing($, view, owesHandoff);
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
  const pressed = (await $.store.get(AUTO_WIND + sid)) as AutoWind | undefined;
  if ((await selfRecord($))?.role !== MAIN_ROLE) return pressed?.on ?? true;
  const away = await readAfk($);
  const shift = (await $.store.get(WAKER + sid)) as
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

// a start or a reload takes back the last real turn's end `$.state` kept; none kept (a fresh start, a store from before
// the clock) waits for the next turn end
export async function restoreHotClock($: EngineInterface) {
  const kept = (await $.state.get(HOT_REAL_END).catch(() => undefined))?.value;
  state.realEndedAt = typeof kept === 'number' ? kept : undefined;
}
async function holdRealEnd($: EngineInterface, at: number) {
  state.realEndedAt = at;
  await $.state.set(HOT_REAL_END, at).catch(() => undefined);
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
  wakerUnsaved = undefined;
  toldReset = undefined;
  isPaceTaken = false;
  isSeatDeferred = false;
}
