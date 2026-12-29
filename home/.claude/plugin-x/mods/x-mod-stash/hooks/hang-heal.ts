// 🩺 hang-heal's events delivered (FRM-696 slice A): x's watcher writes them to the shelf, each clio reads the ones it
// hears from its own cursor, and dima's become orbit alarms on the main clio's deck. behind the watcher's `deliver`
// switch, so nothing reaches a session before the cutover

import type { EngineInterface } from 'claude-code';

import {
  isWindowSpent,
  prepareTurn,
  type ViewDoors,
  WAKER_RUNG,
} from './keep-warm.ts';
import { raiseAlarm } from './orbit-tool.ts';
import { type Registered, registry } from './roster.ts';
import {
  homeDir,
  MAIN_OWNER,
  MAIN_ROLE,
  ownerOf,
  selfRecord,
  type ThreadRecord,
  threadRecords,
  WING_ROLE,
} from './session-identity.ts';
import { isTurnBusy, selfSubmit } from './turn.ts';
import { isRungHeld } from './waker.ts';

// `hang-read:<owner>`: the last event id this clio took; `hang-notes:<owner>`: the lines its next prompt carries;
// `hang-wake:<owner>`: set while a note waiting there needs her act, so an idle clio is woken for it: now, once no pace park
// stands, or that and a park already made it wait
const HANG_READ = 'hang-read:';
const HANG_NOTES = 'hang-notes:';
const HANG_WAKE = 'hang-wake:';
// the kinds a clio acts on; any other rides her next prompt (FRM-748)
const WAKING_KINDS = [ 'dialog', 'hang', 'held-ping', 'resume-due' ] as const;
// these wake her too, but never inside a pace park: the fleet chose that wait
const PARK_WAITS = [ 'lane-rests', 'parked', 'quiet' ] as const;
type HangWake = true | 'after-park' | 'held-by-park';
// a line that may wait keeps whose it is, so her turn names only those who still stand in it
type HangNote =
  | string
  | { at: number; kind: string; lane?: string; sid: string; text: string };
const textOf = (n: HangNote) => (typeof n === 'string' ? n : n.text);
// the watcher ticks each minute: three missed is a stopped job
const STALE_MS = 3 * 60_000;
type HangEvent = {
  at?:   number;
  hint?: boolean;
  id:    number;
  kind:  string;
  // a `lane-rests` event's
  lane?: string;
  name?: string;
  sid?:  string;
  text:  string;
  to:    string;
};

// the stamp whose events this process last read, and whether it told a stale watcher in this stretch
let seenStamp: number | undefined;
let isStaleTold = false;
let lastStatus: WatcherStatus | undefined;

function parsed(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? '');
  } catch {
    return undefined;
  }
}

async function addNotes($: EngineInterface, owner: string, notes: HangNote[]) {
  if (!notes.length) return;
  const was = (await $.store.get(HANG_NOTES + owner)) as HangNote[] | undefined;
  await $.store.set(HANG_NOTES + owner, [ ...(was ?? []), ...notes ]);
}

// FRM-729:W26: a pace park or stop is a wait the fleet chose, so no idle line while it stands: a live clio seat's (main or a
// wing, whose waker it is) stored rung for a window not yet reset; the 5h window is the account's, so it quiets
// every lane. a dead seat's rung, or one from a past window, quiets nothing
async function isPaceParked(
  $: EngineInterface,
  rows: readonly Registered[],
  threads: readonly ThreadRecord[],
  now: number,
) {
  for (const t of threads) {
    if (t.role !== MAIN_ROLE && t.role !== WING_ROLE) continue;
    if (!rows.some((r) => r.base.sid === t.sessionId)) continue;
    const kept = (await $.store
      .get(WAKER_RUNG + t.sessionId)
      .catch(() => undefined)) as
      | { isMuted?: unknown; resetsAt?: unknown; rung?: unknown }
      | undefined;
    if (
      typeof kept?.resetsAt === 'number' &&
      now < kept.resetsAt &&
      typeof kept.rung === 'string' &&
      !kept.isMuted &&
      isRungHeld(kept.rung)
    )
      return true;
  }

  return false;
}

