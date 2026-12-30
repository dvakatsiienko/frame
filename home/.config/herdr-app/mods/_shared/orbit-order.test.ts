import { describe, expect, test } from 'vitest';

import {
  byName,
  focusedOf,
  inListOrder,
  orbitSections,
  orbitTabOrder,
} from './orbit-order.js';

describe('threads sort by the words of their name', () => {
  test('a leading badge never decides the order', () => {
    const names = [
      '🎀 helga',
      '🐦 ⬛ crow',
      '🦉 clio',
      '🦉🪽 clio: wing 1',
      '⚡ 🔧 codie: mods lane | PK-363',
    ];
    expect(names.sort(byName)).toEqual([
      '🦉 clio',
      '🦉🪽 clio: wing 1',
      '⚡ 🔧 codie: mods lane | PK-363',
      '🐦 ⬛ crow',
      '🎀 helga',
    ]);
  });

  test('a name with no badge sorts among them', () => {
    expect([ '🦉 clio', 'bob' ].sort(byName)).toEqual([ 'bob', '🦉 clio' ]);
  });
});

describe('the deck follows the agents list order', () => {
  const row = (pid: number, name: string) => ({ name, pid });

  test('rows take the order the agents list shows', () => {
    const rows = [ row(1, 'a'), row(2, 'b'), row(3, 'c') ];
    expect(inListOrder(rows, [ 3, 1, 2 ]).map((r) => r.pid)).toEqual([ 3, 1, 2 ]);
  });

  test('a row the list does not hold goes last, in the order it came', () => {
    const rows = [ row(1, 'a'), row(9, 'z'), row(2, 'b'), row(8, 'y') ];
    expect(inListOrder(rows, [ 2, 1 ]).map((r) => r.pid)).toEqual([ 2, 1, 9, 8 ]);
  });

  test('no published order keeps the rows as they came', () => {
    const rows = [ row(2, 'b'), row(1, 'a') ];
    expect(inListOrder(rows, null).map((r) => r.pid)).toEqual([ 2, 1 ]);
  });
});

// FRM-620 slice 4 (W14, his 14:12 steer): Tab walks the steer boxes alone, in the order orbit draws them, the look and
// 🧪 cards first; Enter and ⌘Enter there tick and replay, so the buttons take no Tab
const plain = {
  isLocked: false,
  link:     null,
  mark:     null,
  pick:     null,
};
const row = (sid: string, pid: number, texts: string[]) => ({
  asks: texts.map((text, i) => ({
    ...plain,
    id:   `o${ i + 1 }`,
    kind: text.startsWith('look: ') ? ('look' as const) : null,
    text,
  })),
  name: sid,
  pid,
  sid,
});

describe('orbit tab order', () => {
  test('each ask gives its steer box, ask after ask', () => {
    const sections = orbitSections(
      [ row('a', 1, [ 'push', 'merge' ]) ],
      [ 1 ],
      'top',
    );
    expect(orbitTabOrder(sections)).toEqual([ 'steer-a:o1', 'steer-a:o2' ]);
  });

  test('the look and 🧪 cards lead, then each thread in the drawn order', () => {
    const sections = orbitSections(
      [ row('b', 2, [ 'rename' ]), row('a', 1, [ 'push', 'look: the dock' ]) ],
      [ 1, 2 ],
      'top',
    );
    expect(orbitTabOrder(sections)).toEqual([
      'steer-a:o2',
      'steer-a:o1',
      'steer-b:o1',
    ]);
  });

  test('with the cards at the bottom, Tab reaches them last', () => {
    const sections = orbitSections(
      [ row('a', 1, [ 'look: the dock', 'push' ]) ],
      [ 1 ],
      'bottom',
    );
    expect(orbitTabOrder(sections)).toEqual([ 'steer-a:o2', 'steer-a:o1' ]);
  });
});

// wisphunter, slice 5c: a delivered ask draws its steer as words, so Tab must not stop on it
test('an ask whose steer box is not drawn as a box is no stop', () => {
  const sections = orbitSections([ row('a', 1, [ 'push', 'merge' ]) ], [ 1 ], 'top');
  expect(orbitTabOrder(sections, (_row, ask) => ask.id !== 'o1')).toEqual([
    'steer-a:o2',
  ]);
});

// FRM-819: the chat shows Claude threads alone, so another agent focused behind it reads as no thread, as a shell does
test('the focused thread is a Claude, never another agent in the pane beside it', () => {
  const at = (app: string) =>
    focusedOf([{ address: 't2', app, focused: true }], { t2: 7 });
  expect(at('claude-code')).toMatchObject({ address: 't2', pid: 7 });
  expect(at('codex')).toMatchObject({ address: null, pid: null });
});
