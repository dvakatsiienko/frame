import { expect, test, vi } from 'vitest';

import { everyWhileAlive } from '../_shared/thread-alive.js';
import { createAliveWatch, type SessionRecord } from './alive-watch.js';

const world = vi.hoisted(() => ({
  agents: [] as unknown[],
  shared: undefined as unknown,
}));
vi.mock('herdr', () => ({
  agents: () => world.agents,
  shared: () => world.shared,
}));

// the mods asleep under a working thread, or awake for nobody, is the break only these catch
const START = 'Mon Dec 28 10:00:00 2026';
const RECORD = { pid: 7, procStart: START };
const PS = { code: 0, stdout: `    7 ${ START }\n` };
const NOBODY = { code: 1, stdout: '' };

test.each<
  [string, boolean, () => Promise<SessionRecord[]>, typeof PS, boolean]
>([
  [ 'a thread in a herdr tab', true, async () => [], NOBODY, true ],
  [ 'none anywhere', false, async () => [], NOBODY, false ],
  [ 'a background session with no tab', false, async () => [ RECORD ], PS, true ],
  [
    'the record of a killed session',
    false,
    async () => [ RECORD ],
    NOBODY,
    false,
  ],
  [
    'its pid taken by another process',
    false,
    async () => [{ pid: 7, procStart: 'Sun Dec 27 10:00:00 2026' }],
    PS,
    false,
  ],
  [
    'records that do not read',
    false,
    () => Promise.reject(new Error('half written')),
    NOBODY,
    true,
  ],
  [
    'a process list that does not answer',
    false,
    async () => [ RECORD ],
    { code: 2, stdout: '' },
    true,
  ],
])('%s', async (_name, hasAgents, records, ps, isAlive) => {
  const said: boolean[] = [];
  const look = createAliveWatch({
    hasAgents: () => hasAgents,
    lost:      () => new Promise(() => {}),
    ps:        async () => ps,
    records,
    said:      () => said.at(-1),
    say:       (is) => said.push(is),
  });
  await look();
  await look();
  expect(said).toEqual([ isAlive ]);
});

test('a look herdr never answers counts as alive, and the next one is made', async () => {
  const said: boolean[] = [];
  let reads = 0;
  const look = createAliveWatch({
    hasAgents: () => false,
    lost:      () => new Promise((over) => setTimeout(over, 5)),
    ps:        async () => NOBODY,
    records:   () => (reads++ ? Promise.resolve([]) : new Promise(() => {})),
    said:      () => said.at(-1),
    say:       (is) => said.push(is),
  });
  await look();
  await look();
  expect(said).toEqual([ true, false ]);
});

test('at rest one look that does not read wakes nobody, two in a row do', async () => {
  const said = [ false ];
  const reads = [ 'torn', 'fine', 'torn', 'torn' ];
  const look = createAliveWatch({
    hasAgents: () => false,
    lost:      () => new Promise(() => {}),
    ps:        async () => NOBODY,
    records:   async () => {
      if (reads.shift() === 'torn') throw new Error('half written');

      return [];
    },
    said: () => said.at(-1),
    say:  (is) => said.push(is),
  });
  await look();
  await look();
  await look();
  const before = [ ...said ];
  await look();
  expect([ before, said ]).toEqual([[ false ], [ false, true ]]);
});

test('a resting timer runs once more as the last thread ends, and again with the first new one', () => {
  let tick = () => {};
  let runs = 0;
  const cx = {
    timer: { every: (_ms: number, act: () => void) => (tick = act) },
  };
  everyWhileAlive(cx as never, 1000, () => (runs += 1));
  const after = (agents: unknown[], shared: unknown) => {
    Object.assign(world, { agents, shared });
    tick();
    tick();

    return runs;
  };
  expect([
    after([], undefined),
    after([], false),
    after([{}], false),
    after([], true),
  ]).toEqual([ 2, 3, 5, 7 ]);
});
