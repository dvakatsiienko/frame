// 🔒 a session's holds through its turns: an edit claims or is refused, lands, and a commit, a turn's end or an
// idle spell settles them

import type { EngineInterface } from 'claude-code';

import { changeHolds, type Hold, type Holder, IDLE_MS } from './holds-file.ts';
import { dropPasses, passOn } from './pass.ts';
import {
  dirname,
  errorText,
  isClean,
  type Proc,
  proc,
  readProc,
  realPath,
  topOf,
} from './paths.ts';
import {
  claimsOn,
  heldBy,
  isReleased,
  isTakenOver,
  refusal,
} from './release.ts';

// follows: the old main's holds this edit takes over as it lands
type Claim = { deny?: string; key?: string; follows?: string[] };

// the edits on their way, by session and path: a clean file whose edit has not written yet is still held
const onTheirWay = new Map<string, number>();
const wayOf = (sid: string, path: string) => `${ sid }\n${ path }`;

function startEdit(sid: string, path: string) {
  const way = wayOf(sid, path);
  onTheirWay.set(way, (onTheirWay.get(way) ?? 0) + 1);
}

function endEdit(sid: string, path: string) {
  const way = wayOf(sid, path);
  const left = (onTheirWay.get(way) ?? 0) - 1;
  if (left > 0) onTheirWay.set(way, left);
  else onTheirWay.delete(way);
}

// a deny when another session holds the file; the path when this call took or keeps a hold
async function claim(
  $: EngineInterface,
  file: string,
  proc: Proc | undefined,
): Promise<Claim> {
  const sid = await $.session.id();
  const { key: path, file: real } = await realPath($, file);
  const now = await $.clock.now();
  const held = await heldBy($, sid, file, path, now);
  // a pass takes no hold of its own: the file stays the holder's for every other session
  if (held.holder !== undefined)
    return (await passOn($, sid, path, held.holder, now))
      ? {}
      : { deny: held.deny };
  const { follows } = held;
  const top = await topOf($, dirname(real));
  startEdit(sid, path);
  try {
    const deny = await takeHold($, {
      file,
      follows,
      now,
      path,
      proc,
      real,
      sid,
      top,
    });
    if (deny === undefined) return { key: path };
    endEdit(sid, path);

    return { deny };
  } catch (err) {
    endEdit(sid, path);
    throw err;
  }
}

// a deny when a rival's claim came first
async function takeHold(
  $: EngineInterface,
  {
    file,
    follows,
    now,
    path,
    proc,
    real,
    sid,
    top,
  }: {
    file:    string;
    follows: string[];
    now:     number;
    path:    string;
    proc:    Proc | undefined;
    real:    string;
    sid:     string;
    top:     string;
  },
) {
  const isNew = await changeHolds($, sid, async (f) => {
    // the edit that goes through lands a hold a failed one left unlanded, and stamps a landed one
    if (f?.holds.some((h) => h.file.toLowerCase() === path))
      return { file: f, out: false };

    return {
      file: {
        holder: withProc(f?.holder, proc),
        holds:  [ ...(f?.holds ?? []), { at: now, file: real, top }],
      },
      out: true,
    };
  });
  if (!isNew) return undefined;
  // no compare-and-set: a rival that wrote meanwhile refuses this claim; a true tie refuses both, the next try settles it
  const claims = await claimsOn($, path);

  for (const rival of claims) {
    if (rival.sid === sid || follows.includes(rival.sid)) continue;
    if (await isReleased($, rival.holder, rival.hold, now)) continue;
    if (await isTakenOver($, rival, claims)) continue;
    await dropHold($, sid, path);

    return refusal(file, rival, now);
  }

  return undefined;
}

async function dropHold($: EngineInterface, sid: string, path: string) {
  await changeHolds($, sid, async (f) => ({
    file: f && {
      ...f,
      holds: f.holds.filter((h) => h.file.toLowerCase() !== path),
    },
    out: undefined,
  }));
}

// the edit wrote nothing: its hold goes, unless an earlier edit landed it or another is on its way
export async function dropUnlanded($: EngineInterface, path: string) {
  const sid = await $.session.id();
  endEdit(sid, path);
  if (onTheirWay.has(wayOf(sid, path))) return;
  await changeHolds($, sid, async (f) => ({
    file: f && {
      ...f,
      holds: f.holds.filter((h) => h.landed || h.file.toLowerCase() !== path),
    },
    out: undefined,
  }));
}

