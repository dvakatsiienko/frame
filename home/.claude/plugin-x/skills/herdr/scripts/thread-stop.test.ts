import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { markArchived, pickThreads } from './thread-stop.ts';

const clio = { name: '🦉 clio', pid: 1, sessionId: 'a' };
const codie = { name: '⚡ 🔧 herdr', pid: 2, sessionId: 'b' };
const twin = { name: '⚡ 🔧 herdr', pid: 3, sessionId: 'c' };

test('a name and a pid each find their thread, the same one once', () => {
    expect(pickThreads(['⚡ 🔧 herdr', '2'], [clio, codie], 'a')).toEqual({
        isOk: true,
        threads: [codie],
    });
});

test.each([
    ['an unknown name', ['tilde'], [clio, codie], 'no live thread'],
    ['a shared name', ['⚡ 🔧 herdr'], [codie, twin], 'pass a pid: 2, 3'],
    ['the caller itself', ['🦉 clio'], [clio, codie], 'running this'],
    ['one bad of two', ['2', 'tilde'], [clio, codie], 'no live thread'],
])('%s stops nothing', (_, asked, sessions, reason) => {
    expect(pickThreads(asked, sessions, 'a')).toEqual({
        isOk: false,
        reason: expect.stringContaining(reason),
    });
});

test('the archive mark lands beside the transcript, and nowhere without one', () => {
    const projects = mkdtempSync(join(tmpdir(), 'thread-stop-'));
    mkdirSync(join(projects, '-frame'));
    writeFileSync(join(projects, '-frame/b.jsonl'), '');
    expect(markArchived('b', projects)).toBe(true);
    const mark = readFileSync(join(projects, '-frame/b/archived.json'), 'utf8');
    expect(JSON.parse(mark)).toMatchObject({ archived: true, by: 'sdk' });
    expect(markArchived('c', projects)).toBe(false);
});
