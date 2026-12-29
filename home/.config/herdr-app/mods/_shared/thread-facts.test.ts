import { describe, expect, test } from 'vitest';

import { activityShown } from '../x-herdr-antenna/details.js';
import { tabState } from '../x-herdr-tab-pills/pills.js';
import { isRowMidturn } from './orbit-order.js';
import {
  isColdShown,
  isMidturn,
  nextThreads,
  threadFacts,
  THREADS_BEAT_MS,
  THREADS_STALE_MS,
  threadState,
  waitOf,
} from './thread-facts.js';

describe('the deck publishes each thread its three facts', () => {
  const row = (pid: number, status: string, wait: string | null) => ({
    activity: { since: 9, state: 'waiting' as const },
    context:  40,
    hot:      { since: 5 },
    model:    'opus 5.5 · medium',
    pid,
    sid:      `sid-${ pid }`,
    status,
    wait,
  });

  test('a waiting thread keeps its waiting-on line', () => {
    expect(waitOf('waiting', 'waiting on 🦉 clio')).toBe('waiting on 🦉 clio');
  });

  test('each live thread gets its context, its waiting-on line and the week, keyed by pid', () => {
    expect(threadFacts([ row(7, 'idle', 'waiting on 🦉 clio') ], 57)).toEqual({
      '7': {
        bandTaken:  0,
        coldAt:     null,
        context:    40,
        effort:     'medium',
        hasHandoff: null,
        hotHours:   null,
        isHot:      true,
        isHotOwn:   false,
        model:      'opus 5.5',
        sid:        'sid-7',
        since:      9,
        state:      'waiting',
        wait:       'waiting on 🦉 clio',
        week:       57,
      },
    });
  });

  test('an effort changed mid-session reaches the facts; a label with none carries none (FRM-620:W57)', () => {
    const effortOf = (model: string) =>
      threadFacts([{ ...row(7, 'idle', null), model }], null)[ '7' ];
    expect(
      [ 'opus 5.5 · medium', 'opus 5.5 · high', 'opus 5.5' ].map((label) => [
        effortOf(label)?.model,
        effortOf(label)?.effort,
      ]),
    ).toEqual([
      [ 'opus 5.5', 'medium' ],
      [ 'opus 5.5', 'high' ],
      [ 'opus 5.5', null ],
    ]);
  });

  test('a bold fleet name in the waiting-on line arrives bold, for every view to draw (FRM-618:W41)', () => {
    expect(
      threadFacts([ row(7, 'idle', 'waiting on **🦉 clio**') ], 57)[ '7' ]?.wait,
    ).toBe('waiting on **🦉 clio**');
  });

  test('an idle thread, or one with no state file, shows no waiting-on line', () => {
    expect(waitOf('idle', 'waiting on 🦉 clio')).toBeNull();
    expect(waitOf(null, 'waiting on 🦉 clio')).toBeNull();
  });

  test('a thread mid-turn shows no waiting-on line, its last one is old', () => {
    expect(waitOf('working', 'waiting on 🦉 clio')).toBeNull();
  });

  test('a thread with no context read yet carries none, never a guess', () => {
    expect(
      threadFacts(
        [
          {
            ...row(7, 'idle', null),
            activity: null,
            context:  null,
            hot:      null,
            model:    null,
          },
        ],
        null,
      )[ '7' ],
    ).toEqual({
      bandTaken:  0,
      coldAt:     null,
      context:    null,
      effort:     null,
      hasHandoff: null,
      hotHours:   null,
      isHot:      false,
      isHotOwn:   false,
      model:      null,
      sid:        'sid-7',
      since:      null,
      state:      null,
      wait:       null,
      week:       null,
    });
  });

  test('unchanged facts are not written again before the beat', () => {
    const threads = threadFacts([ row(7, 'idle', null) ], 57);
    expect(
      nextThreads({ at: 1000, threads }, threads, 1000 + THREADS_BEAT_MS - 1),
    ).toBeNull();
  });

  test('unchanged facts are written again at the beat, with a new time', () => {
    const threads = threadFacts([ row(7, 'idle', null) ], 57);
    expect(
      nextThreads({ at: 1000, threads }, threads, 1000 + THREADS_BEAT_MS),
    ).toEqual({
      at: 1000 + THREADS_BEAT_MS,
      threads,
    });
  });

  test('a changed fact is written at once', () => {
    const before = threadFacts([ row(7, 'idle', null) ], 57);
    const after = threadFacts([ row(7, 'idle', 'waiting on 🙋‍♂️ dima') ], 57);
    expect(nextThreads({ at: 1000, threads: before }, after, 1001)).toEqual({
      at:      1001,
      threads: after,
    });
  });

  test('the first read is always written', () => {
    expect(nextThreads(null, {}, 5)).toEqual({ at: 5, threads: {} });
  });
});

