import type { EngineInterface } from 'claude-code';

// a member's name without its leading mode emoji: «⚡ 🔧 codie: mods lane 6 | FRM-1» and «🌗 🔧 codie: mods lane 6 | FRM-1» are one member
export const memberKey = (name: string) =>
  bare(name).replace(/^(?:☕️?|🌗|⚡️?|🌘|🎯)/u, '');
export const bare = (name: string) => name.replaceAll(/[\s\u200d]/g, '');

export const errorText = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

export const basename = (path: string) =>
  path.split('/').filter(Boolean).pop() ?? path;

export const STALE_MS = 24 * 60 * 60 * 1000;
// a kept state and a successor link live a week past their last write
export const KEPT_MS = 7 * 24 * 60 * 60 * 1000;
export const short = (sid: string) => sid.slice(0, 8);

// an ask, its why, a follow-up or a phase reads at a glance in the narrow board (dima's o60, 22:13)
export const ORBIT_TEXT_MAX = 90;
// an ask's title is its topic, one line of his herdr board beside its id, kind and tag (a shot read 25 Nov: ~66 letters);
// its body the fact that decides (FRM-695)
export const ORBIT_TITLE_WORDS = 7;
export const ORBIT_TITLE_MAX = 45;
export const ORBIT_BODY_MAX = 200;
// a session can't count its own letters, so the caps above are asked for and only these refuse (FRM-729: 344 refusals in two
// weeks, most 91 to 94 for 90 and about 210 for 200)
export const ORBIT_TEXT_REFUSED_PAST = 99;
export const ORBIT_TITLE_WORDS_REFUSED_PAST = 8;
export const ORBIT_BODY_REFUSED_PAST = 220;
export const oneLine = (v: unknown) =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';

// a titled ask's text, its title and body on lines of their own, where one line is drawn
export const onOneLine = (s: string) => s.replace(/\s*\n\s*/g, ' — ');

export const text = (v: unknown) =>
  typeof v === 'string' && v ? v : undefined;

// twin write-whole — a copy lives in x-mod-holds; the twins lint keeps them equal
// whole or not at all: a reader never meets a half-written file
export async function writeWhole(
  $: EngineInterface,
  pid: number,
  path: string,
  text: string,
) {
  const cut = path.lastIndexOf('/');
  // the pid in the name: every session writes the second-wind store, and a shared temp would let one session's
  // rename move another's half-written file into place
  const temp = `${ path.slice(0, cut) }/.${ path.slice(cut + 1) }.${ pid }.tmp`;
  await $.fs.write(temp, text);
  const r = await $.process.run([ 'mv', '-f', temp, path ]);
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'mv failed');
}
// twin end

// twin serial — a copy lives in x-mod-holds; the twins lint keeps them equal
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

// an object back to what it loaded with: a key it gained goes too
export function resetObject<T extends object>(target: T, loaded: T) {
  for (const key of Object.keys(target)) Reflect.deleteProperty(target, key);
  Object.assign(target, loaded);
}

// a path's leading `~/` as the home dir; any other path, or none, as it is
export function expandHome<T extends string | undefined>(
  path: T,
  home: string,
) {
  return path?.replace(/^~(?=\/)/, home) as T;
}
