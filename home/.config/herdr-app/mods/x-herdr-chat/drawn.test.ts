import { describe, expect, test } from 'vitest';

import { drawnBlocks } from './drawn.js';
import { noteMarks } from './note-marks.js';
import { isOverlapping } from './note-states.js';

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

  describe('a note from when his message was one text view', () => {
    const source = 'yes and no\n\nno and yes';
    const mine = { id: 'a', kind: 'mine' };
    const passage = (start: number, end: number) => ({
      parts: [
        {
          block: 0,
          range: { end, start },
          source,
          words: source.slice(start, end),
        },
      ],
      row: mine,
    });

    test.each([
      [ 'its own paragraph', [ 19, 22 ], [{ block: 1, end: 10, start: 7 }]],
      [
        'both paragraphs it was dragged over',
        [ 4, 14 ],
        [
          { block: 0, end: 10, start: 4 },
          { block: 1, end: 2, start: 0 },
        ],
      ],
    ] as const)('marks %s', (_what, [ start, end ], marks) => {
      const note = { id: 'n', passage: passage(start, end), state: 'waiting' };
      expect(noteMarks([ note ] as never, source.split('\n\n'))).toMatchObject(
        marks,
      );
    });

    test('is found again by the same words in their paragraph', () => {
      const now = (block: number, start: number, end: number) => ({
        parts: [
          {
            block,
            range:  { end, start },
            source: source.split('\n\n')[ block ],
            words:  'x',
          },
        ],
        row: mine,
      });
      const had = passage(19, 22) as never;
      expect(isOverlapping(had, now(1, 7, 10) as never)).toBe(true);
      expect(isOverlapping(had, now(0, 0, 3) as never)).toBe(false);
    });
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
