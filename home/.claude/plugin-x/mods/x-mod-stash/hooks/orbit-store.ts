import type { EngineInterface } from 'claude-code';

import type {
  OrbitAsk,
  StashEntry,
  StashOrbit,
  StashTick,
} from '../types/stash.d.ts';
import { isMobile, readFolds, resumeBoard, setMobile } from './board-state.ts';
import { badge, emoji } from './emoji-names.ts';
import { mounted } from './fields-rules.ts';
import { isShown } from './orbit-ask-kind.ts';
import { fromLine } from './orbit-ask-origin.ts';
import {
  allAsksTicks,
  herdrTicks,
  isFresh,
  isPressOn,
  isRiding,
  opAskIds,
  planMarked,
  spentMark,
  steeredOrbit,
} from './orbit.ts';
import {
  currentId,
  homeDir,
  identity,
  sessionName,
} from './session-identity.ts';
import { HERDR_READ } from './store-keys.ts';
import { markActive } from './turn.ts';
import { errorText, KEPT_MS, serial } from './util.ts';

// this session's orbit and dima's tick records: the one owner of `$.state` orbit and ticks, the store's `asks:` mirror
// and the `kept:` copy a resumed process draws from; every change goes through these functions
const ORBIT = { key: 'orbit', plugin: 'x-mod-stash' } as const;

export const PREFIX = 'asks:';
// what the board draws from this session's $.state, kept per conversation in the store, so a session resumed in a new
// process — a mac reboot relaunches every one — draws it again: $.state starts empty there (dima's ✨ wisps, 10-13 16:26
// orbit and the sessions rows, 16:44 phases); kept past an exit, dropped after a week unused
export const KEPT = 'kept:';
export const EMPTY_ORBIT: StashOrbit = { asks: [], next: 1, turns: 0 };
// mirrors `$.state`'s orbit, which survives a reload: a get inside one dispatch reads the moment it began
let orbit: StashOrbit = EMPTY_ORBIT;
// false until this process read its orbit back, from $.state or the kept store; until then nothing is kept, so an
// empty module copy never writes over the kept one
let isOrbitLoaded = false;
// kept in $.state for this session, and its open asks mirrored into the store, where the board's `🪐 n` counts every
// session's
export async function saveOrbit(
  $: EngineInterface,
  next: StashOrbit,
  // the one ask a steer box saved: only its steer is typing; every other ask is a read the save carried along
  typedId?: string,
) {
  // as currentOrbit: a read from before this process's last write never wins, or a steer typed since reads as cleared
  const read = await $.state.get(ORBIT).catch(() => undefined);
  const was =
    (!orbitWrites && (read?.version ?? 0) >= orbitVersion
      ? read?.value?.asks
      : undefined) ?? orbit.asks;
  const now = await $.clock.now();
  orbit = {
    ...next,
    asks: next.asks.map((a) =>
      mounted(
        was.find((w) => w.id === a.id),
        a.hidden && a.hidden.at === undefined
          ? { ...a, hidden: { ...a.hidden, at: now } }
          : a,
        a.id === typedId,
      ),
    ),
  };
  const isKept = await keepOrbit($);
  if (isKept) await keepState($, { orbit }).catch(() => undefined);
  const sid = await currentId($);
  if (!sid) return isKept;
  const held = orbit.asks.filter((a) => !a.isResolved);
  const open = held.filter(isShown);
  const asks = open.map((a) => a.text);
  // a hidden ask still holds the fleet's counter by this key, so no thread mints its id
  if (held.length)
    await $.store
      .set(PREFIX + sid, {
        asks,
        at:    now,
        items: open.map((a) => ({
          id:   a.id,
          pick: a.pick,
          text: a.text,
          ...(a.area ? { area: a.area } : {}),
          ...(a.areaEmoji ? { areaEmoji: a.areaEmoji } : {}),
          ...(a.from
            ? { from: { ...a.from, line: fromLine(a.from, badge) } }
            : {}),
          ...(a.kind ? { kind: a.kind } : {}),
          ...(a.title ? { body: a.body, title: a.title } : {}),
          ...(a.why ? { why: a.why } : {}),
          ...(a.link ? { link: a.link } : {}),
          ...(a.mark ? { mark: a.mark } : {}),
          ...(a.steer ? { steer: a.steer } : {}),
          ...(a.isLocked ? { isLocked: true } : {}),
          ...((a.round ?? 1) > 1
            ? { asked: a.asked, before: a.before, round: a.round }
            : {}),
        })),
        label: identity.label,
        name:  await sessionName($),
      } satisfies StashEntry)
      .catch(() => undefined);
  else await $.store.delete(PREFIX + sid).catch(() => undefined);
  orbitSaved++;

  return isKept;
}
// the orbit saves this process made, so the herdr state file follows one that ran outside a hook (a steer's timed save)
let orbitSaved = 0;
export const orbitSaves = () => orbitSaved;

