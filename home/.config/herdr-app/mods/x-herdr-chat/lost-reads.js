// a read herdr never answers (FRM-717, FRM-768:W12): each one is waited for only so long, and leaves a line in a log,
// so how often it happens is counted, never guessed

import { exec, home } from 'herdr';

/** @typedef {import('gpui-kit').AsyncContext} AsyncContext */

const READ_WAIT_MS = 10_000;
// with the wait above, a line whose read and watch are both lost still shows within 15 s
const LOOK_AGAIN_MS = 5000;
/** one lost read a line: when, what was read, the file's size then, the file */
export const LOST_READS_LOG = '.local/state/x/herdr-chat-lost-reads.log';

/**
 * whether a read finished within its wait; a failed read still throws
 * @param {AsyncContext} cx @param {Promise<unknown>} read
 */
export function isAnswered(cx, read) {
  const done = read.then(() => true);
  // a read that fails after its wait ran out has no one left to tell
  done.catch(() => {});

  return Promise.race([ done, cx.sleep(READ_WAIT_MS).then(() => false) ]);
}

/**
 * a folder's next change, or null once it is time to look anyway: a watch can be lost too, or have named another file
 * while the last read ran
 * @param {AsyncContext} cx @param {Promise<string[]>} watch
 */
export const changeOrLook = (cx, watch) =>
  Promise.race([ watch, cx.sleep(LOOK_AGAIN_MS).then(() => null) ]);

/** @param {'an older page' | 'a record' | 'new lines'} what @param {string} file */
export function logLostRead(what, file) {
  // the shell takes the size: one more read here could be lost too, and nothing waits for this one
  exec('sh', [
    '-c',
    'mkdir -p "${1%/*}" && printf "%s\\t%s\\t%s\\t%s\\n" "$(date +%FT%T%z)" "$2" "$(stat -f %z "$3" 2>/dev/null)" "$3" >> "$1"',
    'sh',
    `${ home() }/${ LOST_READS_LOG }`,
    what,
    file,
  ]).catch(() => {});
}

/**
 * a read asked once more when its answer never comes; undefined when both are lost
 * @template T
 * @param {AsyncContext} cx @param {string} file @param {() => Promise<T>} ask
 * @returns {Promise<T | undefined>}
 */
export async function askTwice(cx, file, ask) {
  for (let tries = 0; tries < 2; tries++) {
    const read = ask();
    if (await isAnswered(cx, read)) return read;
    logLostRead('a record', file);
  }

  return undefined;
}
