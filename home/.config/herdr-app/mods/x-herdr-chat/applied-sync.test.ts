import { describe, expect, test } from 'vitest';

import { appliedSync, STILL_MS } from './applied-sync.js';

const pair = (notice: number, must: number) => ({ must, notice });
type Pair = ReturnType<typeof pair>;

/** herdr's sync beside a stash that takes a row only when it differs from the last one it saw, both looking every 4 s */
const world = (start: { inForce: Pair; rows: Pair; lastSeen: Pair }) => {
  const w = { ...start, isStashUp: true, now: 0 };
  let seen: Parameters<typeof appliedSync>[ 0 ] = null;
  const tick = () => {
    w.now += 4000;
    if (w.isStashUp) {
      const next = { ...w.inForce };
      if (w.rows.must !== w.lastSeen.must) next.must = w.rows.must;
      if (w.rows.notice !== w.lastSeen.notice) next.notice = w.rows.notice;
      w.lastSeen = w.rows;
      w.inForce = next;
    }
    const step = appliedSync(seen, w);
    seen = step.seen;
    if (step.write) w.rows = step.write;
  };

  return {
    pass: (ms: number) => {
      for (let i = 0; i < ms / 4000; i++) tick();
    },
    press: (must: number) => {
      w.rows = { ...w.rows, must };
    },
    w,
  };
};
const behind = {
  inForce:  pair(45, 55),
  lastSeen: pair(55, 65),
  rows:     pair(55, 65),
};
const even = {
  inForce:  pair(45, 55),
  lastSeen: pair(45, 55),
  rows:     pair(45, 55),
};

describe('the second wind rows follow the pair in force', () => {
  test('rows left behind take the pair in force, which never moves', () => {
    const { pass, w } = world(behind);
    pass(STILL_MS * 3);
    expect(w.rows).toEqual(pair(45, 55));
    expect(w.inForce).toEqual(pair(45, 55));
  });

  test('a change on the stash’s side reaches the rows', () => {
    const { pass, w } = world(even);
    pass(STILL_MS);
    w.inForce = pair(50, 70);
    pass(STILL_MS * 3);
    expect(w.rows).toEqual(pair(50, 70));
    expect(w.inForce).toEqual(pair(50, 70));
  });

  test('a pick of the number the row held before fires', () => {
    const { pass, press, w } = world(behind);
    pass(STILL_MS * 3);
    press(65);
    pass(STILL_MS * 3);
    expect(w.inForce).toEqual(pair(45, 65));
    expect(w.rows).toEqual(pair(45, 65));
  });

  test('two quick presses fire the last one', () => {
    const { pass, press, w } = world(behind);
    pass(STILL_MS * 3);
    press(60);
    press(65);
    pass(STILL_MS * 3);
    expect(w.inForce).toEqual(pair(45, 65));
  });

  test('a fresh press is never written over before the stash could take it', () => {
    const first = appliedSync(null, { ...even, isStashUp: true, now: 0 });
    const pressed = { ...even, isStashUp: true, rows: pair(45, 60) };
    const after = appliedSync(first.seen, { ...pressed, now: 60_000 });
    expect(after.write).toBeNull();
    const late = 60_000 + STILL_MS;
    expect(
      appliedSync(after.seen, { ...pressed, now: late - 1 }).write,
    ).toBeNull();
    expect(appliedSync(after.seen, { ...pressed, now: late }).write).toEqual(
      pair(45, 55),
    );
  });

  test.each([
    [ 'an hour', 60 * 60_000 ],
    [ 'seconds', 8000 ],
  ])(
    'a press just before the mods rest outlives a rest of %s',
    (_name, rest) => {
      const { pass, press, w } = world(even);
      pass(STILL_MS);
      w.isStashUp = false;
      press(70);
      pass(4000);
      w.now += rest;
      w.isStashUp = true;
      // herdr looks before the new thread does
      w.lastSeen = w.rows;
      pass(12_000);
      expect(w.rows).toEqual(pair(45, 70));
    },
  );

  test('a press with no thread running waits for the next one', () => {
    const { pass, press, w } = world(even);
    pass(STILL_MS);
    w.isStashUp = false;
    press(70);
    pass(STILL_MS * 10);
    expect(w.rows).toEqual(pair(45, 70));
    w.isStashUp = true;
    pass(STILL_MS);
    expect(w.inForce).toEqual(pair(45, 70));
  });
});