// every get of one dispatch reads one moment (engine.md), so a hook running while he presses reads from before the
// press and would put that copy back: a read older than this process's last write, or racing one, never wins
let orbitVersion = 0;
let orbitWrites = 0;
async function keepOrbit($: EngineInterface) {
  orbitWrites++;
  try {
    orbitVersion = (await $.state.set(ORBIT, orbit)).version;

    return true;
  } catch (err) {
    await $.ui.log(`x-mod-stash: orbit was not kept: ${ errorText(err) }`);

    return false;
  } finally {
    orbitWrites--;
  }
}

// the orbit as $.state holds it now: a reload can run a hook before session.start reads it back, and a module copy
// that never loaded would write an empty orbit over the kept one (FRM-381: «coder wiped the orbit»)
export async function currentOrbit($: EngineInterface) {
  const read = await $.state.get(ORBIT).catch(() => undefined);
  const kept = read?.value;
  if (kept && !orbitWrites && (read?.version ?? 0) >= orbitVersion) {
    orbit = steeredOrbit(kept);
    orbitVersion = read?.version ?? 0;
  }
  // a new process whose first hook is a turn's end, before its start (an app restart mid-turn): the kept copy first
  else if (!kept && !isOrbitLoaded)
    orbit = await resumeState($).catch(() => EMPTY_ORBIT);
  isOrbitLoaded = true;

  return orbit;
}
// one mark or steer write at a time: two boxes saved together each read the orbit before the other wrote it, and the
// later save put the earlier one's steer back to none while its box still showed it (FRM-492)
// a read-change-write of the orbit or the ticks, each whole; a step never queues another, which would wait on itself
export const inMarking = serial();
// dima's tick as x-mod-guard reads it: written here, from his own press alone, so no tool call can forge one (FRM-427);
// one press is one marking step, deciding from one read: a tick's record lands before its mark, so a tool call that
// takes the mark finds it; an untick clears the mark first, so no tick is ever marked without its record
const TICKS = { key: 'ticks', plugin: 'x-mod-stash' } as const;
// every live tick counts at the guard (FRM-510), so a record leaves only past the guard's own 2 h, never by a count
const TICK_LIVE_MS = 2 * 60 * 60 * 1000;
// as the orbit's read: a read from before this process's last write never wins
let ticksKept: { sid?: string; value: StashTick[]; version: number } = {
  value:   [],
  version: 0,
};
async function readTicks($: EngineInterface) {
  const read = await $.state.get(TICKS);
  // a new session id: its state was reset under this process, so the kept ticks are another conversation's
  const sid = await currentId($);
  if (sid !== ticksKept.sid || read.version >= ticksKept.version)
    ticksKept = { sid, value: read.value ?? [], version: read.version };

  return ticksKept.value;
}
async function writeTicks($: EngineInterface, value: StashTick[]) {
  const { version } = await $.state.set(TICKS, value);
  ticksKept = { sid: ticksKept.sid, value, version };
}
export async function recordTicks(
  $: EngineInterface,
  asks: (OrbitAsk & { herdrAt?: number })[],
  isTicked: boolean,
) {
  // the press still marks: a tick with no record fails closed at the guard; a drop that fails leaves his taken-back
  // tick honoured for its 2 h, so that one tells him
  try {
    const now = await $.clock.now();
    const live = (await readTicks($)).filter((t) => now - t.at <= TICK_LIVE_MS);
    const rest = live.filter((t) => !asks.some((a) => a.id === t.id));
    // a tick pressed again with a new steer keeps what its first press left: a message already let through stays spent
    const ticks = allAsksTicks(asks, now).map((t) => {
      const wakes = live.find((l) => l.id === t.id)?.wakes;

      return wakes && t.wakes ? { ...t, wakes } : t;
    });
    await writeTicks($, isTicked ? [ ...rest, ...ticks ] : rest);
  } catch (err) {
    $.ui.log(`x-mod-stash: tick record not written: ${ errorText(err) }`);
    if (!isTicked)
      $.ui.toast(
        `${ emoji('tick') } untick not recorded: the guard may still honour this tick for 2 h`,
      );
  }
}
// dima's yes on an agent's message quoting one command (FRM-742): a tick of its own, one a message, a new yes replacing the last
export async function recordTick($: EngineInterface, tick: StashTick) {
  const now = await $.clock.now();
  const rest = (await readTicks($)).filter(
    (t) => now - t.at <= TICK_LIVE_MS && t.id !== tick.id,
  );
  await writeTicks($, [ ...rest, tick ]);
}
// one message to a cold thread his tick names (FRM-784): the ask's id when one stands, spent as it is found, so two sends at
// once never share it. `sids`: every live thread the message may reach by its name; one he never ticked among them spends none
export function takeWake($: EngineInterface, sids: string[]) {
  return inMarking(async () => {
    const now = await $.clock.now();
    const kept = await readTicks($);
    const tick = kept.find(
      (t) =>
        now - (t.pressedAt ?? t.at) <= TICK_LIVE_MS &&
        sids.every((sid) => t.wakes?.includes(sid)),
    );
    if (!tick) return undefined;
    await writeTicks(
      $,
      kept.map((t) =>
        t === tick
          ? { ...t, wakes: t.wakes?.filter((w) => !sids.includes(w)) }
          : t,
      ),
    );

    return tick.id;
  });
}
export function giveWakeBack($: EngineInterface, id: string, sids: string[]) {
  return inMarking(async () => {
    await writeTicks(
      $,
      (await readTicks($)).map((t) =>
        t.id === id ? { ...t, wakes: [ ...(t.wakes ?? []), ...sids ] } : t,
      ),
    );
  });
}
export async function dropTicks($: EngineInterface, id: string) {
  const kept = await readTicks($);
  if (kept.some((t) => t.id === id))
    await writeTicks(
      $,
      kept.filter((t) => t.id !== id),
    );
}
type Kept = {
  folds?:  Record<string, boolean>;
  mobile?: boolean;
  orbit?:  StashOrbit;
};
// a part at its empty value keeps nothing, so a /clear leaves no copy of the conversation it left
const isKeptBlank = (k: Kept) =>
  !(k.orbit?.asks.length || k.orbit?.plan) &&
  !Object.keys(k.folds ?? {}).length &&
  !k.mobile;
