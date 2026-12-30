// what a session's state file holds as asks, and which of the store's threads still run

import { pinRank } from './orbit-order.js';

// `title` and `body` are what `text` was built from; an ask sent the old way has neither, its `text` the whole
/** @typedef {{ id: string | null, text: string, title: string | null, area: string | null, areaEmoji: string | null, body: string | null, pick: string | null, link: string | null, mark: string | null, isLocked: boolean, kind: 'look' | 'test' | null, openedAt: number | null, origin: string | null, round: number | null, before: AskWords | null, asked: string | null }} Ask `kind`: a card that needs his eyes or his hands, as the stash says; `openedAt`: when its round was posted, null for an ask from before the stamp; `origin`: who relayed it, one line; from round two (x-mod-stash counts it) `round`, the words of the round he saw last and the steer the new round answers */
/** @typedef {{ title: string | null, body: string | null, text: string, pick: string | null }} AskWords */

/**
 * the open asks in a session's state file (`~/.claude/shelf/board/herdr-state/<sid>.json`, which x-mod-stash writes); an
 * item without an id cannot be pressed and does not draw
 * @param {any} state
 * @returns {Ask[]}
 */
export function asksOf(state) {
  /** @param {any} w @returns {AskWords | null} */
  const wordsOf = (w) =>
    typeof w?.text === 'string'
      ? {
          body:  typeof w.body === 'string' ? w.body : null,
          pick:  typeof w.pick === 'string' ? w.pick : null,
          text:  w.text,
          title: typeof w.title === 'string' ? w.title : null,
        }
      : null;

  return (Array.isArray(state?.asks) ? state.asks : [])
    .filter(
      (/** @type {any} */ a) =>
        typeof a?.id === 'string' && typeof a.text === 'string',
    )
    .map(
      (/** @type {any} */ a) =>
        /** @type {Ask} */ ({
          area:      typeof a.area === 'string' ? a.area : null,
          areaEmoji: typeof a.areaEmoji === 'string' ? a.areaEmoji : null,
          asked:     typeof a.asked === 'string' ? a.asked : null,
          before:    wordsOf(a.before),
          body:      typeof a.body === 'string' ? a.body : null,
          id:        a.id,
          isLocked:  a.isLocked === true,
          kind:      a.kind === 'look' || a.kind === 'test' ? a.kind : null,
          link:      typeof a.link === 'string' ? a.link : null,
          mark:      a.mark ?? null,
          openedAt:  typeof a.openedAt === 'number' ? a.openedAt : null,
          origin:    originOf(a.from),
          pick:      a.pick ?? null,
          round:     Number.isInteger(a.round) && a.round > 1 ? a.round : null,
          text:      a.text,
          title:     typeof a.title === 'string' && a.title.trim() ? a.title : null,
        }),
    )
    .sort(
      (/** @type {Ask} */ a, /** @type {Ask} */ b) => pinRank(a) - pinRank(b),
    );
}

/**
 * the muted line under a relayed ask (FRM-670:W5–W8): who started it, its area and its ticket, as the stash names them
 * with the badge («🐦‍⬛ crow», «🔧 herdr | FRM-569»); a session's own ask has none, and the why never shows (dima,
 * 26 Nov 18:22: «not needed»)
 * @param {unknown} from the stash's `from`, its `line` the starter drawn
 * @returns {string | null}
 */
export function originOf(from) {
  const who =
    from && typeof from === 'object' && 'line' in from ? from.line : null;

  return typeof who === 'string' && who.trim() ? who.trim() : null;
}

/**
 * a session's state file, found by the pid its registry file is named for: after a `/clear` the old id's file can
 * linger a moment, so the newest wins
 * @param {any[]} states
 * @param {number} pid
 */
export function stateOfPid(states, pid) {
  let found = null;

  for (const state of states)
    if (state?.pid === pid && (!found || state.at > found.at)) found = state;

  return found;
}

/**
 * the ids the thread still asks though no surface shows them: a look or test card its thread is fixing
 * @param {any} state
 * @returns {string[]}
 */
export const hiddenAsksOf = (state) =>
  Array.isArray(state?.hiddenAsks)
    ? state.hiddenAsks.filter(
        (/** @type {unknown} */ id) => typeof id === 'string',
      )
    : [];

/**
 * whether an ask, or a plan by the id `plan`, has really left, the one rule every cleanup of what he typed asks: only a
 * thread in this read, its state file found by its pid, can say so. one that stopped, or came back with no file yet,
 * says nothing, and an ask hidden while it is fixed is still asked
 * @param {{ sid: string, isKnown: boolean, asks: { id: string | null }[], hiddenAsks: string[], phases: string[] }[]} rows
 * @param {string} key `<sid>:<id>`
 */
export function hasLeft(rows, key) {
  const [ sid, id ] = key.split(':');
  const own = rows.filter((r) => r.sid === sid);

  return (
    own.length > 0 &&
    own.every(
      (r) =>
        r.isKnown &&
        (id === 'plan'
          ? !r.phases.length
          : !r.asks.some((a) => a.id === id) &&
            !r.hiddenAsks.includes(id ?? '')),
    )
  );
}

/**
 * the `env … ps` call `runningThreads` reads: its start times in utc and the c locale, the form x writes `procStart` in
 * @param {number[]} pids
 */
export const psStartArgs = (pids) => [
  'LC_ALL=C',
  'TZ=UTC',
  'ps',
  '-o',
  'pid=,lstart=',
  '-p',
  pids.join(','),
];

/**
 * the store's threads still running on their own process, by one `ps -o pid=,lstart= -p <pids>` answer read in utc and
 * the c locale, x's own form for `procStart`: the store keeps a thread until some session refreshes it, so a row whose
 * pid ended, or came back as another process, leaves here (FRM-601). no answer (null) is no answer: the deck keeps its
 * last rows, never every row the store still holds
 * @template {{ pid: number, procStart?: string }} T
 * @param {T[]} threads
 * @param {string | null} psOut
 * @returns {T[] | null}
 */
export function runningThreads(threads, psOut) {
  if (psOut === null) return null;
  const fold = (/** @type {string} */ text) =>
    text.trim().split(/\s+/).join(' ');
  /** @type {Map<number, string>} */
  const started = new Map();

  for (const line of psOut.split('\n')) {
    const [ pid, ...start ] = line.trim().split(/\s+/);
    if (Number(pid) > 0) started.set(Number(pid), start.join(' '));
  }

  return threads.filter(
    (t) =>
      started.has(t.pid) &&
      (!t.procStart || fold(t.procStart) === started.get(t.pid)),
  );
}

/**
 * whether a session file is a thread's, never a Claude run for one answer (`claude -p`): Claude Code writes how it was
 * started into the file. the process line can't tell: ps prints no quotes, and crow's carries her whole rules, «claude
 * -p» among their words. a file caught mid-write counts as a thread's: the one up longest still wins
 * @param {string | null} text
 */
export function isThreadSession(text) {
  try {
    return !String(JSON.parse(text ?? '')?.entrypoint).startsWith('sdk');
  } catch {
    return true;
  }
}
