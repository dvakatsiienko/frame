// the facts each live thread shows, published through herdr's shared state for the chat and antenna to read

/** @typedef {{ state: 'stuck' | 'working' | 'waiting' | 'idle', since: number }} Activity `stuck`: the watcher's word, over the thread's own «working» */

/**
 * a thread's activity as its state file says it, by herdr/contracts/herdr-state.schema.json; a file from before the
 * field, or one that breaks the schema, has none
 * @param {any} state the parsed file
 * @param {number | null} [hungSince] its last sign of life, when the watcher finds it hung
 * @returns {Activity | null}
 */
export function activityIn(state, hungSince = null) {
  if (
    ![ 'working', 'waiting', 'idle' ].includes(state?.state) ||
    typeof state?.since !== 'number'
  )
    return null;

  // a turn begun after that last sign is a new one, which the watcher has not looked at yet; a turn that hung on its first
  // request wrote his words a moment before its own start was stamped
  return state.state === 'working' &&
    hungSince !== null &&
    hungSince >= state.since - TURN_START_SLACK_MS
    ? { since: hungSince, state: 'stuck' }
    : { since: state.since, state: state.state };
}

const TURN_START_SLACK_MS = 10_000;
// the watcher looks each minute: past three it has stopped, and its word is no longer believed
export const WATCHER_STALE_MS = 3 * 60 * 1000;

/**
 * since when a thread gives no sign of life in the middle of a turn, as `x hang-heal` wrote it
 * @param {any} watcher its parsed status file @param {string} sid @param {number} now
 * @returns {number | null} null: not hung, or the watcher stopped
 */
export function hungSinceIn(watcher, sid, now) {
  if (
    typeof watcher?.stamp !== 'number' ||
    now - watcher.stamp > WATCHER_STALE_MS ||
    !Array.isArray(watcher.rows)
  )
    return null;
  const row = watcher.rows.find(
    (/** @type {any} */ r) => r?.sid === sid && r.state === 'hang',
  );

  return typeof row?.since === 'number' ? row.since : null;
}

/** @typedef {{ bandTaken: number, coldAt: number | null, context: number | null, effort: string | null, hasHandoff: boolean | null, hotHours: number | null, isHotOwn: boolean, isHot: boolean, model: string | null, sid: string, since: number | null, state: Activity['state'] | null, wait: string | null, week: number | null }} ThreadFacts */
/** @typedef {{ at: number, threads: Record<string, ThreadFacts> }} DeckThreads */

// herdr's shared state, the one door the chat, antenna and tab-pills read a thread's facts through (a mod imports
// nothing outside its folder)
export const THREADS_KEY = 'x-herdr-orbit.threads';
// antenna's 🔥 asks orbit to press keep hot, so orbit stays the press file's one writer (FRM-618 slice B)
export const HOT_ASK = 'x-herdr-orbit.hot';
// unchanged facts are published again this often, so a reader can tell a live deck from a stopped one
export const THREADS_BEAT_MS = 60 * 1000;
// two beats missed, plus slack for a slow read: an orbit that stopped, whose facts no reader trusts
export const THREADS_STALE_MS = 2 * THREADS_BEAT_MS + 15 * 1000;

/**
 * the facts orbit published, by pid; none from an orbit that stopped publishing
 * @param {unknown} published what `shared(THREADS_KEY)` holds @param {number} now
 * @returns {Record<string, any> | null}
 */
export function freshThreads(published, now) {
  const deck =
    /** @type {{ at?: unknown, threads?: Record<string, any> } | null | undefined} */ (
      published
    );

  return typeof deck?.at === 'number' && now - deck.at <= THREADS_STALE_MS
    ? (deck.threads ?? null)
    : null;
}

/** @typedef {'blocked' | Activity['state']} ThreadState */

/**
 * what a thread is doing, the one rule every panel reads: herdr alone sees a permission block; else its state file's
 * word, since herdr reads «working» for a thread that only waits on a watch; else herdr's, its «done» being idle
 * @param {{ state?: unknown } | null | undefined} facts the thread's activity, or its published facts
 * @param {string | null | undefined} herdrStatus its status in herdr's `agents()`
 * @returns {ThreadState}
 */