let keptJson = '';
// the conversation a /clear or a /resume is leaving, until the one it goes to has its orbit: between the new id and its
// restore $.state is empty, and a poll there would write «no asks» over what the new one kept
let leaving: string | undefined;
export const leaveOrbit = (sid: string | undefined) => {
  leaving = sid;
};
export const isOrbitAway = (sid: string) =>
  leaving !== undefined && sid !== leaving;
// every $.state part the board draws, written when one changed; a save passes its new value, since a read in the
// same dispatch still sees the old one
export async function keepState($: EngineInterface, fresh: Kept = {}) {
  if (!isOrbitLoaded) return;
  const sid = await currentId($);
  if (!sid || (isOrbitAway(sid) && !fresh.orbit)) return;
  const k: Kept = {
    folds:  fresh.folds ?? (await readFolds($)),
    mobile: fresh.mobile ?? (await isMobile($)),
    orbit:  fresh.orbit ?? (await $.state.get(ORBIT)).value,
  };
  const json = JSON.stringify([ sid, k ]);
  if (json === keptJson) return;
  keptJson = json;
  if (isKeptBlank(k)) await $.store.delete(KEPT + sid);
  else await $.store.set(KEPT + sid, { ...k, at: await $.clock.now() });
}

// a new process with an empty $.state takes back what its conversation kept: folds, mobile mode and held pings into
// $.state now, the orbit returned for the start to load; a lock the old process held clears at the next turn end
async function resumeState($: EngineInterface): Promise<StashOrbit> {
  const sid = await $.session.id();
  const kept = (await $.store.get(KEPT + sid)) as Kept | undefined;
  if (!kept) return EMPTY_ORBIT;
  await resumeBoard($, kept);
  if (!kept.orbit) return EMPTY_ORBIT;
  // a new process draws a fresh pane: no box holds what the old one mounted with (FRM-492)
  const o = steeredOrbit(kept.orbit);

  return { ...o, asks: o.asks.map(({ shown: _, ...a }) => a) };
}

