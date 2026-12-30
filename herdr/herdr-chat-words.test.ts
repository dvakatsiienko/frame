import { expect, test } from 'vitest';

import { lostWords, unsentIn } from './herdr-chat-words.ts';

const note = (state: string, text: string) => ({ id: text, state, text });
const before = {
  'store-1.json': {
    'draft:/a':            'line one\nand "two"',
    'feed:x':              'a thread’s own words',
    'joins:waiting-words': JSON.stringify([{ id: 'j', said: 'for later' }]),
    'notes:/a':            JSON.stringify([
      note('draft', 'my note'),
      note('joined', 'an old one'),
    ]),
  },
};

test('unsent are the quill, the words on their way and the notes no thread has', () => {
  const unsent = JSON.stringify(unsentIn(before));

  for (const words of [ 'line one', 'for later', 'my note' ])
    expect(unsent).toContain(words);

  for (const words of [ 'own words', 'an old one' ])
    expect(unsent).not.toContain(words);
});

test.each([
  [ 'the same store', before, []],
  [
    'the draft unloaded into the waiting words',
    {
      'store-1.json': {
        ...before[ 'store-1.json' ],
        'draft:/a':            '',
        'joins:waiting-words': JSON.stringify([
          { said: 'for later' },
          { said: 'line one\nand "two"' },
        ]),
      },
    },
    [],
  ],
  [
    'the same letters in another text alone',
    {
      'store-1.json': {
        ...before[ 'store-1.json' ],
        'notes:/a': JSON.stringify([ note('joined', 'was my note there') ]),
      },
    },
    [ 'my note' ],
  ],
  [
    'an empty store',
    { 'store-1.json': {} },
    [ 'line one\nand "two"', 'for later', 'my note' ],
  ],
])('after the land, %s', (_, now, lost) => {
  expect(lostWords(unsentIn(before), now as never)).toEqual(lost);
});

test('notes that do not read are copied as they stand', () => {
  const store = { 's.json': { 'notes:/a': '[{"text":"half' } };
  expect(unsentIn(store)).toEqual(store);
  expect(lostWords(unsentIn(store), {})).toEqual([]);
});
