import type { EngineInterface } from 'claude-code';

import type { StashEntry } from '../types/stash.d.ts';
import { jobSinceOf } from './job-starts.ts';
import { handBackJoins, JOIN_OWED, joinsOf } from './joins.ts';
import {
  type Afk,
  AFK_KEY,
  afkFrom,
  coolHours,
  HOT,
  hotOf,
} from './keep-warm.ts';
import { hasHandoff } from './last-handoff.ts';
import { coldFrom } from './look.ts';
import { isShown } from './orbit-ask-kind.ts';
import {
  currentOrbit,
  isOrbitAway,
  orbitSaves,
  PREFIX,
} from './orbit-store.ts';
import { parkedUntilOf } from './pace-park.ts';
import { backgroundWaits } from './parse.ts';
import { alivePids } from './pids.ts';
import { modelLabel, registry } from './roster.ts';
import {
  currentId,
  homeDir,
  identity,
  sessionName,
} from './session-identity.ts';
import { partsShown } from './settings-store.ts';
import {
  BAND_READ,
  HERDR_READ,
  MODEL,
  REPLY,
  type Reply,
  ROUND_WAIT,
  type RoundWait,
  warmSinceOf,
} from './store-keys.ts';
import { isTurnBusy, turn } from './turn.ts';
import { CONTEXT } from './usage.ts';
import { errorText, writeWhole } from './util.ts';
import { windShown } from './wind.ts';

// the session's record on the shelf for herdr: `herdr-state/<sid>.json` and `fleet.json`, their one writer, and the
// prune of a dead session's file

// FRM-568: what herdr draws for each session lives on the shelf, one file per session, since herdr reads no private store
// (frame AGENTS.md § the boundary); dima named the folder (21:36)
const STATE_DIR = 'board/herdr-state';
const FLEET_FILE = 'fleet.json';
const stateDir = (home: string) => `${ home }/.claude/shelf/${ STATE_DIR }`;
// what the thread is doing, by herdr/contracts/herdr-state.schema.json: a running turn is working, a turn's end with a
// background task alive or a 🔭 wait is waiting, else idle; `since` is when that began, a turn's end for the first state
// after it (FRM-618 slice D: a spinner that ran on while a thread only waited, W22, W23)
type Activity = { since: number; state: 'working' | 'waiting' | 'idle' };
export function activityOf(
  was: Activity | null,
  seen: {
    endedAt?: number;
    isBusy:   boolean;
    // its sixth sense has its round and lives
    round?:   string;
    tasks?:   Reply[ 'tasks' ];
    wait?:    string | null;
  },
  now: number,
): Activity {
  const isWaiting = isOwnWait(seen) || Boolean(seen.round);
  const state = seen.isBusy ? 'working' : isWaiting ? 'waiting' : 'idle';
  if (was?.state === state) return was;
  const fromTurn = !was || was.state === 'working';

  return {
    since: state !== 'working' && fromTurn ? (seen.endedAt ?? now) : now,
    state,
  };
}
// a reply's 🔭 line is stored with no tasks; beside tasks, `wait` is only their tally («ci done»), so the running ones
// decide, clio's standing watches never among them
const isOwnWait = (seen: { tasks?: Reply[ 'tasks' ]; wait?: string | null }) =>
  seen.tasks ? backgroundWaits(seen.tasks).length > 0 : Boolean(seen.wait);
// the sixth sense an unanswered round is out at, while it lives
async function roundWaitOf($: EngineInterface, sid: string) {
  const wait = (await $.store.get(ROUND_WAIT + sid).catch(() => undefined)) as
    | RoundWait
    | undefined;

  if (!wait) return undefined;
  const isLive = (await registry($)).some(
    (r) => r.isAlive && r.base.sid === wait.sid,
  );

  return isLive ? wait : undefined;
}
// kept in `$.state`, read where it is written: a module copy reset at a reload and moved idle's since back (engine.md)
const ACTIVITY = { key: 'activity', plugin: 'x-mod-stash' } as const;

