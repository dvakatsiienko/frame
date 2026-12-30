import { describe, expect, test } from 'vitest';

import {
  areaTag,
  askMarkdown,
  askPick,
  askTime,
  askTitle,
  changedRanges,
  copyTexts,
  pickCommand,
  titleMarkdown,
  titleSplit,
} from './ask-card.js';
import { askRounds } from './orbit.js';
import { asksOf } from './session-state.js';
import { pressOf } from './ticks-file.js';

// the stash's own row, 2026-11-25 15:41, its body cut
const parted = {
  area:      'herdr',
  areaEmoji: '🐑',
  body:      'a click **opens it**',
  from:      { lane: 'herdr', line: '🔧 herdr | FRM-620', who: 'codie' },
  id:        'o1',
  kind:      'look',
  pick:      'both work',
  text:      'look: path links\n\na click **opens it**',
  title:     'path links',
  why:       'reviewed clean',
};

describe('an ask sent in three parts (FRM-620 slice 7)', () => {
  test('reaches the deck with its title and body beside its text', () => {
    expect(asksOf({ asks: [ parted ] })[ 0 ]).toMatchObject({
      body:  'a click **opens it**',
      kind:  'look',
      text:  'look: path links\n\na click **opens it**',
      title: 'path links',
    });
  });

  test('its kind still pins it', () => {
    const asks = asksOf({ asks: [{ id: 'o0', text: 'push' }, parted ] });
    expect(asks.map((a) => a.id)).toEqual([ 'o1', 'o0' ]);
  });

  test('a new body under its id is a new round', () => {
    const rows = (body: string) => [
      {
        asks: asksOf({
          asks: [
            {
              ...parted,
              body,
              kind: 'look',
              text: `look: path links\n\n${ body }`,
            },
          ],
        }),
        sid: 's1',
      },
    ];
    const { seen } = askRounds({}, rows('one'));
    expect(askRounds(seen, rows('two')).updated).toEqual([ 's1:o1' ]);
  });

  test('its press sends the text whole', () => {
    const sent = asksOf({ asks: [ parted ] }).map((a) =>
      pressOf({ ...a, id: 'o1' }, 'tick', 1),
    );
    expect(sent[ 0 ]?.text).toBe(parted.text);
  });

  test('a title or body that is no string is none', () => {
    expect(
      asksOf({ asks: [{ ...parted, body: 7, title: ' ' }] })[ 0 ],
    ).toMatchObject({
      body:  null,
      title: null,
    });
  });
});

// FRM-811: his clock, so each moment is built from its local parts
describe('when an ask was posted', () => {
  const now = new Date(2026, 11, 29, 12, 5).getTime();
  test.each([
    [ 'today', new Date(2026, 11, 29, 11, 40).getTime(), '11:40' ],
    [ 'just after midnight', new Date(2026, 11, 29, 0, 3).getTime(), '00:03' ],
    [ 'yesterday', new Date(2026, 11, 28, 2, 10).getTime(), '28 Dec 02:10' ],
    [
      'less than a day ago',
      new Date(2026, 11, 28, 23, 59).getTime(),
      '28 Dec 23:59',
    ],
    [ 'two days ago', new Date(2026, 11, 27, 11, 40).getTime(), '27 Dec 11:40' ],
    [ 'last week', new Date(2026, 11, 22, 9, 5).getTime(), '22 Dec 09:05' ],
    [
      'this day last year',
      new Date(2025, 11, 29, 11, 40).getTime(),
      '29 Dec 2025 11:40',
    ],
    [ 'no stamp', undefined, null ],
    [ 'a time as words', '2026-12-29T11:40', null ],
    [ 'no number', Number.NaN, null ],
    [ 'past any date', 1e300, null ],
  ])('%s', (_what, openedAt, shown) => {
    const [ ask ] = asksOf({ asks: [{ ...parted, openedAt }] });
    expect(askTime(ask?.openedAt ?? null, now)).toBe(shown);
  });
});

