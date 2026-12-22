// 🔒 a lock dir beside a shelf file or a store key that several sessions, and herdr, write

import type { EngineInterface } from 'claude-code';

// a lock dir this old was left by a crash, never by a live writer (each holds it for well under a second): broken and
// taken. herdr's chat reads the same age and breaks one by the same steps (`BREAK_LOCK` in x-herdr-chat/shelf-lock.js)
const LOCK_STALE_MS = 30 * 1000;
// one breaker at a time: its own lock is the kernel's, on the open folder, so it ends with its process and a breaker that
// dies midway leaves nothing behind; the age is read again under it. $1 the lock dir, $2 now and $3 the stale age, both
// in seconds
export const BREAK_LOCK = `exec 9<"\${1%/*}" && /usr/bin/lockf -s -t 0 9 && at=$(/usr/bin/stat -f %m "$1") && [ $(($2 - at)) -ge "$3" ] && rmdir "$1" && mkdir "$1"`;
export async function takeShelfLock($: EngineInterface, lock: string) {
  if ((await $.process.run([ 'mkdir', lock ])).exitCode === 0) return true;
  const at = (await $.fs.stat(lock).catch(() => undefined))?.mtimeMs;
  // no lock there and still refused: a new shelf may lack the folder, and the next try takes the lock
  if (at === undefined)
    await $.process.run([ 'mkdir', '-p', lock.slice(0, lock.lastIndexOf('/')) ]);
  const now = await $.clock.now();
  if (at === undefined || now - at < LOCK_STALE_MS) return false;
  const seconds = [ Math.floor(now / 1000), LOCK_STALE_MS / 1000 ].map(String);
  const broken = await $.process.run([
    'sh',
    '-c',
    BREAK_LOCK,
    'sh',
    lock,
    ...seconds,
  ]);

  return broken.exitCode === 0;
}
// a live holder waited out for 2 s, false once it still holds
export async function waitForShelfLock($: EngineInterface, lock: string) {
  for (let tries = 0; !(await takeShelfLock($, lock)); tries++) {
    if (tries === 20) return false;
    // a process sleep spends none of the hook's 10 s budget, where $.clock.sleep would (engine.md)
    await $.process.run([ 'sleep', '0.1' ]);
  }

  return true;
}
// one job under a lock dir several sessions take, a throw when a live holder keeps it
export async function whileLocked<T>(
  $: EngineInterface,
  lock: string,
  job: () => Promise<T>,
) {
  if (!(await waitForShelfLock($, lock)))
    throw new Error('another session holds its lock');
  try {
    return await job();
  } finally {
    await $.process.run([ 'rmdir', lock ]);
  }
}
