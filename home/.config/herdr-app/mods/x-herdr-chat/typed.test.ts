import { describe, expect, test } from 'vitest';

import { typedMarkdown } from './typed.js';

describe('his message is shown as he typed it', () => {
  test('markdown punctuation is escaped, so nothing turns bold or into a list', () => {
    expect(typedMarkdown('*not bold* - item #1')).toBe(
      '\\*not bold\\* \\- item \\#1',
    );
  });

  test('dollars are escaped, or herdr reads two as a formula and shows the escapes between them', () => {
    expect(typedMarkdown('$2 (a) or $3')).toBe('\\$2 \\(a\\) or \\$3');
  });

  test.each([
    [
      'see https://a-b.app/cover.\nNext',
      'see <https://a-b.app/cover>\\.\\\nNext',
    ],
    [ '(https://a.b/x_y?q=1&r=*2*)', '\\(<https://a.b/x_y?q=1&r=*2>\\*\\)' ],
    [ 'https://a.b/Foo_(bar), then', '<https://a.b/Foo_(bar)>, then' ],
    [ 'https://a.b/', '<https://a.b/>' ],
    [ 'https://', 'https://' ],
  ])(
    'an address in %j is a link to itself, with no escape in it',
    (typed, drawn) => {
      expect(typedMarkdown(typed)).toBe(drawn);
    },
  );

  test('a single line break is kept as a break', () => {
    expect(typedMarkdown('one\ntwo')).toBe('one\\\ntwo');
  });

  test('an empty line stays a paragraph gap, whatever spaces it holds', () => {
    expect(typedMarkdown('one\n  \ntwo\r\n\r\nthree')).toBe(
      'one\n\ntwo\n\nthree',
    );
  });
});
