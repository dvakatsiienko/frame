import { describe, expect, test } from 'vitest';

import { phasesShown } from './phases-shown.js';

// FRM-618 slice B exits 1 and 2, slice C exit 1: no sessions section, orbit first, every thread's phases in one block pinned at the
// deck's bottom, a group per thread in antenna's order
const rows = [
  { name: 'crow', phases: [], pid: 3, sid: 's3' },
  {
    name:   '🦉 clio',
    phases: [ 'read the inbox', 'siesta' ],
    pid:    1,
    sid:    's1',
  },
  { name: 'codie', phases: [ 'probe' ], pid: 2, sid: 's2' },
];

const pids = { t1: 1, t2: 2, t3: 3 };
/** Terminal view, the keyboard in a plain terminal */
const none = { address: null, chatAddress: null, isChatShown: false, pids };

describe('the deck parts', () => {
  test('phases sit in the pinned block, a group per thread in his order, a thread with none left out', () => {
    const parts = phasesShown(rows, { ...none, order: [ 2, 1, 3 ] });
    expect(parts).toEqual([
      { name: 'codie', phases: [ 'probe' ], sid: 's2' },
      {
        name:   '🦉 clio',
        phases: [ 'read the inbox', 'siesta' ],
        sid:    's1',
      },
    ]);
  });

  test('with no asks the phases still pinned', () => {
    const parts = phasesShown(rows, { ...none, order: [] });
    expect(parts.map((g) => g.sid)).toEqual([ 's1', 's2' ]);
  });
});

// FRM-618 slice D exit 4b (his o10, 17:30): the phases are the plan of the thread focused in antenna. FRM-819: with none
// focused, of the one the chat on screen shows
describe('the pinned phases are the plan of the thread he reads', () => {
  const chat = { chatAddress: 't1', isChatShown: true };
  test.each([
    [ 'a focused thread shows its own plan alone', { address: 't2' }, [ 's2' ]],
    [ 'a focus change swaps the plan', { address: 't1' }, [ 's1' ]],
    [ 'a focused thread with no phases pins nothing', { address: 't3' }, []],
    [ 'a plain terminal in Terminal view pins every plan', {}, [ 's1', 's2' ]],
    [ 'a plain terminal behind the chat keeps the chat’s thread', chat, [ 's1' ]],
    [
      'a thread focused in antenna wins over the one the chat showed',
      { ...chat, address: 't2' },
      [ 's2' ],
    ],
    [
      'a hidden chat’s thread is not read',
      { ...chat, isChatShown: false },
      [ 's1', 's2' ],
    ],
    [
      'a chat with no thread pins every plan',
      { ...chat, chatAddress: null },
      [ 's1', 's2' ],
    ],
  ])('%s', (_name, seen, sids) => {
    const parts = phasesShown(rows, { ...none, ...seen, order: [] });
    expect(parts.map((g) => g.sid)).toEqual(sids);
  });
});