// the watcher now: its folder, whether it delivers, and how long ago it last ticked; undefined with no home folder
async function watcherNow($: EngineInterface) {
  const home = await homeDir($).catch(() => undefined);
  if (!home) return undefined;
  const dir = `${ home }/.claude/shelf/logs/hang-heal`;
  const read = parsed(
    await $.fs.read(`${ dir }/status.json`).catch(() => undefined),
  ) as WatcherStatus | undefined;
  // a file that does not read says nothing of the switch: the last one read stands, and its stamp ages into «down»
  lastStatus = read ?? lastStatus;
  const status = lastStatus;
  const stamp = typeof status?.stamp === 'number' ? status.stamp : undefined;
  const age = (await $.clock.now()) - (stamp ?? 0);

  return {
    age,
    dir,
    isDelivering: status?.deliver === true,
    isStale:      age >= STALE_MS,
    isUnread:     !status,
    rests:        status?.rests,
    rows:         status?.rows,
    stamp,
    toldRules:    status?.toldRules,
  };
}

// the minutes since the watcher last ticked, while it delivers and has stopped 3 min or more; else undefined
export async function watcherDownMin($: EngineInterface) {
  const watcher = await watcherNow($);
  if (!watcher?.isDelivering || watcher.stamp === undefined) return undefined;

  return watcher.isStale ? Math.floor(watcher.age / 60_000) : undefined;
}

export async function takeHangEvents($: EngineInterface, view: ViewDoors) {
  const owner = ownerOf(await selfRecord($).catch(() => undefined));
  const watcher = owner ? await watcherNow($) : undefined;
  if (!owner || !watcher) return;
  // unread since this module loaded: a clio that was reading events counts the watcher's silence from now
  if (watcher.isUnread) {
    if ((await $.store.get(HANG_READ + owner)) !== undefined)
      lastStatus = { deliver: true, stamp: await $.clock.now() };

    return;
  }
  // delivery off forgets the cursor, so turning it on again starts at the log's end and never floods what it held back
  if (!watcher.isDelivering) {
    if ((await $.store.get(HANG_READ + owner)) !== undefined)
      await $.store.delete(HANG_READ + owner);

    return;
  }
  const { age, dir, isStale, stamp = 0 } = watcher;
  if (owner === MAIN_OWNER) {
    if (isStale && !isStaleTold) {
      await addNotes($, owner, [
        `🩺 hang-heal's watcher is down: its last tick was ${ Math.round(age / 60_000) } min ago, so nothing stuck is seen; restart it, loaded or not: launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.dima.x-hang-heal.plist; launchctl kickstart -k gui/$(id -u)/com.dima.x-hang-heal`,
      ]);
      await $.store.set(HANG_WAKE + owner, true);
    }
    isStaleTold = isStale;
  }
  if (stamp !== seenStamp) {
    seenStamp = stamp;
    await readEvents($, owner, dir);
  }
  await wakeFor($, owner, watcher, view);
}