export async function land($: EngineInterface, path: string) {
  const sid = await $.session.id();
  endEdit(sid, path);
  const at = await $.clock.now();
  await changeHolds($, sid, async (f) => ({
    file: f && {
      ...f,
      holds: f.holds.map((h) =>
        h.file.toLowerCase() !== path
          ? h
          : h.landed
            ? { ...h, editedAt: at }
            : { ...h, landed: true },
      ),
    },
    out: undefined,
  }));
}

// a new turn: no longer idle. back past the idle window, its holds were released meanwhile, so it takes back only the files
// no other session holds now: two sessions never lock each other out (FRM-703 H4)
export async function markBusy($: EngineInterface) {
  const sid = await $.session.id();
  const now = await $.clock.now();
  const back = await changeHolds($, sid, async (f) => {
    if (!f) return { file: f, out: undefined };
    const idleSince = f.holder?.idleSince;
    const isBack = idleSince != null && now - idleSince >= IDLE_MS;
    const holds: Hold[] = [];

    for (const h of f.holds)
      if (!isBack || !(await isHeldElsewhere($, sid, h, now))) holds.push(h);

    return {
      file: {
        holder: { ...withProc(f.holder, proc), idleSince: null },
        holds,
      },
      out: isBack ? holds : undefined,
    };
  });

  // a rival may have claimed a file between the read above and this write: read again, and the rival keeps it
  for (const h of back ?? [])
    if (await isHeldElsewhere($, sid, h, now))
      await dropHold($, sid, h.file.toLowerCase());
}

async function isHeldElsewhere(
  $: EngineInterface,
  sid: string,
  hold: Hold,
  now: number,
) {
  for (const rival of await claimsOn($, hold.file.toLowerCase()))
    if (
      rival.sid !== sid &&
      !(await isReleased($, rival.holder, rival.hold, now))
    )
      return true;

  return false;
}

// a holder carries the session's pid once it is known, so a session that dies mid-turn releases by its dead pid
const withProc = (holder: Holder | null | undefined, p: Proc | undefined) => ({
  ...holder,
  ...p,
  idleSince: holder?.idleSince ?? null,
});

// the holds whose files are not clean again. one with an edit on its way stays too, unlanded, so no rival reads the clean
// file as released
async function stillHeld($: EngineInterface, sid: string, all: Hold[]) {
  const holds: Hold[] = [];

  for (const h of all) {
    if (!(await isClean($, h.file))) holds.push(h);
    else if (onTheirWay.has(wayOf(sid, h.file.toLowerCase())))
      holds.push({ ...h, landed: false });
  }

  return holds;
}

// drop this session's holds whose files are clean again; answers how many are left
export async function releaseClean($: EngineInterface, sid: string) {
  return changeHolds($, sid, async (f) => {
    if (!f) return { file: f, out: 0 };
    const holds = await stillHeld($, sid, f.holds);

    return { file: { ...f, holds }, out: holds.length };
  });
}

// a turn ended: start the idle clock, or with nothing left held, the session holds nothing and its file goes
export async function settle($: EngineInterface) {
  const sid = await $.session.id();
  await dropPasses($, sid);
  const now = await $.clock.now();
  // one step: a subagent's edit queued between a release and the idle stamp would be lost with the file
  await changeHolds($, sid, async (f) => {
    const holds = await stillHeld($, sid, f?.holds ?? []);

    return {
      file:
        f && holds.length
          ? {
              holder: f.holder && { ...f.holder, idleSince: now },
              holds,
            }
          : undefined,
      out: holds.length,
    };
  });
}

export async function dropFile($: EngineInterface, sid: string) {
  await changeHolds($, sid, async () => ({
    file: undefined,
    out:  undefined,
  }));
}

// fail-open: a store, file or git error lets the edit through, with a line in the transcript
// the tool input is the model's: a path that is not a string is not guarded
export async function guard($: EngineInterface, file: unknown): Promise<Claim> {
  if (typeof file !== 'string') return {};
  try {
    // a hot reload can run this hook before its session.start
    if (!proc) await readProc($).catch(() => undefined);

    return await claim($, file, proc);
  } catch (err) {
    $.ui.log(`x-mod-holds: ${ errorText(err) }; the edit went through unguarded`);

    return {};
  }
}