// what this process last wrote, without its time, so an unchanged state costs no write
let stateWritten: string | undefined;
let fleetWritten: string | undefined;
async function writeState($: EngineInterface) {
  const sid = await currentId($);
  const home = await homeDir($).catch(() => undefined);
  if (!sid || !home || isOrbitAway(sid)) return;
  const get = (key: string) => $.store.get(key).catch(() => undefined);
  const isPartShown = await partsShown($);
  const joins = isPartShown('stash.joins')
    ? await joinsOf($, home, sid).catch(() => undefined)
    : undefined;
  const entry = (await get(PREFIX + sid)) as StashEntry | undefined;
  const reply = (await get(REPLY + sid)) as Reply | undefined;
  const taken = await get(HERDR_READ + sid);
  const bandTaken = await get(BAND_READ + sid);
  const ctx = await get(CONTEXT + sid);
  const model = await get(MODEL + sid);
  const o = await currentOrbit($);
  const kept = (await $.state.get(ACTIVITY).catch(() => undefined))?.value as
    | Activity
    | undefined;
  const isBusy = await isTurnBusy($);
  const roundWait = await roundWaitOf($, sid).catch(() => undefined);
  const round =
    isBusy || !roundWait ? undefined : `waiting on **${ roundWait.name }**`;
  const warmSince = warmSinceOf(reply);
  const activity = activityOf(
    kept ?? null,
    {
      endedAt: turn.endedAt,
      isBusy,
      round,
      tasks:   reply?.tasks,
      wait:    reply?.wait ?? null,
    },
    await $.clock.now(),
  );
  if (activity !== kept)
    await $.state.set(ACTIVITY, activity).catch(() => undefined);
  const state = {
    asks:      entry?.items ?? [],
    // the newest band press this thread read, so herdr's button ends its wait on the answer, never on a clock
    bandTaken: typeof bandTaken === 'number' ? bandTaken : 0,
    // null in a turn, with no turn on record yet, or with ❄️ switched off
    coldAt:
      isBusy || warmSince === undefined || !isPartShown('stash.cold')
        ? null
        : coldFrom(warmSince),
    ctx:        typeof ctx === 'number' ? ctx : null,
    // one it left with no work after it, so a cold thread with none says so
    handoff:    await hasHandoff($).catch(() => null),
    // open but hidden while it is fixed: herdr keeps the steer he types on one, which an ask gone from `asks` loses
    hiddenAsks: o.asks
      .filter((a) => !a.isResolved && !isShown(a))
      .map((a) => a.id),
    hot:      hotOf(await get(HOT + sid)) ?? null,
    // the hours of pings only this thread stays warm for: its own, else its seat's, else the 🎛️ default
    hotHours: await coolHours($),
    // hang-heal believes a job and a round for a while from their start
    jobSince: await jobSinceOf($).catch(() => null),
    // a row reads joined only once the turn that took it completed, a slash row too (dima's o3); switched off, none:
    // herdr pushes instead
    joins:    !joins
      ? null
      : {
          joined: joins.rows
            .filter((r) => joins.done.includes(r.id))
            .map((r) => r.id),
          // handed into a running turn, not joined yet: herdr empties its quill on these (FRM-564)
          taken: joins.rows
            .filter(
              (r) => joins.taken.includes(r.id) && !joins.done.includes(r.id),
            )
            .map((r) => r.id),
          waiting: joins.rows
            .filter((r) => !joins.done.includes(r.id))
            .map((r) => r.id),
        },
    label:       identity.label,
    model:       typeof model === 'string' ? model : null,
    name:        entry?.name ?? (await sessionName($)) ?? null,
    // hang-heal calls no parked member idle before it
    parkedUntil: await parkedUntilOf($, sid).catch(() => null),
    pid:         identity.proc?.pid ?? null,
    plan:        o.plan ? { lines: o.plan.lines } : null,
    // whose answer its last round waits for, in a turn too: hang-heal reads whose move it is
    round:       roundWait?.sid ?? null,
    roundSince:  roundWait?.at ?? null,
    sid,
    since:       activity.since,
    state:       activity.state,
    // the id this session continued from at a /clear, the fallback when a reader cannot match the pid
    succ:        identity.clearedFrom ?? null,
    taken:       typeof taken === 'number' ? taken : 0,
    v:           1,
    wait:        (isOwnWait(reply ?? {}) ? undefined : round) ?? reply?.wait ?? null,
    wind:        (await windShown($, sid))?.state ?? null,
  };
  const text = JSON.stringify(state);
  if (text === stateWritten) return;
  await writeWhole(
    $,
    identity.proc?.pid ?? 0,
    `${ stateDir(home) }/${ sid }.json`,
    `${ JSON.stringify({ ...state, at: await $.clock.now() }) }\n`,
  );
  stateWritten = text;
}
export async function dropState($: EngineInterface, sid: string) {
  const home = await homeDir($).catch(() => undefined);
  if (!home) return;
  await $.process.run([ 'rm', '-f', `${ stateDir(home) }/${ sid }.json` ]);
  stateWritten = undefined;
}
// 💨, fleet-wide, beside the session files; it carries its `at`, so herdr draws «on since»
export async function writeFleet($: EngineInterface) {
  const home = await homeDir($).catch(() => undefined);
  if (!home) return;
  const stamped = (v: unknown) => {
    const { at, on } = (v ?? {}) as { at?: unknown; on?: unknown };

    return { at: typeof at === 'number' ? at : null, on: on === true };
  };
  const afk = (await $.store.get(AFK_KEY).catch(() => undefined)) as
    | Afk
    | undefined;
  const fleet = {
    afk: {
      ...stamped(afk),
      by:   afk?.by ?? null,
      from: await afkFrom($).catch(() => null),
    },
    v: 1,
  };
  const text = JSON.stringify(fleet);
  if (text === fleetWritten) return;
  await writeWhole(
    $,
    identity.proc?.pid ?? 0,
    `${ stateDir(home) }/${ FLEET_FILE }`,
    `${ text }\n`,
  );
  fleetWritten = text;
}
// a killed session fires no end: its file goes once its pid is gone, read every STATE_PRUNE_POLLS shelf passes
const STATE_PRUNE_POLLS = 5;
let statePolls = 0;
async function pruneStates($: EngineInterface) {
  if (statePolls++ % STATE_PRUNE_POLLS) return;
  const home = await homeDir($).catch(() => undefined);
  if (!home) return;
  const dir = stateDir(home);
  const kept: { name: string; pid: number }[] = [];

  for (const f of await $.fs.list(dir).catch(() => [])) {
    if (!f.name.endsWith('.json') || f.name === FLEET_FILE) continue;
    const pid = await $.fs
      .read(`${ dir }/${ f.name }`)
      .then((t) => (JSON.parse(t) as { pid?: unknown }).pid)
      .catch(() => undefined);
    if (typeof pid === 'number') kept.push({ name: f.name, pid });
  }
  // a read that failed calls no thread dead
  const alive = await alivePids(
    $,
    kept.map((k) => k.pid),
  ).catch(() => undefined);

  for (const { name, pid } of alive ? kept : []) {
    // a killed thread fires no end: its waiting joins go back first, and its file stays until they could
    if (
      !alive?.has(pid) &&
      (await handBackJoins($, home, name.slice(0, -'.json'.length)).catch(
        () => false,
      ))
    )
      await $.process.run([ 'rm', '-f', `${ dir }/${ name }` ]);
  }

  // an ended thread whose hand-back a held lock refused at its end
  for (const key of await $.store.keys().catch(() => [] as string[])) {
    if (!key.startsWith(JOIN_OWED)) continue;
    const sid = key.slice(JOIN_OWED.length);
    if (await handBackJoins($, home, sid).catch(() => false))
      await $.store.delete(key).catch(() => undefined);
  }
}

