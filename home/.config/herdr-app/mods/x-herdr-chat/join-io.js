// the doors of the join files and of the notes in herdr: a mkdir lock dir, its age from macOS stat, a write over the text
// it read, a transcript's lines by a search, the trial's record

import { exec, home, readTextFile, writeTextFile } from 'herdr';

import { GRADES_DIR, GRADES_FILE, withGrade } from './grades.js';
import { breakLockArgs, editLocked } from './shelf-lock.js';

/** @type {import('./shelf-lock.js').LockIo} */
export const joinIo = {
  breakLock: async (path) =>
    (await exec('/bin/sh', breakLockArgs(path, Date.now())).catch(() => null))
      ?.code === 0,
  lock: async (path) =>
    (await exec('mkdir', [ path ]).catch(() => null))?.code === 0,
  lockAge: async (path) => {
    const out = await exec('stat', [ '-f', '%m', path ]).catch(() => null);
    const at = Number(out?.stdout.trim());

    return out?.code === 0 && at ? Date.now() - at * 1000 : null;
  },
  now:   () => Date.now(),
  read:  (path) => readTextFile(path),
  sleep: async (ms) => {
    await exec('sleep', [ String(ms / 1000) ]);
  },
  unlock: async (path) => {
    await exec('rmdir', [ path ]);
  },
  write: (path, body, expected) => writeTextFile(path, body, expected),
};

/** the lines of a transcript that hold the words, none when it is not there: a search, for a whole long one is past what herdr reads; null when it could not be made @param {string} path @param {string} words */
export async function linesWith(path, words) {
  const out = await exec('/bin/sh', [
    '-c',
    '[ -e "$2" ] || exit 1; exec grep -F -- "$1" "$2"',
    'sh',
    words,
    path,
  ]).catch(() => null);
  // grep answers 1 for no line, as for a transcript that is not there, past it for an error
  if (!out || out.code > 1) return null;

  return out.stdout.split('\n').filter(Boolean);
}

// a tool's answer may hold any words and a long thread is hundreds of megabytes, past what herdr reads: only what may be
// a message of his since then leaves the shell. plain bytes, or a grep of a long thread takes 16 s for 1
const HIS_LINES = `[ -e "$1" ] || exit 0
export LC_ALL=C
found=$(/usr/bin/grep -vF '"type":"tool_result"' "$1" | /usr/bin/grep -F -- "$2" | /usr/bin/grep -E '"type":"(user|attachment)"' | /usr/bin/awk -v since="$3" 'match($0, /"timestamp":"[^"]*"/) && substr($0, RSTART + 13, 24) >= since')
[ $? -eq 0 ] && [ -r "$1" ] || exit 2
printf '%s\\n' "$found"`;
/**
 * the lines of a transcript that may be a message of his and hold the words, none when it is not there; null when it
 * could not be searched
 * @param {string} path @param {string} words @param {number} since in ms
 */
export async function linesOfHis(path, words, since) {
  const out = await exec('/bin/sh', [
    '-c',
    HIS_LINES,
    'sh',
    path,
    words,
    new Date(since).toISOString(),
  ]).catch(() => null);

  return out?.code === 0 ? out.stdout.split('\n').filter(Boolean) : null;
}

/** @param {string} line */
export function logTrial(line) {
  exec('/bin/sh', [
    '-c',
    'mkdir -p "$1" && printf "%s\\n" "$2" >> "$1/trial.jsonl"',
    'sh',
    `${ home() }/${ GRADES_DIR }`,
    line,
  ]).catch(() => {});
}

export const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) =>
    (c === 'x'
      ? Math.floor(Math.random() * 16)
      : Math.floor(Math.random() * 4) + 8
    ).toString(16),
  );

/** a reply-grade's raw line into its file, once by its id; null takes it out @param {string} id @param {import('./grades.js').GradeLine | null} line */
export async function keepGrade(id, line) {
  const dir = `${ home() }/${ GRADES_DIR }`;
  await exec('mkdir', [ '-p', dir ]).catch(() => {});

  return (
    (await editLocked(joinIo, `${ dir }/${ GRADES_FILE }`, (was) =>
      withGrade(was, id, line),
    )) === 'written'
  );
}
