// a row's details (FRM-618 slice A): its time as waiting or idle (slice D, from the state file), its context fill and its wait line, each
// drawn only while its knob is on and its fact was read; a fact never read draws nothing, never a zero

import { PENDING_MS } from './band-press.js';
import { stateOf } from './thread-facts.js';

/** @param {number} ms */
export function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return '<1m';
  if (m < 60) return `${ m }m`;
  const h = Math.floor(m / 60);

  return h < 24 ? `${ h }h` : `${ Math.floor(h / 24) }d`;
}

/** @typedef {import('./thread-facts.js').Activity} Activity */

/**
 * a row's dot, by the one rule of `stateOf`, and its time from the state file (FRM-618 slice D): working breathes with
 * no time, stuck, waiting and idle say since when
 * @param {string} status herdr's status for the terminal
 * @param {Activity | null} activity the deck's fact, read from the state file
 * @param {number} now
 * @returns {{ dot: import('./thread-facts.js').ThreadState, time: string | null }}
 */
export function activityShown(status, activity, now) {
  const dot = stateOf(activity, status);

  return {
    dot,
    time:
      activity && (dot === 'stuck' || dot === 'waiting' || dot === 'idle')
        ? `${ dot } ${ duration(now - activity.since) }`
        : null,
  };
}

/**
 * whether ❄️ stands by a row's name: its cache is gone, as its stash counts it, and no turn runs
 * @param {Pick<Facts, 'coldAt'> | null} facts @param {string} dot @param {number} now
 */
export const isColdShown = (facts, dot, now) =>
  (dot === 'idle' || dot === 'waiting') &&
  typeof facts?.coldAt === 'number' &&
  now >= facts.coldAt;

/** @typedef {{ activity: Activity | null, bandTaken: number, coldAt: number | null, context: number | null, effort: string | null, hasHandoff: boolean | null, hotHours: number | null, isHotOwn: boolean, isHot: boolean, model: string | null, sid: string | null, wait: string | null }} Facts */

/**
 * a thread's facts as the deck publishes them, each kept only in the shape a row draws; null when it publishes none
 * @param {any} published @param {boolean} [isFresh] false: orbit stopped publishing, so what the thread did and waited
 *   on is no longer so; its model and context still say something
 * @returns {Facts | null}
 */
export function rowFacts(published, isFresh = true) {
  if (!published) return null;
  const {
    bandTaken,
    coldAt,
    context,
    effort,
    hasHandoff,
    hotHours,
    isHot,
    isHotOwn,
    model,
    sid,
    since,
    state,
    wait,
  } = published;

  return {
    activity:
      isFresh &&
      [ 'stuck', 'working', 'waiting', 'idle' ].includes(state) &&
      typeof since === 'number'
        ? { since, state }
        : null,
    bandTaken:  typeof bandTaken === 'number' ? bandTaken : 0,
    coldAt:     isFresh && typeof coldAt === 'number' ? coldAt : null,
    context:    typeof context === 'number' ? context : null,
    effort:     typeof effort === 'string' ? effort : null,
    hasHandoff: isFresh && typeof hasHandoff === 'boolean' ? hasHandoff : null,
    hotHours:   typeof hotHours === 'number' ? hotHours : null,
    isHot:      isHot === true,
    isHotOwn:   isHotOwn === true,
    model:      typeof model === 'string' ? model : null,
    sid:        typeof sid === 'string' ? sid : null,
    wait:       isFresh && typeof wait === 'string' ? wait : null,
  };
}

// a press shows at once and holds until the thread's stash read it, at most as long as orbit waits on it and a redraw more
const HOT_PENDING_MS = PENDING_MS + 1000;

/**
 * whether a row's 🔥 draws on: his press here until its stash took it, then what the thread says
 * @param {{ at: number, on: boolean } | undefined} pressed @param {Pick<Facts, 'bandTaken' | 'isHot'>} facts
 * @param {number} now
 */
export const isHotDrawn = (pressed, { bandTaken, isHot }, now) =>
  pressed && pressed.at > bandTaken && now - pressed.at < HOT_PENDING_MS
    ? pressed.on
    : isHot;

/**
 * @param {Record<string, unknown>} settings antenna's knobs
 * @param {Pick<Facts, 'wait'> | null} facts
 * @param {string | null} time
 * @returns {{ idle: string | null, wait: string | null }}
 */
export function rowDetails(settings, facts, time) {
  const wait = facts?.wait ?? null;

  return {
    idle: (settings[ 'antenna.details.idle' ] && time) || null,
    wait: (settings[ 'antenna.details.wait' ] && wait && waitShown(wait)) || null,
  };
}

/**
 * a wait line's runs, its `**bold**` marks read: antenna draws them as plain text, never a selectable text view
 * @param {string} wait @returns {{ isBold: boolean, text: string }[]}
 */
export function waitRuns(wait) {
  // a wait leads with 🔭, as idle leads with 🌘 (dima, 15 Dec)
  return (wait.startsWith('🔭') ? wait : `🔭 ${ wait }`)
    .split(/\*\*(.+?)\*\*/)
    .map((text, i) => ({ isBold: i % 2 === 1, text }))
    .filter((run) => run.text);
}

/**
 * a wait on a background command shows its first words, cut at the first «=» or «/», never the raw command; a cut that
 * leaves almost nothing reads as a background task; a «/» counts only as a path's start; a wait naming a member (`**…**`) passes whole
 * @param {string} wait @returns {string}
 */
export function waitShown(wait) {
  // a path starts at a line's start, after a space or after `~`, so «2/3» and «CI/CD» stay words
  const cut = wait.search(/=|(?<=^|\s|~)\//);
  if (wait.includes('**') || cut < 0) return wait;
  const kept = wait.slice(0, cut).trimEnd();
  const words = kept.replace(/^waiting on\s*/i, '');

  return words.length < 3 ? 'waiting on a background task' : kept;
}
