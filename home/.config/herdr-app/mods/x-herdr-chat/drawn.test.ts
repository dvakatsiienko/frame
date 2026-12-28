import { describe, expect, test } from 'vitest';

import { drawnBlocks } from './drawn.js';
import { noteMarks } from './note-marks.js';

const row = (kind: string, text: string, more = {}) =>
  ({ id: 'a', kind, text, ...more }) as never;

describe('the markdown a row draws', () => {
  test('his message is one block, as typed', () => {
    expect(drawnBlocks(row('mine', '**hi** <b>'))).toEqual([
      '\\*\\*hi\\*\\* \\<b\\>',
    ]);
  });

  // FRM-723:W41: a triple click in one of his paragraphs found no words while they were one text view
  test('his message of two paragraphs is two, a list he typed inside its one', () => {
    expect(drawnBlocks(row('mine', 'one\n\n- a\n- b'))).toEqual([
      'one',
      '\\- a\\\n\\- b',
    ]);
  });

  test('a note from when his message was one text view marks its own paragraph', () => {
    const source = 'yes and no\n\nno and yes';
    const part = {
      block: 0,
      range: { end: 22, start: 19 },
      source,
      words: 'yes',
    };
    const note = { id: 'n', passage: { parts: [ part ] }, state: 'waiting' };
    expect(noteMarks([ note ] as never, source.split('\n\n'))).toMatchObject([
      { block: 1, end: 10, start: 7 },
    ]);
  });

  test('a reply is its blocks: code in its fence, a file link as its name, a ribbon not drawn', () => {
    expect(
      drawnBlocks(
        row(
          'reply',
          'see [log](file:///tmp/log.md)\n📋 **copy → terminal** 📋\n```ts\nrun()\n```\n✂️ **end** ✂️\nbye',
        ),
      ),
    ).toEqual([ 'see log', '```ts\nrun()\n```', 'bye' ]);
  });

  test('a single line break in a reply stays a break, a blank line stays a paragraph', () => {
    expect(drawnBlocks(row('reply', 'Q1 one\nQ2 two\n\nnext'))).toEqual([
      'Q1 one  \nQ2 two',
      'next',
    ]);
  });

  test('a reply that grew is cut anew', () => {
    const at = { id: 'a', kind: 'reply', text: 'one' };
    expect(drawnBlocks(at as never)).toEqual([ 'one' ]);
    at.text = 'one two';
    expect(drawnBlocks(at as never)).toEqual([ 'one two' ]);
  });

  test('a path found on disk is a link in its block', () => {
    const at = { id: 'a', kind: 'reply', text: 'see /tmp/a' };
    expect(drawnBlocks(at as never)).toEqual([ 'see /tmp/a' ]);
    Object.assign(at, { links: [ '/tmp/a' ] });
    expect(drawnBlocks(at as never)).toEqual([ 'see [/tmp/a](path:0)' ]);
  });

  test('an open call’s card is its json; a tool line and a file draw no text view', () => {
    expect(
      drawnBlocks(
        row('tool', '{"a":1}', {
          calls: [{ input: '{"a":1}', name: 'Bash' }],
          id:    't#call-0#card',
        }),
      ),
    ).toEqual([ '```json\n{"a":1}\n```' ]);
    expect(drawnBlocks(row('tool', 'Bash 2'))).toEqual([]);
    expect(drawnBlocks(row('file', 'log.md'))).toEqual([]);
  });
});