// FRM-620 slice 7 (W65–W68): checked once against a real GFM parser on 60,000 random texts, 2026-11-25
describe('a body as small markdown', () => {
  test.each([
    [
      'bold and backticks stay',
      '**🔧 codie** runs `x *lane*`',
      '**🔧 codie** runs `x *lane*`',
    ],
    [
      'bold in «quotes», beside a dash',
      '«**🐬 wishkeeper**» **a!**—b',
      '«**🐬 wishkeeper**» **a\\!**—b',
    ],
    [ 'a bullet list', '- one\n- **two**', '- one\n- **two**' ],
    [ 'a numbered list, from its own number', '3. a\n4. b', '3. a\n4. b' ],
    [ 'a line per line', 'one\ntwo', 'one\\\ntwo' ],
    [
      'a list that jumps keeps its numbers',
      '1. a\n3. b\n4. c',
      '1. a\n\n3) b\n4) c',
    ],
    [
      'one that starts again too',
      '2. a\n\n1. b\n\n2. c',
      '2. a\n\n1) b\n\n2) c',
    ],
    [ 'a number after words is its own', '1. a\nb\n2. c', '1. a\n\nb\n\n2. c' ],
    [
      'words, a list and words after it, three blocks',
      'a\n- b\nc',
      'a\n\n- b\n\nc',
    ],
    [ 'a blank line, a new block', 'a\n\n\nb', 'a\n\nb' ],
    [ 'an indent is no code block', 'a\n\n    b', 'a\n\nb' ],
    [
      'a link, its words literal, brackets in its url',
      'read [the *new* page](https://a.b/c_(d)), **[go](https://a.b)**',
      'read [the \\*new\\* page](<https://a.b/c_(d)>)\\, **[go](<https://a.b>)**',
    ],
    [
      'a link whose url stands in angle brackets',
      '[the page](<https://a.b/c>)',
      '[the page](<https://a.b/c>)',
    ],
    [
      'a link to a note and a file',
      '[a](obsidian://open?file=b) [c](file:///d%20e.md)',
      '[a](<obsidian://open?file=b>) [c](<file:///d%20e.md>)',
    ],
  ])('%s', (_what, text, markdown) => expect(askMarkdown(text)).toBe(markdown));

  test.each([
    [ 'a heading', '# x', '\\# x' ],
    [ 'a link to nothing a click opens', '[a](b)', '\\[a\\]\\(b\\)' ],
    [ 'a link in backticks', '`[a](https://a.b)`', '`[a](https://a.b)`' ],
    [ 'an image', '![a](b)', '\\!\\[a\\]\\(b\\)' ],
    [ 'an unclosed bold', 'a **b', 'a \\*\\*b' ],
    [ 'a bold with nothing in it', '****', '\\*\\*\\*\\*' ],
    [ 'a bold no word opens', 'a** b**', 'a\\*\\* b\\*\\*' ],
    [ 'a bold markdown would not open', 'a**(b)** c', 'a\\*\\*\\(b\\)\\*\\* c' ],
    [ 'a bold markdown would not close', 'a **(b)**c', 'a \\*\\*\\(b\\)\\*\\*c' ],
    [ 'a number no list draws', '007. a', '007\\. a' ],
    [ 'a lone backtick', 'a ` b', 'a \\` b' ],
    [ 'a fence', '```\nx\n```', '\\`\\`\\`\\\nx\\\n\\`\\`\\`' ],
    [ 'a table', '| a |\n|---|', '\\| a \\|\\\n\\|\\-\\-\\-\\|' ],
    [ 'a quote', '> a', '\\> a' ],
    [ 'a rule', '---', '\\-\\-\\-' ],
    [ 'other lists', '* a\n+ b\n1) c', '\\* a\\\n\\+ b\\\n1\\) c' ],
    [ 'a bare url', 'https://a.b', 'https\\:\\/\\/a\\.b' ],
    [ 'html', '<b>a</b>', '\\<b\\>a\\<\\/b\\>' ],
    [ 'a backslash at the end', 'a\\\nb', 'a\\\\\\\nb' ],
  ])('%s reads as typed', (_what, text, markdown) =>
    expect(askMarkdown(text)).toBe(markdown),
  );
});

