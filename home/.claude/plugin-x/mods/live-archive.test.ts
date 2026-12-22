import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

import { watchLive } from './live-archive.ts';

const made: string[] = [];
afterEach(() => {
    for (const dir of made.splice(0))
        rmSync(dir, { force: true, recursive: true });
});
// a home whose child 7 started as `born`, each named conversation with a transcript
const world = (now: string | undefined, transcripts: string[]) => {
    const home = mkdtempSync(join(tmpdir(), 'live-archive-'));
    made.push(home);
    const project = join(home, '.claude/projects/-frame');
    mkdirSync(project, { recursive: true });
    mkdirSync(join(home, '.claude/sessions'));
    if (now !== undefined)
        writeFileSync(join(home, '.claude/sessions/7.json'), now);
    for (const id of transcripts)
        writeFileSync(join(project, `${id}.jsonl`), '');
    return {
        live: watchLive(7, 'born', home),
        marked: () =>
            ['born', 'cleared', 'other'].filter((id) =>
                existsSync(join(project, id, 'archived.json')),
            ),
        sessionFile: join(home, '.claude/sessions/7.json'),
    };
};

const file = (sessionId: string) => JSON.stringify({ pid: 7, sessionId });
it.each([
    ['its own conversation', file('born'), ['born', 'other'], ['born']],
    [
        'both sides of a /clear',
        file('cleared'),
        ['born', 'cleared', 'other'],
        ['born', 'cleared'],
    ],
    ['a child that already left', undefined, ['born', 'other'], ['born']],
    ['a session file half written', '{"sess', ['born'], ['born']],
    ['a child that never spoke', file('born'), [], []],
])(
    'a live session that ends is archived: %s',
    (_, now, transcripts, marked) => {
        const w = world(now, transcripts);
        w.live.archive();
        expect(w.marked()).toEqual(marked);
    },
);

it('a child that left by itself after a /clear is archived under both', () => {
    const w = world(file('cleared'), ['born', 'cleared', 'other']);
    w.live.note();
    rmSync(w.sessionFile);
    w.live.archive();
    expect(w.marked()).toEqual(['born', 'cleared']);
});
