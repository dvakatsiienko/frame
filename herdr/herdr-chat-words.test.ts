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

test('words on their way are unsent in each key and state that holds them', () => {
  const onTheirWay = {
    's.json': {
      'back:taken':  JSON.stringify([{ said: 'handed back' }]),
      'joins:marks': JSON.stringify([{ said: 'joined to a turn' }]),
      'notes:/a':    JSON.stringify([
        note('waiting', 'waits'),
        note('taken', 'taken'),
        note('sending', 'goes'),
      ]),
      'sends:going': JSON.stringify([{ message: 'sent', said: 'sent' }]),
    },
  };
  expect(unsentIn(onTheirWay)).toEqual(onTheirWay);
});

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

// each stands somewhere after the land, and is no sign that his unsent one does
const WORDS = 'make the card scroll';
test.each([
  [
    'in a note a thread had long ago',
    { a: { 'draft:/a': WORDS } },
    {
      a: { 'notes:/a': JSON.stringify([ note('joined', `please ${ WORDS }`) ]) },
    },
    [ WORDS ],
  ],
  [
    'in the store of another place',
    { a: { 'draft:/a': WORDS }, b: { 'draft:/a': WORDS } },
    { a: { 'draft:/a': WORDS }, b: {} },
    [ WORDS ],
  ],
  [
    'in one of two equal notes',
    {
      a: {
        'notes:/a': JSON.stringify([
          note('draft', WORDS),
          note('draft', WORDS),
        ]),
      },
    },
    { a: { 'notes:/a': JSON.stringify([ note('draft', WORDS) ]) } },
    [ WORDS ],
  ],
  [
    'inside a longer unsent one that stood before too',
    { a: { 'draft:/a': WORDS, 'draft:/b': `${ WORDS } today` } },
    { a: { 'draft:/b': `${ WORDS } today` } },
    [ WORDS ],
  ],
  [
    'nowhere, notes that did not read',
    { a: { 'notes:/a': '[{"text":"half' } },
    { a: {} },
    [ '[{"text":"half' ],
  ],
  [
    'in the quill and in its mark as one, the mark off since',
    {
      a: {
        'draft:/a':    WORDS,
        'joins:marks': JSON.stringify([{ said: WORDS, thread: '/a' }]),
      },
    },
    { a: { 'draft:/a': WORDS } },
    [],
  ],
  [
    'in its mark alone, gone from the quill',
    {
      a: {
        'draft:/a':    WORDS,
        'joins:marks': JSON.stringify([{ said: WORDS, thread: '/a' }]),
      },
    },
    { a: { 'joins:marks': JSON.stringify([{ said: WORDS, thread: '/a' }]) } },
    [ WORDS ],
  ],
  [
    'nowhere, a note with a line written for it',
    {
      a: {
        'notes:/a': JSON.stringify([
          { said: [{ text: WORDS }], state: 'waiting', text: WORDS },
        ]),
      },
    },
    { a: {} },
    [ WORDS ],
  ],
  [
    'nowhere, a mark whose words had left the quill',
    {
      a: {
        'draft:/a':    'and more',
        'joins:marks': JSON.stringify([{ said: WORDS, thread: '/a' }]),
      },
    },
    { a: { 'draft:/a': 'and more' } },
    [ WORDS ],
  ],
  [
    'under a send that came back, few letters',
    { a: { 'draft:/a': 'ok wait' } },
    { a: { 'draft:/a': `${ WORDS }\n\nok wait` } },
    [],
  ],
  [
    'in a note taken back, its older line gone',
    {
      a: {
        'notes:/a': JSON.stringify([
          {
            said:  [{ text: 'the first wording' }],
            state: 'waiting',
            text:  WORDS,
          },
        ]),
      },
    },
    { a: { 'notes:/a': JSON.stringify([ note('draft', WORDS) ]) } },
    [],
  ],
  [
    'in one join with another: both found',
    {
      a: {
        'draft:/a': WORDS,
        'notes:/a': JSON.stringify([
          {
            said:  [{ text: 'and its foot too' }],
            state: 'draft',
            text:  'and its foot too',
          },
        ]),
      },
    },
    {
      a: {
        'joins:marks': JSON.stringify([{ said: `and its foot too\n${ WORDS }` }]),
      },
    },
    [],
  ],
])('words that stand %s', (_, was, now, lost) => {
  expect(lostWords(unsentIn(was as never), now as never)).toEqual(lost);
});
