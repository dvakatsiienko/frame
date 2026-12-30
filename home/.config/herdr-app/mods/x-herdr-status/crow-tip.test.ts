import { expect, test, vi } from 'vitest';

import { memoryStore } from '../_shared/herdr-fakes';
import { createCrowTip } from './crow-tip.js';

vi.mock('gpui-base', () => ({}));
vi.mock('gpui-kit', () => ({}));
let zoom = 1;
vi.mock('herdr', () => ({ settings: () => ({ zoom }), shared: () => null }));

const { crowCardSpec, tipMarkdown } = await import('./crow-card.js');

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();
const tip = (id: string, ms: number) => ({
  at:     new Date(ms).toISOString(),
  id,
  line:   `${ id } says so.`,
  thread: 'tilde',
  tip:    `${ id } says so. And why.`,
});
const file = (...tips: unknown[]) => JSON.stringify({ tips });

function setup({ kept = {}, now = at(29, 12) } = {}) {
  const world = { isActive: true, logged: [] as string[], now };
  const crow = createCrowTip({
    isActive: () => world.isActive,
    log:      (words) => world.logged.push(words),
    now:      () => world.now,
    store:    memoryStore(kept),
  });
  const minutes = (n: number) => {
    for (let i = 0; i < n; i += 1) crow.tick();
  };

  return { crow, minutes, world };
}

test('a tip goes at his own midnight, with no new read', () => {
  const { crow, world } = setup({ now: at(29, 23, 59) });
  crow.read(file(tip('late', at(29, 23, 50)), tip('early', at(29, 0, 10))));
  expect(crow.standing()?.tips.map((t) => t.id)).toEqual([ 'late', 'early' ]);
  world.now = at(30, 0, 0);
  expect(crow.standing()).toBeNull();
});

test('a tip settles after ten minutes in front, minutes behind another app count for none', () => {
  const { crow, minutes, world } = setup();
  crow.read(file(tip('a', at(29, 11))));
  minutes(9);
  world.isActive = false;
  minutes(30);
  expect(crow.standing()?.isNew).toBe(true);
  world.isActive = true;
  minutes(1);
  expect(crow.standing()?.isNew).toBe(false);
});

test('a newer tip starts its ten minutes anew', () => {
  const { crow, minutes } = setup();
  crow.read(file(tip('a', at(29, 11))));
  minutes(9);
  crow.read(file(tip('b', at(29, 12)), tip('a', at(29, 11))));
  minutes(9);
  expect(crow.standing()).toMatchObject({ isNew: true, tip: { id: 'b' } });
});

test('an opened tip stays settled over a reload, the next one is new', () => {
  const kept = {};
  const { crow } = setup({ kept });
  crow.read(file(tip('a', at(29, 11))));
  crow.opened();
  const { crow: reloaded } = setup({ kept });
  reloaded.read(file(tip('a', at(29, 11))));
  expect(reloaded.standing()?.isNew).toBe(false);
  reloaded.read(file(tip('b', at(29, 12))));
  expect(reloaded.standing()?.isNew).toBe(true);
});

test.each([
  [ 'cut in the middle', '{"tips": [' ],
  [ 'without its list', '{}' ],
  [ 'with a tip that lacks its line', file({ ...tip('a', 0), line: undefined }) ],
])('a file %s draws none and is told once a change', (_, broken) => {
  const { crow, world } = setup();
  crow.read(file(tip('a', at(29, 11))));
  crow.read(broken);
  crow.read(broken);
  expect(crow.standing()).toBeNull();
  expect(world.logged).toHaveLength(1);
  crow.read(`${ broken } `);
  expect(world.logged).toHaveLength(2);
});

test('a missing file draws none and is never told, one that goes after a broken one neither', () => {
  const { crow, world } = setup();
  crow.read(null);
  expect(crow.standing()).toBeNull();
  expect(world.logged).toEqual([]);
  crow.read('{');
  crow.read(null);
  expect(world.logged).toHaveLength(1);
});

test('the newest tip’s first sentence is bold, and no sign of hers reads as markdown', () => {
  const words = {
    ...tip('a', 0),
    line: 'press *this*.',
    tip:  'press *this*. <b> stays.',
  };
  expect(tipMarkdown(words, true)).toBe(
    '**press \\*this\\*\\.** \\<b\\> stays\\.',
  );
  expect(tipMarkdown({ ...words, tip: 'a\nb\n\nc' }, false)).toBe(
    'a\\\nb\n\nc',
  );
  expect(tipMarkdown(words, false)).toBe(
    'press \\*this\\*\\. \\<b\\> stays\\.',
  );
});

test.each([ 1, 1.25, 0.8 ])(
  'at zoom %d the card ends right over the line',
  (now) => {
    zoom = now;
    const { at: place, height } = crowCardSpec([ tip('a', 0) ], {
      x: 400,
      y: 900,
    });
    expect((place as { y: number }).y + Number(height) * now).toBeCloseTo(900);
  },
);