// true once a waiting line may go in: no park stands, and a member it names is still where the line left it
async function isParkOver(
  $: EngineInterface,
  owner: string,
  { rests, toldRules }: Watcher,
  wake: HangWake,
) {
  const rows = (await registry($)).filter((r) => r.isAlive);
  const now = await $.clock.now();
  if (
    (await isWindowSpent($)) ||
    (await isPaceParked($, rows, await threadRecords($), now))
  ) {
    if (wake !== 'held-by-park')
      await $.store.set(HANG_WAKE + owner, 'held-by-park');

    return false;
  }
  if (wake !== 'held-by-park') return true;
  // no status read since this module loaded: who still stands is not known yet
  if (!toldRules) return false;
  const notes = ((await $.store.get(HANG_NOTES + owner)) ?? []) as HangNote[];
  // the watcher keeps a key of each line while its member still stands in it («parked|<sid>», «ping|<sid>|<at>»,
  // «quiet|<sid>»), a keep-hot ping's blip read through; a lane's line stands while the watcher counts the lane at rest
  const isStanding = (n: HangNote) =>
    typeof n === 'string' ||
    (n.kind === 'lane-rests'
      ? rests?.some((l) => l.lane === n.lane && l.since > 0)
      : toldRules.some((key) => {
          const [ rule, sid ] = key.split('|');

          return (
            sid === n.sid &&
            rule !== 'held' &&
            (rule === 'quiet') === (n.kind === 'quiet')
          );
        }));
  // stuck twice while the park stood: its newest line alone, a member's and a lane's apart
  const subjectOf = (n: HangNote) =>
    typeof n === 'string'
      ? undefined
      : n.kind === 'lane-rests'
        ? `lane ${ n.lane }`
        : n.sid;
  const kept = notes
    .filter(isStanding)
    .filter(
      (n, i, all) =>
        typeof n === 'string' ||
        !all.slice(i + 1).some((later) => subjectOf(later) === subjectOf(n)),
    );
  if (kept.length < notes.length) await $.store.set(HANG_NOTES + owner, kept);
  if (kept.some((n) => typeof n !== 'string')) return true;
  await $.store.delete(HANG_WAKE + owner);

  return false;
}

// a dialog answered while its line waited is no news: the line goes, and the wake with it unless another line earns one
async function answeredDialogsDropped(
  $: EngineInterface,
  owner: string,
  rows: Watcher[ 'rows' ],
  wake: HangWake,
) {
  if (!rows) return wake;
  const notes = ((await $.store.get(HANG_NOTES + owner)) ?? []) as HangNote[];
  const left = notes.filter(
    (n) =>
      typeof n === 'string' ||
      n.kind !== 'dialog' ||
      rows.some((r) => r.sid === n.sid && r.state === 'dialog'),
  );
  if (left.length === notes.length) return wake;
  await $.store.set(HANG_NOTES + owner, left);
  if (left.some((n) => typeof n === 'string' || n.kind === 'dialog'))
    return wake;
  if (left.length) {
    await $.store.set(HANG_WAKE + owner, 'after-park' satisfies HangWake);

    return 'after-park';
  }
  await $.store.delete(HANG_WAKE + owner);

  return undefined;
}

// one turn of an idle clio carrying every waiting note, once one needs her; a busy one carries them at her next prompt,
// and a refused turn leaves them for the next poll
async function wakeFor(
  $: EngineInterface,
  owner: string,
  watcher: Watcher,
  view: ViewDoors,
) {
  const due = (await $.store.get(HANG_WAKE + owner)) as HangWake | undefined;
  if (!due || (await isTurnBusy($))) return;
  const wake = await answeredDialogsDropped($, owner, watcher.rows, due);
  if (!wake) return;
  // a turn sent into a spent window comes back as the cap's error, its lines gone with it
  if (wake === true && (await isWindowSpent($))) return;
  if (wake !== true && !(await isParkOver($, owner, watcher, wake))) return;
  const taken = await takeHangNotes($);
  if (!taken) return;
  const { lines } = taken;
  const outcome = await selfSubmit(
    $,
    'hang-heal',
    lines.join('\n'),
    false,
    () => prepareTurn($, view),
  );
  if (outcome !== 'landed') await hangNotesGivenBack($, taken);
}