export function stateOf(facts, herdrStatus) {
  if (herdrStatus === 'blocked') return 'blocked';
  const state = facts?.state;
  if (
    state === 'stuck' ||
    state === 'working' ||
    state === 'waiting' ||
    state === 'idle'
  )
    return state;

  return herdrStatus === 'working' ? 'working' : 'idle';
}

/**
 * `stateOf` for a panel that reads the facts orbit published
 * @param {unknown} published what `shared(THREADS_KEY)` holds @param {number | null | undefined} pid
 * @param {string | null | undefined} herdrStatus @param {number} now
 */
export const threadState = (published, pid, herdrStatus, now) =>
  stateOf(
    pid == null ? null : freshThreads(published, now)?.[ String(pid) ],
    herdrStatus,
  );

/**
 * its cache is gone, as its stash counts it, and no turn runs: a message to it reads everything anew
 * @param {{ coldAt?: number | null } | null | undefined} facts @param {string | null} state @param {number} now
 */
export const isColdShown = (facts, state, now) =>
  (state === 'idle' || state === 'waiting') &&
  typeof facts?.coldAt === 'number' &&
  now >= facts.coldAt;

/** a turn runs, so a send joins it and wakes nothing; a permission block and a hang hold one open @param {ThreadState} state */
export const isMidturn = (state) =>
  state === 'working' || state === 'blocked' || state === 'stuck';

/**
 * the facts each live thread shows where dima types and in antenna, keyed by pid; the waiting-on line, already `waitOf`'s, is
 * drawn plain, so markdown's ** go
 * @param {{ activity?: Activity | null, bandTaken?: number, coldAt?: number | null, hasHandoff?: boolean | null, pid: number, sid: string, status: string, context: number | null, hot: unknown, hotHours?: number | null, model: string | null, wait: string | null }[]} rows
 * @param {number | null} week
 * @returns {Record<string, ThreadFacts>}
 */
export function threadFacts(rows, week) {
  /** @type {Record<string, ThreadFacts>} */
  const facts = {};

  for (const row of [ ...rows ].sort((a, b) => a.pid - b.pid)) {
    // the state file's label, «opus 5.6 · medium»: a session that named no effort carries the model alone
    const [ model, effort ] = row.model?.split(' · ') ?? [];
    facts[ String(row.pid) ] = {
      // the newest band press its stash read: antenna's 🔥 waits on that, never on a clock
      bandTaken:  row.bandTaken ?? 0,
      coldAt:     row.coldAt ?? null,
      context:    typeof row.context === 'number' ? row.context : null,
      effort:     effort ?? null,
      hasHandoff: row.hasHandoff ?? null,
      // the hours of pings only it stays warm for, as its stash counts them; own: set from its menu
      hotHours:   row.hotHours ?? null,
      isHot:      Boolean(row.hot),
      isHotOwn:
        typeof (/** @type {{ hours?: unknown } | null} */ (row.hot)?.hours) ===
        'number',
      model: model ?? null,
      sid:   row.sid,
      since: row.activity?.since ?? null,
      state: row.activity?.state ?? null,
      wait:  row.wait ?? null,
      week,
    };
  }

  return facts;
}

/**
 * the waiting-on line a thread shows, in the chat's band and in antenna alike: only a thread its state file reads waiting
 * waits on anything; a working or idle one carries its last reply's line, which is old (FRM-618 slice D)
 * @param {Activity['state'] | null | undefined} state
 * @param {string | null | undefined} wait
 */
export const waitOf = (state, wait) =>
  state === 'waiting' ? (wait ?? null) : null;

/**
 * the value to publish, or null when the facts are the ones already out and the last beat is recent: setShared
 * re-renders every mod, so an unchanged write is skipped
 * @param {DeckThreads | null | undefined} prev
 * @param {Record<string, ThreadFacts>} threads
 * @param {number} now
 * @returns {DeckThreads | null}
 */
export function nextThreads(prev, threads, now) {
  const same =
    prev != null && JSON.stringify(prev.threads) === JSON.stringify(threads);
  if (same && now - prev.at < THREADS_BEAT_MS) return null;

  return { at: now, threads };
}
