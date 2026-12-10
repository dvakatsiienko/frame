import { expect, test } from 'vitest';

import { spanPlace } from './span-files.js';

const at = (span: string, cwd: string | null = '/repo/app') =>
    spanPlace(span, '/Users/me', cwd)?.path ?? null;

test.each([
    ['~/notes/a.md', '/Users/me/notes/a.md'],
    ['/a/My File.md', '/a/My File.md'],
    ['/a/b.ts:12:3', '/a/b.ts'],
    ['/a/b.ts:12-40', '/a/b.ts'],
    ['./b.ts', '/repo/app/b.ts'],
    ['../b.ts', '/repo/b.ts'],
    ['/a/x/../b.ts', '/a/b.ts'],
    ['/a/My\\ File.md', '/a/My File.md'],
    ['.zshrc', '/repo/app/.zshrc'],
])('%s may be a file', (span, path) => {
    expect(at(span)).toBe(path);
});

test.each([
    '/',
    '~/',
    '.',
    '..',
    '../..',
    'x',
    '*.md',
    'src/**/a.ts',
    'a b.md',
])('%s is none', (span) => {
    expect(at(span)).toBeNull();
});

test('with no thread folder known only a whole path counts', () => {
    expect([at('b.ts', null), at('/a/b.ts', null)]).toEqual([null, '/a/b.ts']);
});