async function readEvents($: EngineInterface, owner: string, dir: string) {
  const events = (
    (await $.fs.read(`${ dir }/events.jsonl`).catch(() => undefined)) ?? ''
  )
    .split('\n')
    .map((l) => parsed(l) as HangEvent | undefined)
    .filter((e): e is HangEvent => typeof e?.id === 'number');
  const last = Math.max(0, ...events.map((e) => e.id));
  const cursor = await $.store.get(HANG_READ + owner);
  // a first read starts at the log's end: what the watcher said before delivery was on is history
  if (typeof cursor !== 'number') {
    await $.store.set(HANG_READ + owner, last);

    return;
  }
  const notes: HangNote[] = [];
  let isWaking = false;
  let isParkLine = false;

  for (const e of events.filter((e) => e.id > cursor)) {
    const isMine =
      e.to === owner ||
      (owner === MAIN_OWNER && e.to === 'dima' && e.hint === true);
    if (isMine) {
      const text = `🩺 hang-heal${ e.hint ? ' hint' : '' }: ${ e.text }`;
      const canWait = !e.hint && PARK_WAITS.some((k) => k === e.kind);
      notes.push(
        canWait || (!e.hint && e.kind === 'dialog')
          ? {
              at:   e.at ?? 0,
              kind: e.kind,
              ...(e.lane ? { lane: e.lane } : {}),
              sid:  e.sid ?? '',
              text,
            }
          : text,
      );
      isParkLine ||= canWait;
      isWaking ||= !e.hint && WAKING_KINDS.some((k) => k === e.kind);
    } else if (owner === MAIN_OWNER && e.to === 'dima') {
      const raised = await raiseAlarm($, {
        body:  e.text.slice(0, 200),
        pick:  'look, then tick once it is handled',
        title: `🩺 ${ e.name ?? 'a thread' }: ${ e.kind }`.slice(0, 45),
      });
      // a refused alarm (orbit switched off) still reaches dima, through main's reply
      if ('deny' in raised) {
        notes.push(`🩺 hang-heal for dima, orbit refused it: ${ e.text }`);
        isWaking = true;
      }
    }
  }
  await addNotes($, owner, notes);
  if (isWaking) await $.store.set(HANG_WAKE + owner, true);
  else if (isParkLine && !(await $.store.get(HANG_WAKE + owner)))
    await $.store.set(HANG_WAKE + owner, 'after-park' satisfies HangWake);
  if (last > cursor) await $.store.set(HANG_READ + owner, last);
}

// the lines this clio's next prompt carries, taken once, and the wake they were due
export async function takeHangNotes($: EngineInterface) {
  const owner = ownerOf(await selfRecord($).catch(() => undefined));
  if (!owner) return undefined;
  const notes = (await $.store.get(HANG_NOTES + owner)) as
    | HangNote[]
    | undefined;
  if (!notes?.length) return undefined;
  const wake = (await $.store.get(HANG_WAKE + owner)) as HangWake | undefined;
  await $.store.delete(HANG_NOTES + owner);
  await $.store.delete(HANG_WAKE + owner);

  return { lines: notes.map(textOf), notes, owner, wake };
}
// a prompt that never went in: its lines go back ahead of what came since, the wake with them
export async function hangNotesGivenBack(
  $: EngineInterface,
  { notes, owner, wake }: Omit<HangTaken, 'lines'>,
) {
  const since = (await $.store.get(HANG_NOTES + owner)) as
    | HangNote[]
    | undefined;
  await $.store.set(HANG_NOTES + owner, [ ...notes, ...(since ?? []) ]);
  if (wake && (await $.store.get(HANG_WAKE + owner)) !== true)
    await $.store.set(HANG_WAKE + owner, wake);
}
type WatcherStatus = {
  deliver?:   unknown;
  // `since` 0: worked on again, kept only for when main last heard it waits on dima
  rests?:     { lane: string; since: number }[];
  rows?:      { sid: string; state: string }[];
  stamp?:     unknown;
  toldRules?: string[];
};
type Watcher = NonNullable<Awaited<ReturnType<typeof watcherNow>>>;
type HangTaken = NonNullable<Awaited<ReturnType<typeof takeHangNotes>>>;

export function resetHangHeal() {
  seenStamp = undefined;
  isStaleTold = false;
  lastStatus = undefined;
}
