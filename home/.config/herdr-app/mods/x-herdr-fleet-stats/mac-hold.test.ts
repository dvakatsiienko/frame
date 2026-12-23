import { expect, test } from 'vitest';

import { createMacHold, HOLD_ROW, isHoldDue } from './mac-hold.js';

// FRM-784: a Mac left open while he is not away, or with his row off, is the break only these catch
const FROM = 1000;
const ON = { at: 0, by: 'hand', from: FROM, on: true } as const;
const ROW = { rows: { [ HOLD_ROW ]: true } };

test.each([
  [ 'his row on, 💨 in effect', ON, ROW, FROM, true ],
  [ '💨 on by the clock', { ...ON, by: 'clock' as const }, ROW, FROM, true ],
  [ 'inside his press’s grace', ON, ROW, FROM - 1, false ],
  [ '💨 on with no start written', { ...ON, from: null }, ROW, FROM, false ],
  [ '💨 off', { ...ON, from: null, on: false }, ROW, FROM, false ],
  [ 'no 💨 written yet', null, ROW, FROM, false ],
  [ 'his row off', ON, { rows: { [ HOLD_ROW ]: false } }, FROM, false ],
  [ 'his row never set', ON, { rows: {} }, FROM, false ],
  [ 'a settings file that does not read', ON, null, FROM, false ],
])('%s', (_name, afk, file, now, isDue) => {
  expect(isHoldDue(afk, file, now)).toBe(isDue);
});

test('a hold that fails is logged once, tried at every tick, and logged again after a good one', async () => {
  const logs: string[] = [];
  const codes = [ 1, 1, 0, 1 ];
  let tries = 0;
  const tick = createMacHold({
    afk:  async () => ON,
    file: async () => ROW,
    hold: async () => ({ code: codes[ tries++ ] ?? 0, stderr: 'refused' }),
    log:  (reason) => logs.push(reason),
    now:  () => FROM,
  });

  for (const _ of codes) await tick();
  expect([ tries, logs.length ]).toEqual([ 4, 2 ]);
});
