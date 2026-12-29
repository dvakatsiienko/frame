// orbit's and phases' reads of the shelf: the paths they watch, the json reader, and the live sessions from x's thread
// store with each one's state file (x-mod-stash's), read whole into their rows

import { readdir } from 'fs/promises';
import { exec, home, readTextFile } from 'herdr';

import { onFolderChange } from './folder-change.js';
import { threadName } from './joined.js';
import { phasesOf } from './phase-rules.js';
import {
  asksOf,
  hiddenAsksOf,
  psStartArgs,
  runningThreads,
  stateOfPid,
} from './session-state.js';
import {
  LANES_FILE,
  SESSIONS_DIR,
  STATES_DIR,
  THREADS_FILE,
  TICKS_DIR,
  USAGE_FILE,
  WATCHER_FILE,
} from './shelf-paths.js';
import { activityIn, hungSinceIn, waitOf } from './thread-facts.js';

/** @typedef {import('./session-state.js').Ask} Ask */

/** @typedef {{ activity: import('./thread-facts.js').Activity | null, asks: Ask[], bandTaken: number, coldAt: number | null, context: number | null, cwd: string | null, hasHandoff: boolean | null, hiddenAsks: string[], hot: { since: number, hours?: number } | null, hotHours: number | null, isKnown: boolean, model: string | null, name: string, pending: Map<string, import('./ticks-file.js').Press['verdict']>, phases: string[], pid: number, sid: string, status: string, taken: number, wait: string | null }} Row `isKnown`: this read found its state file, so what the row lacks is gone, never unread */

const CLAUDE = `${ home() }/.claude`;
export const STATES = `${ home() }/${ STATES_DIR }`;
export const LANES = `${ home() }/${ LANES_FILE }`;
export const USAGE = `${ home() }/${ USAGE_FILE }`;
export const SESSIONS = `${ home() }/${ SESSIONS_DIR }`;
export const THREADS = `${ home() }/${ THREADS_FILE }`;
export const TICKS = `${ home() }/${ TICKS_DIR }`;
const WATCHER = `${ home() }/${ WATCHER_FILE }`;

/**
 * @param {string} path
 * @returns {Promise<any>}
 */
export async function json(path) {
  try {
    return JSON.parse((await readTextFile(path)) ?? 'null');
  } catch {
    return null;
  }
}

// `~/.claude/shelf` is a link into frame, and herdr names a change by the real path behind it: a path is matched by its
// end, never whole. the folder alone is herdr's «refresh everything»; an empty list, a watch let go, reads again too
/** @param {string} file */
const folderOf = (file) => file.slice(0, file.lastIndexOf('/'));

/** @param {string[]} changed @param {string} file a file in one of the shelf's folders */
const reachesShelf = (changed, file) =>
  changed.length === 0 ||
  changed.some(
    (p) =>
      p.endsWith(folderOf(file).slice(CLAUDE.length)) ||
      p.endsWith(file.slice(CLAUDE.length)),
  );

/**
 * runs `act` once, then at each write of a shelf file
 * @param {import('gpui-kit').Context} cx @param {string} file
 * @param {(cx: import('gpui-kit').AsyncContext) => void} act
 */
export const onShelfWrite = (cx, file, act) =>
  onFolderChange(cx, folderOf(file), (cx, changed) => {
    if (reachesShelf(changed, file)) act(cx);
  });

/** @typedef {{ read: any[], unread: Set<string> }} States the states read, and the sids whose file gave none this time */

/**
 * each session's state file x-mod-stash writes (`fleet.json` beside them holds the fleet-wide states); a file read in the
 * middle of a write parses to nothing, so its thread's asks are not known, never none
 * @returns {Promise<States | null>} null: the folder gave no answer
 */
export async function states() {
  const all = await readdir(STATES).catch(() => null);
  if (!all) return null;
  const names = all.filter((f) => f.endsWith('.json') && f !== 'fleet.json');
  const read = await Promise.all(names.map((f) => json(`${ STATES }/${ f }`)));

  return {
    read:   read.filter(Boolean),
    unread: new Set(
      names.filter((_f, i) => !read[ i ]).map((f) => f.slice(0, -'.json'.length)),
    ),
  };
}

/**
 * @param {States | null} shelf
 * @param {Row[]} last the rows the last read gave: a thread whose state file is unread keeps its own
 * @returns {Promise<Row[] | null>} null: no answer, the deck keeps its last rows
 */
export async function sessions(shelf, last) {
  if (!shelf) return null;
  // one rule, one reader (FRM-570 rule 8): x's thread store names the live threads, a pid kept only while x finds it
  // running on its own start time, so no press goes to a dead session; the status is still cc's, from its registry
  // file. an unreadable store answers null, and the deck keeps its last rows marked stale
  const store = await json(THREADS);
  if (!Array.isArray(store?.threads)) return null;
  const listed = store.threads.filter(
    (/** @type {any} */ t) => t?.pid && t.sessionId && t.name,
  );
  // ps exits 1 when a pid is gone, its stdout still naming the live ones; any other end is no answer, and the deck
  // keeps its last rows marked stale. its start times read in utc and the c locale, the store's own form
  const ps = listed.length
    ? await exec(
        'env',
        psStartArgs(listed.map((/** @type {any} */ t) => t.pid)),
        { timeout: 2000 },
      ).catch(() => null)
    : { code: 0, stdout: '' };
  const running = runningThreads(
    listed,
    ps && (ps.code === 0 || ps.code === 1) ? ps.stdout : null,
  );
  if (!running) return null;
  const watcher = await json(WATCHER);
  const rows = await Promise.all(
    running.map(async (/** @type {any} */ t) => ({
      ...t,
      registered: await json(`${ SESSIONS }/${ t.pid }.json`),
    })),
  );

  return rows.map(
    /** @returns {Row} */ (s) => {
      const was = last.find((r) => r.pid === s.pid);
      if (was && shelf.unread.has(was.sid))
        return {
          ...was,
          isKnown: false,
          name:    threadName(s) ?? s.name,
          status:  s.registered?.status ?? 'unknown',
        };
      const state = stateOfPid(shelf.read, s.pid);
      const sid = state?.sid ?? s.sessionId;
      const activity = activityIn(state, hungSinceIn(watcher, sid, Date.now()));

      return {
        activity,
        asks:       asksOf(state),
        bandTaken:  Number(state?.bandTaken) || 0,
        coldAt:     typeof state?.coldAt === 'number' ? state.coldAt : null,
        context:    state?.ctx ?? null,
        cwd:        s.registered?.cwd ?? null,
        hasHandoff: typeof state?.handoff === 'boolean' ? state.handoff : null,
        hiddenAsks: hiddenAsksOf(state),
        hot:        state?.hot ?? null,
        hotHours:   typeof state?.hotHours === 'number' ? state.hotHours : null,
        isKnown:    state !== null,
        model:      state?.model ?? null,
        name:       threadName(s) ?? s.name,
        pending:    new Map(),
        phases:     phasesOf(state),
        pid:        s.pid,
        sid,
        status:     s.registered?.status ?? 'unknown',
        taken:      state?.taken ?? 0,
        wait:       waitOf(activity?.state, state?.wait),
      };
    },
  );
}
