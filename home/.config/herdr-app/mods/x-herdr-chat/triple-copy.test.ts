import { expect, test } from 'vitest';

import { paragraphText } from './triple-copy.js';
import { typedMarkdown } from './typed.js';

test.each([
  [
    'prose without its marks',
    '**Bold** and `code` and [a link](https://x.dev)',
    'Bold and code and a link',
  ],
  [
    'a paragraph wrapped over two lines',
    'one line\nand the next',
    'one line and the next',
  ],
  [ 'a heading underlined', 'Title\n===', 'Title' ],
  [ 'a heading underlined by dashes', 'words\n---', 'words' ],
  [ 'a rule alone', '---', null ],
  [ 'a tilde fence', '~~~\ncode\n~~~', null ],
  [ 'two paragraphs', 'one\n\ntwo', null ],
  [ 'a list', '- first\n- second', null ],
  [ 'a quote', '> said', 'said' ],
  [ 'a quote over two lines', '> said\n> and done', 'said and done' ],
  [ 'a quote of two paragraphs', '> one\n>\n> two', null ],
  [ 'a quote that holds a list', '> - one\n> - two', null ],
  [ 'a heading', '## Title', 'Title' ],
  [ 'a heading with words right under it', '## Title\nunder it', null ],
  [ 'a numbered heading', '## 1. Set **up**', '1. Set up' ],
  [ 'a heading with words under it, CRLF', '## Title\r\nunder it', null ],
  [ 'a table with no outer pipes', 'a | b\n--- | ---\n1 | 2', null ],
  [ 'a heading closed by its marks', '## Title ##', 'Title' ],
  [ 'an item with a nested list', '- one\n  - two', null ],
  [ 'a table', '| a | b |\n|---|---|', null ],
  [ 'code', '```ts\nconst a = 1;\n```', null ],
])('a triple click on %s reads %j', (_what, source, words) => {
  expect(paragraphText(source)).toBe(words);
});

test.each([
  [
    'marks he typed',
    'fix foo.ts (now) - *really*',
    'fix foo.ts (now) - *really*',
  ],
  [
    'code words',
    'run `git status` now, then `a` or ``b``',
    'run `git status` now, then `a` or ``b``',
  ],
  [ 'his line breaks', 'first line\nsecond line', 'first line\nsecond line' ],
  [ 'an address', 'see https://a-b.app/x_y.', 'see https://a-b.app/x_y.' ],
])('his own message with %s reads as he typed it', (_what, typed, words) => {
  expect(paragraphText(typedMarkdown(typed))).toBe(words);
});

test.each([
  [
    'code spans as written',
    'use `__init__.py` and `**kwargs`',
    'use __init__.py and **kwargs',
  ],
  [ 'a two-space line break', 'a  \nb', 'a\nb' ],
  [ 'digits of its own', 'the 160k site', 'the 160k site' ],
  [ 'entities', 'a &amp; b &lt;c&gt; &quot;d&quot;', 'a & b <c> "d"' ],
  [ 'an autolink', 'see <https://x.dev/a_b> now', 'see https://x.dev/a_b now' ],
  [ 'an entity in a code span', 'run `a &amp; b`', 'run a &amp; b' ],
])('a triple click on %s reads as drawn', (_what, source, words) => {
  expect(paragraphText(source)).toBe(words);
});