// the orbit this process holds now, read in a hook that cannot await
export const orbitNow = () => orbit;

// a write of the orbit alone, no store mirror and no shelf: what a box mounted with
export async function putOrbit($: EngineInterface, next: StashOrbit) {
  orbit = next;

  return keepOrbit($);
}

// `/resume` in a running process: the conversation it went back to draws what it kept, never an empty orbit saved over it
export async function resumeOrbit($: EngineInterface) {
  const kept = await resumeState($).catch(() => EMPTY_ORBIT);
  await putOrbit($, EMPTY_ORBIT);
  await saveOrbit($, kept);
}

// a start takes the orbit a reload kept in $.state, or the conversation's kept copy
export async function startOrbit(
  $: EngineInterface,
  kept: StashOrbit | undefined,
) {
  orbit = kept
    ? steeredOrbit(kept)
    : await resumeState($).catch(() => EMPTY_ORBIT);
  isOrbitLoaded = true;
}

// herdr's presses for this session past what it read last; the file is herdr's board's alone, so this side only reads
// and keeps its own watermark. x-mod-guard reads the same file as his tick (FRM-544); no rule keeps an agent's write out of it
async function herdrMarksOf($: EngineInterface, sid: string) {
  const home = await homeDir($).catch(() => undefined);
  const text = await $.fs
    .read(`${ home }/.claude/shelf/orbit-ticks/${ sid }.jsonl`)
    .catch(() => '');
  const read = await $.store.get(HERDR_READ + sid).catch(() => undefined);
  const after = typeof read === 'number' ? read : 0;

  return { after, ...herdrTicks(text, after) };
}
// dima's presses on herdr's board join this session's own orbit, as if made here; a steer typed here stays in its box over
// the press's (PK-149)
export async function absorbMarks(
  $: EngineInterface,
  isTyped: (askId: string) => boolean,
) {
  const sid = await currentId($);
  // the conversation arriving has no orbit yet: its presses wait for the next read
  if (!sid || isOrbitAway(sid)) return;
  const herdr = await herdrMarksOf($, sid);
  if (herdr.last <= herdr.after) return;
  // his tick from herdr is an event: the bookkeeping jobs tick at 4 s again
  await markActive($);
  let isSaved = false;
  // asks his newer ↩️ took back from an accepted mark: their tick record goes too, so the guard honours no tick the
  // board no longer shows
  const retracted: OrbitAsk[] = [];
  const accepted: (OrbitAsk & { herdrAt?: number })[] = [];
  await inMarking(async () => {
    const o = await currentOrbit($);
    isSaved = await saveOrbit($, {
      ...o,
      asks: o.asks.map((a) => {
        // a new herdr press replaces the ask's mark, the newest press winning as at x-mod-guard: his ↩️ then 🛎
        // is a tick (it once kept the first, which locked him out, sixth sense round 1 on FRM-544); it marks only
        // the question he read, never the round a follow put under the same id
        const h = herdr.marks[ a.id ];
        const m = isPressOn(h, a) ? h : undefined;
        if (!m) return a;
        const isOlder = m.at !== undefined && m.at < (a.pressedAt ?? 0);
        if (a.isResolved) {
          if (!isOlder && m.mark !== 'accepted') retracted.push(a);

          return a;
        }
        const hasNewSteer =
          !isTyped(a.id) &&
          m.steeredAt !== undefined &&
          m.steeredAt >= (a.steeredAt ?? 0);
        // the running turn heard this very answer; another one pressed since, or the same with a steer it has not
        // heard, is his newer word, read on an ask that is open again (FRM-768)
        if (
          a.isLocked &&
          (isOlder ||
            (m.mark === a.mark &&
              !m.isRetaken &&
              !(hasNewSteer && m.steer && m.steer !== a.steer)))
        )
          return a;
        const was = a.isLocked ? spentMark(a) : a;
        // his newest press and his newest steer are two answers, each with its own time: a late read leaves what
        // reading each in its order would
        const said = hasNewSteer
          ? { ...was, steer: m.steer, steeredAt: m.steeredAt }
          : was;
        if (isOlder) return said;
        // a herdr ↩️ takes back a tick a turn already took, whose mark the turn end cleared: the deck's tick is a
        // toggle, and the record would still stand for its 2 h
        if (m.mark !== 'accepted') retracted.push(a);
        // his 🛎 from herdr gets the tick record a seat-board 🛎 gets: x-herdr-orbit prunes the press once read
        // and the turn that takes the ask clears its mark, so the record is what x-mod-guard honours for 2 h
        // (clio's o49 at 19:30, wing 1's o13 at 19:08); a tick pressed again takes the older record's place, one tick
        if (m.mark === 'accepted') accepted.push({ ...a, herdrAt: m.at });

        return {
          ...said,
          isChanged:   false,
          isHerdrMark: true,
          mark:        m.mark,
          markedAt:    m.mark ? m.at : undefined,
          pressedAt:   m.at,
        };
      }),
      plan: planMarked(o.plan, herdr.marks.plan),
    });
    // in the same step: a press or a follow beside it would build its list on the one this replaces
    if (isSaved && retracted.length) await recordTicks($, retracted, false);
    if (isSaved && accepted.length) await recordTicks($, accepted, true);
  });
  // a press the orbit did not keep is read again at the next take
  if (isSaved && herdr.last > herdr.after)
    await $.store.set(HERDR_READ + sid, herdr.last).catch(() => undefined);
}
// dima marks or steers asks; a locked ask is the running turn's and stays as it is. a mark made while a turn runs
// rides that turn's next tool result (the tool.call hook); one the turn never reaches rides his next prompt — a
// hidden message appended instead started a turn of its own when it landed after the last read (dima, 20:31)
export async function markAsks(
  $: EngineInterface,
  change: (a: OrbitAsk) => OrbitAsk,
  isMark = false,
  typedId?: string,
) {
  await inMarking(() => markAsksNow($, change, isMark, typedId));
}
export async function markAsksNow(
  $: EngineInterface,
  change: (a: OrbitAsk) => OrbitAsk,
  isMark: boolean,
  typedId: string | undefined,
) {
  // only a 🛎️ or ↩️ press means dima is at the mac: a steer or a speak press never ends mobile mode (dima, 11:16)
  if (isMark) await setMobile($, false);
  const o = await currentOrbit($);
  const asks = o.asks.map((a) => (a.isLocked || a.isResolved ? a : change(a)));

  return saveOrbit($, { ...o, asks }, typedId);
}