// told once per process: a shelf that cannot be written fails the same way every poll
let isShelfTold = false;
// the orbit saves the last shelf write read
let shelfSaves = -1;
export async function keepShelf($: EngineInterface) {
  shelfSaves = orbitSaves();
  await writeState($).catch(async (err) => {
    if (isShelfTold) return;
    isShelfTold = true;
    await $.ui.log(
      `x-mod-stash: the herdr state file was not kept: ${ errorText(err) }`,
    );
  });
  await writeFleet($).catch(() => undefined);
}
// the poll's share: every SHELF_POLLS-th tick; the wiring writes the shelf after each hook that moves it, and the poll
// catches a timer's change (a wind's run, a held release)
const SHELF_POLLS = 3;
let shelfPolls = 0;
// an orbit saved since the last shelf write: asks and steers reach herdr now, not at the third tick
export async function keepShelfIfMoved($: EngineInterface) {
  if (orbitSaves() !== shelfSaves) await keepShelf($);
}
export async function pollShelf($: EngineInterface) {
  if (shelfPolls++ % SHELF_POLLS) return keepShelfIfMoved($);
  await keepShelf($);
  await pruneStates($).catch(() => undefined);
}

// the model label last written for this session, so a step writes the store only when it changes
let modelSeen: string | undefined;
// the model label a step named, written only when it changes
export async function noteModel(
  $: EngineInterface,
  model: string,
  effort: string | number | undefined,
) {
  const sid = await currentId($);
  const said = modelLabel(model, effort);
  if (!sid || modelSeen === `${ sid }\u0000${ said }`) return;
  modelSeen = `${ sid }\u0000${ said }`;
  await $.store.set(MODEL + sid, said).catch(() => undefined);
}

export async function forgetModel($: EngineInterface, sid: string) {
  await $.store.delete(MODEL + sid);
}

export function resetSessionRecord() {
  stateWritten = undefined;
  fleetWritten = undefined;
  statePolls = 0;
  isShelfTold = false;
  shelfPolls = 0;
  shelfSaves = -1;
  modelSeen = undefined;
}
