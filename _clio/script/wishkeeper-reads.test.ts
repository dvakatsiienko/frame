import { expect, test } from 'vitest';

import { dayTable } from './wishkeeper-reads.ts';

const at = (minutes: number) =>
  new Date(2027, 0, 4, 9).getTime() + minutes * 60_000;

test('counts work between calls, never a pause, and starts again at a read', () => {
  const [ day ] = dayTable([
    { at: at(0), kind: 'call' },
    { at: at(5), kind: 'due' },
    { at: at(12), kind: 'call' },
    { at: at(200), kind: 'call' },
    { at: at(208), kind: 'open' },
    { at: at(209), kind: 'read' },
    { at: at(212), kind: 'call' },
  ]).values();
  expect(day).toEqual({ work: 24, reads: 1, unread: 21, waited: 15 });
});