describe('a title', () => {
  test('a look and a test lead with 👀 and 🧪, once', () => {
    expect(askTitle({ kind: 'look', title: '🐑 x' })).toBe('👀 🐑 x');
    expect(askTitle({ kind: 'test', title: '🧪 x' })).toBe('🧪 x');
    expect(askTitle({ kind: 'look', title: '👀' })).toBe('👀');
  });

  test('any other keeps its own emoji, on one line', () => {
    expect(askTitle({ title: '🐑 a\nb' })).toBe('🐑 a b');
  });

  test('is bold, its own signs as typed', () => {
    expect(titleMarkdown('a *b* `c`')).toBe('**a \\*b\\* \\`c\\`**');
  });

  test('a bold inside it shows no signs: the whole title is bold already', () => {
    expect(titleMarkdown('push **FRM-1** now')).toBe('**push FRM\\-1 now**');
  });
});

// T8: the title row draws its lead emoji apart from the words, 🔁 in its place from round two
describe('a title split for its row', () => {
  test.each([
    [ 'its lead emoji apart', '👀 🐑 path links', null, '👀', '🐑 path links' ],
    [ 'a joined emoji whole', '🐦‍⬛ crow note', null, '🐦‍⬛', 'crow note' ],
    [ 'no emoji, words alone', 'path links', null, null, 'path links' ],
    [
      'from round two, 🔁 for its emoji',
      '👀 path links',
      2,
      '🔁',
      'path links',
    ],
  ])('%s', (_what, title, round, emoji, words) => {
    expect(titleSplit(title, round)).toEqual({ emoji, words });
  });

  test('a test keeps its own beside 🔁 from round two', () => {
    expect(titleSplit('🧪 a drag', 2, 'test')).toEqual({
      emoji: '🧪 🔁',
      words: 'a drag',
    });
  });
});

// T11: a new round marks the words it changed
describe('the words a round changed', () => {
  const marked = (before: string, after: string) =>
    changedRanges(before, after).map(({ end, start }) =>
      after.slice(start, end),
    );

  test.each([
    [ 'a word swapped', 'tick to land it', 'tick to push it', [ 'push' ]],
    [ 'a word added', 'land it', 'land it now', [ 'now' ]],
    [ 'a word gone marks nothing', 'land it now', 'land it', []],
    [ 'the same words mark nothing', 'land it', 'land it', []],
    [ 'a moved word is new where it lands', 'a b c d', 'b c d a', [ 'a' ]],
    [
      'one kept word between two changes joins them',
      'tick it to land the fix now',
      'tick it to push a fix today',
      [ 'push a fix today' ],
    ],
    [
      'a rewrite past half its words marks nothing',
      'land it now',
      'push the fix today',
      [],
    ],
  ])('%s', (_what, before, after, words) => {
    expect(marked(before, after)).toEqual(words);
  });
});

describe('an area (FRM-670:W16)', () => {
  const [ speak, herdr, none ] = asksOf({
    asks: [
      {
        area:      'speak',
        areaEmoji: '🎙️',
        id:        'o1',
        text:      'a',
        title:     '🎙️ mic',
      },
      {
        area:      'herdr',
        areaEmoji: '🐑',
        id:        'o2',
        text:      'b',
        title:     'tabs',
      },
      { id: 'o3', text: 'c', title: '🐑 tabs' },
    ],
  });

  test('is one tag, its emoji then its name; an ask with none has no tag', () => {
    expect([ speak, herdr, none ].map(areaTag)).toEqual([
      '🎙️ speak',
      '🐑 herdr',
      null,
    ]);
  });

  test('its emoji shows once: a title opening with it draws without it', () => {
    expect([ speak, herdr, none ].map((a) => askTitle(a))).toEqual([
      'mic',
      'tabs',
      '🐑 tabs',
    ]);
  });

  test.each([
    [ '🐦‍🔥', 'a', '🐦‍🔥 x', 'x' ],
    [ '❤', 'a', '❤️ x', 'x' ],
    [ '🐦‍🔥', 'a', '🐦‍🔥x', 'x' ],
    [ '🐑', 'look: 🐑 x', '🐑 x', '👀 x' ],
  ])(
    'area %s, ask «%s» titled «%s» draws «%s»',
    (areaEmoji, text, title, want) => {
      const kind = text.startsWith('look: ') ? 'look' : null;
      expect(askTitle({ areaEmoji, kind, title })).toBe(want);
    },
  );

  test('a longer emoji joined after a variation selector stays whole', () => {
    expect(askTitle({ areaEmoji: '❤️', title: '❤️‍🔥 x' })).toBe('❤️‍🔥 x');
  });

  test('another emoji that opens with the same sign stays', () => {
    expect(askTitle({ areaEmoji: '🐦', title: '🐦‍🔥 x' })).toBe('🐦‍🔥 x');
  });
});

