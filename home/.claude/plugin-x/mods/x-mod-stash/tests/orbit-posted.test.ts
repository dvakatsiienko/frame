// when an ask was posted, as herdr's orbit draws it (FRM-811)
import { add, orbit, SID, start, world } from './orbit-world.ts';
import { expect, test } from './shared-boot.ts';

test('a published ask carries when its last round was posted', async ($, on) => {
  const w = world(on);
  await start($);
  await add($, [ 'push it', 'yes' ], [ 'trash the probe', 'yes' ]);
  const items = () =>
    (w.store.get(`asks:${ SID }`) as { items: Record<string, unknown>[] }).items;
  const posted = items().map((a) => a.openedAt);
  const added = w.clock.now();
  await w.clock.advance(60_000);
  await orbit($, { id: 'o1', op: 'follow', text: 'push it once ci is green' });
  expect([ posted, items().map((a) => a.openedAt) ]).toEqual([
    [ added, added ],
    [ w.clock.now(), added ],
  ]);
});

test('a published ask from before the stamp carries no time', async ($, on) => {
  const w = world(on);
  const orbitNow: Record<string, unknown> = {
    asks:  [{ id: 'o1', isResolved: false, pick: 'yes', text: 'push it' }],
    next:  2,
    turns: 0,
  };
  await start($);
  on('state.get', (_$, e, next) =>
    e.key === 'orbit' ? { value: { value: orbitNow, version: 9 } } : next(e),
  );
  await add($, [ 'trash the probe', 'yes' ]);
  const { items } = w.store.get(`asks:${ SID }`) as {
    items: Record<string, unknown>[];
  };
  expect(items.map((a) => [ a.text, 'openedAt' in a ])).toEqual([
    [ 'push it', false ],
    [ 'trash the probe', true ],
  ]);
});