describe('what a thread is doing is one answer on every panel', () => {
  const at = 1000;
  const deckOf = (state: string | null) => ({
    at,
    threads: { '7': { sid: 's7', since: 5, state } },
  });
  // [what, the state file's word, herdr's, the answer, whether a turn runs]
  test.each([
    [ 'a turn runs', 'working', 'working', 'working', true ],
    [ 'herdr is late to a turn', 'working', 'idle', 'working', true ],
    [ 'only a watch is waited on', 'waiting', 'working', 'waiting', false ],
    [ 'at rest', 'idle', 'idle', 'idle', false ],
    [ 'a turn hangs', 'stuck', 'working', 'stuck', true ],
    [ 'a hung turn asks him', 'stuck', 'blocked', 'blocked', true ],
    [ 'at rest, herdr late', 'idle', 'working', 'idle', false ],
    [ 'a permission block', 'working', 'blocked', 'blocked', true ],
    [ 'a block no file knows', null, 'blocked', 'blocked', true ],
    [ 'no file yet, herdr working', null, 'working', 'working', true ],
    [ 'no file yet, herdr done', null, 'done', 'idle', false ],
  ])('%s', (_what, state, status, answer, isTurn) => {
    const deck = deckOf(state);
    const chat = threadState(deck, 7, status, at);
    const activity = state ? { since: 5, state: state as 'idle' } : null;
    const pids = { t1: 7 };
    const tab = tabState([{ address: 't1', status }], deck, pids, at);
    expect({
      antenna: activityShown(status, activity, at).dot,
      chat,
      // the tab alone adds herdr's «done»: it finished while he looked away
      tab:     status === 'done' ? 'idle' : tab,
    }).toEqual({ antenna: answer, chat: answer, tab: answer });
    expect([
      isMidturn(chat),
      isRowMidturn({ activity, pid: 7 }, [{ address: 't1', status }], pids),
    ]).toEqual([ isTurn, isTurn ]);
  });

  test('facts of an orbit that stopped publishing leave herdr the word', () => {
    const deck = deckOf('working');
    expect(threadState(deck, 7, 'idle', at + THREADS_STALE_MS)).toBe('working');
    expect(threadState(deck, 7, 'idle', at + THREADS_STALE_MS + 1)).toBe(
      'idle',
    );
  });

  test.each([
    [ 'one works, one is done', [ 'done', 'working' ], 'working' ],
    [ 'one asks', [ 'working', 'blocked' ], 'blocked' ],
    [ 'one is done', [ 'idle', 'done' ], 'done' ],
    [ 'one is parked, one works', [ 'idle', 'working' ], 'working' ],
    [ 'a plain shell beside a parked one', [ null, 'idle' ], 'idle' ],
    [ 'a plain shell alone, no thread', [ null ], null ],
  ])('a tab of several says the loudest: %s', (_what, statuses, says) => {
    const threads = statuses.map((status, i) => ({
      address: `x${ i }`,
      status,
    }));
    expect(tabState(threads, null, null, at)).toBe(says);
  });

  test('a shell whose thread ended is a plain shell, its old pid still on the map', () => {
    expect(
      tabState([{ address: 't1', status: null }], null, { t1: 7 }, at),
    ).toBeNull();
  });
});

// FRM-784:W6
test.each([
  [ 'idle', 1000, 1000, true ],
  [ 'waiting', 1000, 2000, true ],
  [ 'idle', 1000, 999, false ],
  [ 'working', 1000, 2000, false ],
  [ 'blocked', 1000, 2000, false ],
  [ 'idle', null, 2000, false ],
])(
  'a thread %s, its cache gone at %s, at %i is cold: %s',
  (state, coldAt, now, is) => {
    expect(isColdShown({ coldAt }, state, now)).toBe(is);
  },
);
