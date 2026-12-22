import { describe, expect, test } from 'vitest';

import { blockSource, drawnBlocks } from './drawn.js';
import { fileLinks } from './file-links.js';
import { readOf } from './find.js';
import { fenceOpened, isFenceClosed } from './markdown-rules.js';
import { linkNotes } from './note-links.js';
import { pathsNamed } from './path-links.js';
import { paragraphText } from './triple-copy.js';

const reply = (text: string) => ({ kind: 'reply', text }) as never;

test.each([
    ['```', '```', ''],
    ['```ts', '```', 'ts'],
    ['```ts title=app.ts', '```', 'ts'],
    ['``` c++', '```', 'c++'],
    ['````md', '````', 'md'],
    ['~~~ sh', '~~~', 'sh'],
    ['  ```js', '```', 'js'],
    ['~~~a `b`', '~~~', 'a'],
    ['- ```js', '```', 'js'],
    ['  2. ~~~', '~~~', ''],
    ['* - ```', '```', ''],
])('«%s» opens a fence', (line, marks, lang) => {
    expect(fenceOpened(line)).toEqual({ lang, marks });
});

test.each([
    ['``'],
    ['~~'],
    ['- a ```'],
    ['-```'],
    ['```a``` is code'],
    ['a ```'],
    [''],
])('«%s» opens none', (line) => {
    expect(fenceOpened(line)).toBeNull();
});

test.each([
    ['```', '```', true],
    ['  ```  ', '```', true],
    ['`````', '```', true],
    ['```', '````', false],
    ['```js', '```', false],
    ['~~~', '```', false],
    ['```~', '```', false],
    ['', '```', false],
])('«%s» against «%s» closes: %s', (line, marks, is) => {
    expect(isFenceClosed(line, marks)).toBe(is);
});

// each text by every reader: the code of it is never prose to one and code to another
describe('every reader agrees what is code', () => {
    const PATH = '/tmp/a.md';
    test.each([
        ['words after the language', '```ts title=app.ts', '```'],
        ['a longer fence with a fence in it', '````md\n```sh\nls\n```', '````'],
        ['tildes with a backtick fence in them', '~~~\n```', '~~~'],
        ['an opening line inside it', '```\n```js', '```'],
        ['an indented fence', '  ```', '  ```'],
        ['an opener on a list marker’s line', '- ```js', '  ```'],
        ['a shorter closing line inside it', '````\n```', '````'],
    ])('%s', (_what, open, close) => {
        const text = `before\n\n${open}\n${PATH}\n${close}\n\nafter`;
        const drawn = drawnBlocks(reply(text));
        expect(drawn).toHaveLength(3);
        expect([drawn[0], drawn[2]]).toEqual(['before', 'after']);
        const code = drawn[1] ?? '';
        expect(pathsNamed(text)).toEqual([]);
        expect(fileLinks(text, '/h')).toEqual([]);
        expect(paragraphText(code)).toBeNull();
        const start = code.indexOf(PATH);
        expect(
            linkNotes(code, [{ end: start + 4, id: 'n', start }]).source,
        ).toBe(code);
        // find reads the code as written, and never the fence’s own lines
        const read = readOf(code).map((line) => line.text);
        expect(read.at(-1)).toBe(PATH);
        expect(read).toEqual(code.split('\n').slice(1, -1));
    });
});

test('a quoted fence, and one still being written, name no file; a path after a closed one does', () => {
    const files = (text: string) => fileLinks(text, '/h').map((f) => f.path);
    expect([
        files('> ```\n> /tmp/a.md\n> ```'),
        files('```\n/tmp/a.md'),
        files('- ```\n  /tmp/a.md\n  ```\n- /tmp/b.md'),
    ]).toEqual([[], [], ['/tmp/b.md']]);
});

test('a block that holds a fence goes back into a longer one', () => {
    const text = 'a\n```\nb\n```';
    expect(
        blockSource({ isClosed: true, kind: 'code', lang: 'md', text }),
    ).toBe(`\`\`\`\`md\n${text}\n\`\`\`\``);
});
