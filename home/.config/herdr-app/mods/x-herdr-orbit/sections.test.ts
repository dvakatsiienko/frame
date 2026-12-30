import { describe, expect, test } from 'vitest';

import { orbitSections } from './orbit-order.js';
import { orbitGroups, orbitPinIn, tickAllTakes } from './orbit.js';

// FRM-620 slice 3 (W16, W17): look and 🧪 cards from every thread in one pinned group, at the top or the bottom by his
// setting; then each thread's other asks in the agents list's order, so an arriving ask moves no other row
type Ask = { id: string; text: string };
type Row = { asks: Ask[]; name: string; pid: number };

const clio: Row = {
  asks: [
    { id: 'o1', text: 'push FRM-1' },
    { id: 'o2', text: '⚠️ merge #9' },
    { id: 'o3', kind: 'look', text: 'look: the dock' },
  ],
  name: '🦉 clio',
  pid:  10,
};
const wing: Row = {
  asks: [
    { id: 'o1', text: 'rename the band' },
    { id: 'o2', kind: 'test', text: 'test: a drag' },
  ],
  name: '🦉🪽 clio: wing 1',
  pid:  20,
};

const drawn = (sections: ReturnType<typeof orbitSections<Row>>) =>
  sections.map((s) =>
    s.kind === 'pinned'
      ? `pinned ${ s.groups.map((g) => `${ g.row.pid }:${ g.asks.map((a) => a.id).join(',') }`).join(' ') }`
      : `${ s.row.pid } ${ s.asks.map((a) => a.id).join(' ') }`,
  );

describe('orbit sections', () => {
  test('the pinned cards lead across threads, then each thread in the agents list order', () => {
    expect(drawn(orbitSections([ wing, clio ], [ 10, 20 ], 'top'))).toEqual([
      'pinned 10:o3 20:o2',
      '10 o1 o2',
      '20 o1',
    ]);
  });

  // FRM-620:W63 (dima, 14:15): two cards from clio drew her name twice
  test('cards from one sender sit under its one heading', () => {
    const two: Row = {
      ...clio,
      asks: [ ...clio.asks, { id: 'o4', kind: 'test', text: 'test: the keys' }],
    };
    expect(drawn(orbitSections([ wing, two ], [ 10, 20 ], 'top'))[ 0 ]).toBe(
      'pinned 10:o3,o4 20:o2',
    );
  });

  test('«pin: bottom» puts the same pinned group last, the rest above in their order', () => {
    expect(drawn(orbitSections([ wing, clio ], [ 10, 20 ], 'bottom'))).toEqual([
      '10 o1 o2',
      '20 o1',
      'pinned 10:o3 20:o2',
    ]);
  });

  test('a thread whose asks are all pinned draws no section of its own; no pinned card, no pinned group', () => {
    const looker: Row = {
      asks: [{ id: 'o1', kind: 'look', text: 'look: the tabs' }],
      name: 'codie',
      pid:  30,
    };
    expect(drawn(orbitSections([ looker, wing ], [ 30, 20 ], 'top'))).toEqual([
      'pinned 30:o1 20:o2',
      '20 o1',
    ]);
    expect(
      drawn(
        orbitSections(
          [{ asks: [{ id: 'o1', text: 'push' }], name: 'a', pid: 1 }],
          [ 1 ],
          'top',
        ),
      ),
    ).toEqual([ '1 o1' ]);
  });

  test('an arriving ask moves no other row, whatever order the rows come in', () => {
    const before = drawn(orbitSections([ clio, wing ], [ 10, 20 ], 'top'));
    const grown: Row = {
      ...wing,
      asks: [ ...wing.asks, { id: 'o3', text: 'push main' }],
    };
    expect(drawn(orbitSections([ grown, clio ], [ 10, 20 ], 'top'))).toEqual([
      before[ 0 ],
      before[ 1 ],
      '20 o1 o3',
    ]);
  });

  test('a thread the agents list does not show goes last, by name, never by its status', () => {
    const bg: Row = {
      asks: [{ id: 'o1', text: 'push' }],
      name: '🍀 a bg run',
      pid:  99,
    };
    const other: Row = { ...bg, name: '🍀 z bg run', pid: 98 };
    const order = [
      drawn(orbitSections([ other, bg, wing ], [ 20 ], 'top')),
      drawn(orbitSections([ bg, wing, other ], [ 20 ], 'top')),
    ];
    expect(order[ 0 ]).toEqual(order[ 1 ]);
    expect(order[ 0 ].slice(1)).toEqual([ '20 o1', '99 o1', '98 o1' ]);
  });
});

// FRM-798:W5: his «🔥 fl» stood over two parts right below each other
describe('a thread’s name in orbit', () => {
  const names = (rows: Row[], pin: 'bottom' | 'top') =>
    orbitGroups(
      orbitSections(
        rows.map((r) => ({ ...r, sid: String(r.pid) })),
        [ 10, 20 ],
        pin,
      ),
    ).map(
      (g) =>
        `${ g.isNamed ? g.row.pid : '-' } ${ g.asks.map((a) => a.id).join(' ') }${ g.isNamed && g.hasPlain ? ' tick all' : '' }`,
    );

  test('stands once over its pinned card and its asks right below', () => {
    expect(names([ clio ], 'top')).toEqual([ '10 o3 tick all', '- o1 o2' ]);
    expect(names([ clio ], 'bottom')).toEqual([ '10 o1 o2 tick all', '- o3' ]);
  });

  test('stands on both when another thread’s cards stand between', () => {
    expect(names([ clio, wing ], 'top')).toEqual([
      '10 o3',
      '20 o2',
      '10 o1 o2 tick all',
      '20 o1 tick all',
    ]);
  });
});

describe('the pin setting', () => {
  const file = (rows: Record<string, unknown>) =>
    JSON.stringify({ rows, v: 1 });

  test('his «bottom» pins last; no file, no row, a file mid-write or a stray value pin on top', () => {
    expect(orbitPinIn(file({ 'orbit.pin': 'bottom' }))).toBe('bottom');
    expect(orbitPinIn(file({ 'orbit.pin': 'top' }))).toBe('top');
    expect(orbitPinIn(null)).toBe('top');
    expect(orbitPinIn(file({ 'tabs.status': 'hidden' }))).toBe('top');
    expect(orbitPinIn('{"rows": {"orbit.p')).toBe('top');
    expect(orbitPinIn(file({ 'orbit.pin': 'left' }))).toBe('top');
  });
});

describe('«tick all» leaves the pinned cards', () => {
  test("a thread's tick all takes its plain asks, never its look or 🧪 cards, which sit in the pinned group", () => {
    const plain = {
      isLocked: false,
      link:     null,
      mark:     null,
      pick:     null,
    };
    const asks = [
      { ...plain, id: 'o1', text: 'push FRM-1' },
      { ...plain, id: 'o2', kind: 'look', text: 'look: the dock' },
      { ...plain, id: 'o3', kind: 'test', text: 'test: a drag' },
    ];
    expect(tickAllTakes(asks, () => 'ready').map((a) => a.id)).toEqual([ 'o1' ]);
  });
});
