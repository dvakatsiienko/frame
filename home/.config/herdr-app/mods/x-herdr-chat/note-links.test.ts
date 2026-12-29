import { describe, expect, test } from 'vitest';

import { linkNotes, noteOfUrl } from './note-links.js';

describe('a note’s words drawn as a link (FRM-585 B5)', () => {
  test('the words link to their note, and every written offset finds them there', () => {
    const linked = linkNotes('the retry is cheap', [
      { end: 9, id: 'n1', start: 4 },
    ]);
    expect(linked.source).toBe('the [retry](note:n1) is cheap');
    expect(linked.source.slice(linked.at(4), linked.at(9))).toBe('retry');
    expect(linked.source.slice(linked.at(13), linked.at(18))).toBe('cheap');
  });

  test('a range he selects in the drawn markdown stands back where it was written', () => {
    const linked = linkNotes('the retry is cheap', [
      { end: 9, id: 'n1', start: 4 },
    ]);
    // herdr reports a selection over a link in its markup: «try](note:n1) is»
    const start = linked.source.indexOf('try');
    const end = linked.source.indexOf(' is') + ' is'.length;
    expect(linked.back({ end, start })).toEqual({ end: 12, start: 6 });
  });

  test('its number stands raised after its last run, outside its mark, and stands back at the words’ end', () => {
    const linked = linkNotes('the **retry** is cheap and 12 more', [
      { end: 16, id: 'n1', number: 2, start: 4 },
      { end: 34, id: 'n2', number: 12, start: 23 },
    ]);
    expect(linked.source).toBe(
      'the **[retry](note:n1)** [is](note:n1)² cheap [and 12 more](note:n2)¹²',
    );
    expect(linked.source.slice(linked.at(14), linked.at(16))).toBe('is');
    const sup = linked.source.indexOf('²');
    expect(linked.back({ end: sup + 1, start: sup })).toEqual({
      end:   16,
      start: 16,
    });
  });

  test('the words past a web link inside a note open it too, and carry its number', () => {
    const source = '**Rival?** Barely. [Aloud](https://a.b/c) has 0 stars.';
    const linked = linkNotes(source, [
      { end: source.length, id: 'n1', number: 1, start: 0 },
    ]);
    expect(linked.source).toBe(
      '**[Rival?](note:n1)** [Barely.](note:n1) [Aloud](https://a.b/c) [has 0 stars.](note:n1)¹',
    );
  });

  test('of two that overlap, the newer is the link', () => {
    const linked = linkNotes('the retry is cheap', [
      { end: 9, id: 'old', start: 4 },
      { end: 12, id: 'new', start: 6 },
    ]);
    expect(linked.source).toBe('the re[try is](note:new) cheap');
  });

  test.each([
    [ 'in a code block', '```ts\nlet retry\n```', 10, 15 ],
    [ 'in a code span', 'the `retry` path', 5, 10 ],
    [ 'in a link', 'see [the retry](https://x.io)', 9, 14 ],
    [ 'in a table', '| retry | cheap |', 2, 15 ],
    [ 'in one cell of a table', '| retry | cheap |', 2, 7 ],
    [ 'in an autolink', 'see <https://x.dev/a> now', 13, 18 ],
    [ 'in a reference link', 'see [the run][r] now', 5, 12 ],
    [
      'in a link whose url holds brackets',
      '[t](https://w/Foo_(bar)) x',
      14,
      17,
    ],
  ])(
    'none %s: its mark and its row stay its door',
    (_where, source, start, end) => {
      expect(linkNotes(source, [{ end, id: 'n1', start }]).source).toBe(source);
    },
  );

  // dima, 26 Nov 16:23: a draft across bold had a mark and no way to open it but F6
  test.each([
    [
      'across a line break',
      'the re\ntry',
      4,
      10,
      'the [re](note:n1)\n[try](note:n1)',
    ],
    [
      'across bold',
      '**retry** is cheap',
      2,
      14,
      '**[retry](note:n1)** [is c](note:n1)heap',
    ],
    [
      'over half an emphasis',
      'the _retry is_ cheap',
      4,
      9,
      'the _[retr](note:n1)y is_ cheap',
    ],
    [
      'over an underscore inside a word',
      'run snake_case now',
      4,
      14,
      'run [snake_case](note:n1) now',
    ],
    [
      'ending on a line break’s backslash',
      'one\\\ntwo',
      0,
      4,
      '[one](note:n1)\\\ntwo',
    ],
    [
      'over a list item’s marker',
      '- the retry',
      0,
      11,
      '- [the retry](note:n1)',
    ],
    [
      'over a heading’s marks',
      '## the retry',
      0,
      12,
      '## [the retry](note:n1)',
    ],
  ])('linked run by run %s', (_where, source, start, end, linked) => {
    expect(linkNotes(source, [{ end, id: 'n1', start }]).source).toBe(linked);
  });

  // dima, 23 Dec 13:31: his «tail-free» reaches the chat as «tail\-free», and a cut at the backslash drew the link raw
  test.each([
    [
      'over an escaped hyphen',
      [ 'fully', 'free' ],
      '[fully tail\\-free](note:n1) \\[ok\\] 2\\*3',
    ],
    [
      'from the hyphen on',
      [ '-free', 'free' ],
      'fully tail[\\-free](note:n1) \\[ok\\] 2\\*3',
    ],
    [
      'up to the hyphen',
      [ 'fully', 'tail\\' ],
      '[fully tail](note:n1)\\-free \\[ok\\] 2\\*3',
    ],
    [
      'over escaped brackets and a star',
      [ '[ok', '*3' ],
      'fully tail\\-free [\\[ok\\] 2\\*3](note:n1)',
    ],
  ] as const)('an escape stays whole %s', (_where, [ first, last ], drawn) => {
    const source = 'fully tail\\-free \\[ok\\] 2\\*3';
    const start = source.indexOf(first);
    const end = source.indexOf(last) + last.length;
    expect(linkNotes(source, [{ end, id: 'n1', start }]).source).toBe(drawn);
  });

  test.each([
    [ 'after a lone backslash', 'w a\\qz', 'qz', 'w a[\\qz](note:n1)' ],
    [
      'over a Windows path',
      'see C:\\Users now',
      'C:\\Users',
      'see [C:\\Users](note:n1) now',
    ],
    [ 'up to a lone backslash', 'w a\\qz', 'a\\', 'w [a](note:n1)\\qz' ],
    [ 'after two backslashes', 'w a\\\\qz', 'qz', 'w a\\\\[qz](note:n1)' ],
    [
      'past a backslash and a space',
      'a \\ b',
      'a \\ b',
      '[a](note:n1) \\ [b](note:n1)',
    ],
    [
      'past a code span that ends in one',
      '`C:\\` is it',
      '`C:\\` is it',
      '`C:\\` [is it](note:n1)',
    ],
    [ 'in a code span over two lines', '`a\nb` c', 'a', '`a\nb` c' ],
  ])('no link is drawn raw %s', (_where, source, words, drawn) => {
    const start = source.indexOf(words);
    const end = start + words.length;
    expect(linkNotes(source, [{ end, id: 'n1', start }]).source).toBe(drawn);
  });

  // FRM-768:W17: herdr reads a pair of dollars as a formula and draws the bold and the links between them raw
  test.each([
    [
      'dima’s first line, 23 Dec',
      'All seven cost about **$2 in pings** for the night. 27 would be about $10 a night and 64 about $23.',
      [ 'All', '$23.' ],
      '[All seven cost about](note:n1) **[\\$2 in pings](note:n1)** [for the night. 27 would be about \\$10 a night and 64 about \\$23.](note:n1)',
    ],
    [
      'dima’s second line, 23 Dec',
      'waking its coder costs about **$3**, against under $1 for a fresh one.',
      [ 'waking', 'one.' ],
      '[waking its coder costs about](note:n1) **[\\$3](note:n1)**[, against under \\$1 for a fresh one.](note:n1)',
    ],
    [ 'bold with no note', '**$2** or $3', null, '**\\$2** or \\$3' ],
    [
      'a note in a list item, no bold',
      '- costs $2 now and $3 then',
      [ '$2', 'now' ],
      '- costs [\\$2 now](note:n1) and \\$3 then',
    ],
    [
      'a note on one price',
      'costs **$2** now',
      [ '$2', 'now' ],
      'costs **[$2](note:n1)** [now](note:n1)',
    ],
    [
      'a list item’s second paragraph',
      '- a\n\n    costs **$2** or $3',
      null,
      '- a\n\n    costs **\\$2** or \\$3',
    ],
    [
      'an indented line of code',
      'run\n\n    echo $A [x] $B',
      null,
      'run\n\n    echo $A [x] $B',
    ],
    [ 'code between', '$2 for `a` or $3', null, '\\$2 for `a` or \\$3' ],
    [ 'no markup between', 'from $2 to $3', null, 'from $2 to $3' ],
    [
      'dollars in code',
      '`$A` **b** `$B` ``c `$` d``',
      null,
      '`$A` **b** `$B` ``c `$` d``',
    ],
    [
      'dollars in an address',
      '<https://x.dev/$a> **b** https://x.dev/$b [c](https://x.dev/$c)',
      null,
      '<https://x.dev/$a> **b** https://x.dev/$b [c](https://x.dev/$c)',
    ],
    [
      'dollars of two paragraphs',
      'costs **$2**\n\nand **$3**',
      null,
      'costs **$2**\n\nand **$3**',
    ],
    [
      'a fenced block',
      '```sh\necho $A [x] $B\n```',
      null,
      '```sh\necho $A [x] $B\n```',
    ],
    [ 'dollars escaped already', '\\$2 **b** \\$3', null, '\\$2 **b** \\$3' ],
  ] as const)('dollars in %s', (_what, source, words, drawn) => {
    const spans = words
      ? [
          {
            end:   source.indexOf(words[ 1 ]) + words[ 1 ].length,
            id:    'n1',
            start: source.indexOf(words[ 0 ]),
          },
        ]
      : [];
    expect(linkNotes(source, spans).source).toBe(drawn);
  });

  test('an offset after an escaped dollar finds its words and stands back where they were written', () => {
    const source = 'about **$2 in pings** and $23 later';
    const linked = linkNotes(source, [{ end: 19, id: 'n1', start: 8 }]);

    for (const word of [ '$2', 'pings', 'and', '$23', 'later' ]) {
      const start = source.indexOf(word);
      const end = start + word.length;
      const drawn = { end: linked.at(end), start: linked.at(start) };
      expect(linked.source.slice(drawn.start, drawn.end)).toBe(word);
      expect(linked.back(drawn)).toEqual({ end, start });
    }
  });

  test('its url names its note, any other names none', () => {
    expect([ noteOfUrl('note:n1'), noteOfUrl('path:0') ]).toEqual([ 'n1', null ]);
  });
});