export async function forgetAsks($: EngineInterface, sid: string) {
  await $.store.delete(PREFIX + sid);
}

// a kept state goes a week after its last save
export async function pruneKept($: EngineInterface, now: number) {
  for (const key of await $.store.keys()) {
    if (!key.startsWith(KEPT)) continue;
    const v = (await $.store.get(key)) as { at?: number } | undefined;
    if (now - (v?.at ?? 0) >= KEPT_MS) await $.store.delete(key);
  }
}

// the asks whose marks rode back on a tool call the model has not read yet: its next request reads them
const unread = new Set<string>();
export function unreadAs(asks: OrbitAsk[]) {
  for (const a of asks) unread.add(a.id);
}
export function marksRead() {
  unread.clear();
}
// an op written before his verdict would close or re-show an ask he sent back, or take a mark unheard: the ask it names
// that stands so
export const lateAsk = (o: StashOrbit, input: Record<string, unknown>) =>
  opAskIds(input).find(
    (id) =>
      unread.has(id) ||
      o.asks.some((a) => a.id === id && (isFresh(a) || isRiding(a))),
  );

export function resetOrbitStore() {
  unread.clear();
  orbit = EMPTY_ORBIT;
  isOrbitLoaded = false;
  orbitVersion = 0;
  orbitWrites = 0;
  orbitSaved = 0;
  ticksKept = { value: [], version: 0 };
  keptJson = '';
  leaving = undefined;
  inMarking.reset();
}