describe('a pick that quotes a command (FRM-620:W15)', () => {
  const long = `x thread rename '🌗 🔧 herdr | FRM-726' '⚡ 🔧 herdr | FRM-620' --role main --json ${ 'a'.repeat(60) }`;
  const mid = `hc run --keep --bg --no-parent -- env HERDR_RESUME_FLAGS='-n x' claude --resume ${ 'b'.repeat(15) }`;

  test.each([
    [ long, `➡️ run \`${ long }\``, 'run' ],
    [ mid, `\`${ mid }\``, '' ],
  ])(
    'splits the %#th command from its words, whole',
    (command, pick, words) => {
      expect(command.length).toBeGreaterThanOrEqual(95);
      expect(pickCommand(pick)).toEqual({ command, words });
    },
  );

  test('any other pick is none: plain words, or a code span with no space', () => {
    expect(pickCommand('both work')).toBeNull();
    expect(pickCommand('rename to `ask-card`')).toBeNull();
  });

  test('the command is a span itself, never the words between two spans', () => {
    expect(pickCommand('rename `ask-card` with `x lane commit`')).toEqual({
      command: 'x lane commit',
      words:   'rename `ask-card` with',
    });
  });
});

describe('what a copy press copies (FRM-654 slice A)', () => {
  test('each code span and fenced block, exact, in order, no backticks', () => {
    const body = [
      'run `x lane push --apply` then:',
      '```sh',
      'herdr-app status',
      'herdr-app shot /tmp/a.png',
      '```',
      'and read /tmp/a.png, or `hc ls`',
    ].join('\n');
    expect(copyTexts(body)).toEqual([
      { kind: 'span', text: 'x lane push --apply' },
      {
        kind: 'block',
        text: 'herdr-app status\nherdr-app shot /tmp/a.png',
      },
      { kind: 'span', text: 'hc ls' },
    ]);
  });

  test('plain words, a path and an empty span copy nothing', () => {
    expect(copyTexts('read /tmp/a.png and ` ` and a `` pair')).toEqual([]);
  });

  test('a line with a span after its backticks opens no block', () => {
    expect(copyTexts('```a``` is code\nfoo\n```sh\nls\n```')).toEqual([
      { kind: 'span', text: 'a' },
      { kind: 'block', text: 'ls' },
    ]);
  });

  test('a double-backtick span copies whole, its padding space dropped', () => {
    expect(copyTexts('run `` a `b` c `` now')).toEqual([
      { kind: 'span', text: 'a `b` c' },
    ]);
  });

  test('a block indented under a list item copies without its indent', () => {
    expect(copyTexts('- step:\n    ```sh\n    ls\n      -la\n    ```')).toEqual(
      [{ kind: 'block', text: 'ls\n  -la' }],
    );
  });

  test('a block written with crlf copies with no carriage return', () => {
    expect(copyTexts('```\r\nls\r\npwd\r\n```\r\n')).toEqual([
      { kind: 'block', text: 'ls\npwd' },
    ]);
  });

  test('a span inside a block is the block’s, never its own', () => {
    expect(copyTexts('```\necho `date`\n```')).toEqual([
      { kind: 'block', text: 'echo `date`' },
    ]);
  });
});

test('the pick leads with one ➡️', () => {
  expect(askPick('both work')).toBe('➡️ both work');
  expect(askPick('➡️ both work')).toBe('➡️ both work');
});
