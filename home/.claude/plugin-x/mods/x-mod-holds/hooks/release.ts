// 🔒 whether a hold still stands: its holder gone, idle or released, the seat it follows, the refusal it names

import type { EngineInterface } from 'claude-code';

import {
  allHolds,
  dropAll,
  type Hold,
  type Holder,
  holdsDir,
  IDLE_MS,
  parseHolds,
} from './holds-file.ts';
import { isClean, short } from './paths.ts';

// gone only when ps ran, found no such pid and complained of nothing; a ps that failed to run says nothing about a process
async function startOf($: EngineInterface, pid: number | string) {
  const ps = await $.process
    .run([ 'ps', '-o', 'lstart=', '-p', String(pid) ])
    .catch(() => null);
  if (!ps) return 'unknown';
  if (ps.stdout.trim()) return ps.stdout.trim();

  return ps.exitCode === 1 && !ps.stderr.trim() ? 'gone' : 'unknown';
}

// a holder that ended, went idle or died holds nothing
async function isGone(
  $: EngineInterface,
  holder: Holder | undefined,
  now: number,
) {
  if (!holder) return true;
  if (holder.idleSince !== null && now - holder.idleSince >= IDLE_MS)
    return true;
  if (holder.pid && holder.start) {
    const start = await startOf($, holder.pid);
    // a reused pid starts at another time
    if (start !== 'unknown' && start !== holder.start) return true;
  }

  return false;
}

// a session that died or sat idle never removes its own file: any session's start does, and its store keys go with it
export async function pruneHolds($: EngineInterface, self: string) {
  const now = await $.clock.now();
  const dir = await holdsDir($);

  for (const f of await $.fs.list(dir).catch(() => [])) {
    if (f.kind !== 'file') continue;
    // a writer that died between its write and its move leaves `.<sid>.json.<pid>.tmp` (holds-file.ts writeWhole)
    const writer = /^\..+\.(\d+)\.tmp$/.exec(f.name)?.[ 1 ];
    if (writer) {
      if ((await startOf($, writer)) === 'gone')
        await $.process.run([ 'rm', '-f', `${ dir }/${ f.name }` ]);
      continue;
    }
    if (!f.name.endsWith('.json')) continue;
    const sid = f.name.slice(0, -'.json'.length);
    if (sid === self || sid.startsWith('.')) continue;
    // a file that does not open says nothing of its holder: only one that was read is ever removed
    const text = await $.fs.read(`${ dir }/${ f.name }`).catch(() => undefined);
    if (text === undefined) continue;
    const held = parseHolds(text);
    if (!(await isGone($, held?.holder ?? undefined, now))) continue;
    await $.process.run([ 'rm', '-f', `${ dir }/${ f.name }` ]);
    await dropAll($, sid);
  }
}

export async function isReleased(
  $: EngineInterface,
  holder: Holder | null,
  hold: Hold,
  now: number,
) {
  if (await isGone($, holder ?? undefined, now)) return true;

  // a hold with an edit on its way (a permission prompt open) is clean and still held
  return hold.landed === true && !hold.isComing && isClean($, hold.file);
}

export async function claimsOn($: EngineInterface, path: string) {
  const claims: { sid: string; hold: Hold; holder: Holder | null }[] = [];

  for (const [ sid, f ] of await allHolds($))
    for (const hold of f.holds)
      if (hold.file.toLowerCase() === path)
        claims.push({ hold, holder: f.holder, sid });

  return claims;
}

// x says the same of a held path at a commit (`x/go/holds.go` heldFail)
export function refusal(
  file: string,
  { hold, holder, sid }: { hold: Hold; holder: Holder | null; sid: string },
  now: number,
) {
  const minsSince = (at: number) => Math.round((now - at) / 60000);
  const idleSince = holder?.idleSince ?? null;
  const doing =
    idleSince === null ? 'working now' : `idle ${ minsSince(idleSince) } min`;

  return `x-mod-holds: ${ file } is held by session ${ short(sid) }, which took it ${ minsSince(hold.at) } min ago, ${ doing }. wait, ask it or the coordinator to commit the file, or raise an orbit ask quoting \`${ file }\` for dima's tick.`;
}

// the main seat moved to this session from the holder, after its last edit of the file: the hold follows the seat, never one
// in a worktree, where a wing goes on editing (FRM-596). x writes both fields
// on the record it makes coordinator; a store that does not read keeps every hold
async function followsSeat(
  $: EngineInterface,
  sid: string,
  holder: string,
  hold: Hold,
) {
  const home = await $.env.get('HOME').catch(() => undefined);
  const raw = await $.fs
    .read(`${ home }/.claude/shelf/fleet/threads.json`)
    .catch(() => '');
  try {
    const { threads } = JSON.parse(raw) as {
      threads: {
        role?:          unknown;
        seatTakenAt?:   unknown;
        seatTakenFrom?: unknown;
        sessionId?:     unknown;
      }[];
    };
    const own = threads.find((t) => t.sessionId === sid);

    return (
      own?.role === 'coordinator' &&
      own.seatTakenFrom === holder &&
      typeof own.seatTakenAt === 'number' &&
      (hold.editedAt ?? hold.at) < own.seatTakenAt &&
      !hold.top.includes('/.claude/worktrees/')
    );
  } catch {
    return false;
  }
}

// the refusal when another live session holds the path. a released hold is passed over, never rewritten: it stays in its
// holder's file until that session settles it. a hold that follows the seat opens only to the new main; once the new main's
// own edit of the file landed, it takes the old main's place for every other session
export async function heldBy(
  $: EngineInterface,
  sid: string,
  file: string,
  path: string,
  now: number,
) {
  const follows: string[] = [];
  const claims = await claimsOn($, path);

  for (const c of claims) {
    if (c.sid === sid) continue;
    if (await isReleased($, c.holder, c.hold, now)) continue;
    if (await followsSeat($, sid, c.sid, c.hold)) {
      follows.push(c.sid);
      continue;
    }
    if (await isTakenOver($, c, claims)) continue;

    return {
      deny:   refusal(file, c, now),
      follows,
      holder: c.sid,
    };
  }

  return { follows };
}

// the new main's landed hold on the same file stands in for the old main's
export async function isTakenOver(
  $: EngineInterface,
  c: { sid: string; hold: Hold },
  claims: { sid: string; hold: Hold }[],
) {
  for (const d of claims)
    if (
      d.sid !== c.sid &&
      d.hold.landed === true &&
      (await followsSeat($, d.sid, c.sid, c.hold))
    )
      return true;

  return false;
}
