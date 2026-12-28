// a read herdr never answers (FRM-717, FRM-768:W12): each one is waited for only so long, and leaves a line in a log,
// so how often it happens is counted, never guessed

import { exec, home } from 'herdr';

/** @typedef {import('gpui-kit').AsyncContext} AsyncContext */

const READ_WAIT_MS = 10_000;
/**
 * how much longer a read is waited for once its chat said it could not be read: behind a game macOS stretches herdr's
 * sleeps, so it sees a command's end 10 to 15 s late, and a first read is three commands. a shorter wait drops each good
 * answer and starts over
 */
export const SLOW_READ_MORE_MS = 50_000;
// with READ_WAIT_MS, before a chat said so, a line whose read and watch are both lost still shows within 15 s
const LOOK_AGAIN_MS = 5000;
/** one lost read a line: when, what was read, the file's size then, the file */
export const LOST_READS_LOG = '.local/state/x/herdr-chat-lost-reads.log';

/**
 * whether a read finished within its wait; a failed read still throws
 * @param {AsyncContext} cx @param {Promise<unknown>} read @param {number} [waitMs]
 */
export function isAnswered(cx, read, waitMs = READ_WAIT_MS) {
  const done = read.then(() => true);
  // a read that fails after its wait ran out has no one left to tell
  done.catch(() => {});

  return Promise.race([ done, cx.sleep(waitMs).then(() => false) ]);
}

/**
 * null once it is time to look with no change told: a watch can be lost too, or have named another file while the last
 * read ran
 * @param {AsyncContext} cx
 */
export const lookAgain = (cx) => cx.sleep(LOOK_AGAIN_MS).then(() => null);

/** @typedef {'a picture' | 'a record' | 'an older page' | 'new lines'} Lost what a read was for */

/** @param {Lost} what @param {string} file */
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
 * @param {AsyncContext} cx @param {Lost} what @param {string} file @param {() => Promise<T>} ask
 * @returns {Promise<T | undefined>}
 */
export async function askTwice(cx, what, file, ask) {
  for (let tries = 0; tries < 2; tries++) {
    const read = ask();
    if (await isAnswered(cx, read)) return read;
    logLostRead(what, file);
  }

  return undefined;
}
