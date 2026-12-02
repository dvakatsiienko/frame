import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

// orbit publishes each thread's facts under one key; its readers drift apart the day one spells the key itself (FRM-709)
const mods = new URL('../', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, mods), 'utf8');

describe.each([
    ['orbit, the writer', 'x-herdr-orbit/main.js'],
    ['antenna', 'x-herdr-antenna/main.js'],
    ['tab-pills', 'x-herdr-tab-pills/main.js'],
    ["the chat's band", 'x-herdr-chat/band-view.js'],
])('%s', (_who, path) => {
    test('takes the threads key from thread-facts', () => {
        expect(source(path)).toMatch(
            /import \{[^}]*\bTHREADS_KEY\b[^}]*\} from '\.\/thread-facts\.js'/,
        );
    });

    test('reads the threads through that key', () => {
        expect(source(path)).toMatch(/\bshared\(\s*THREADS_KEY\b/);
    });

    // any quote, a template's tail included («${mod}.threads»)
    test('spells no threads key of its own', () => {
        expect(source(path)).not.toMatch(/\.threads['"`]/);
    });
});

// a test may read two mods at once; herdr runs only the mods' own .js, each folder alone (ADR 0001)
test('no mod imports a file from a sibling mod', () => {
    const files = readdirSync(mods, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name.endsWith('.js'))
        .map((f) => `${f.parentPath}/${f.name}`);
    const reaching = files.filter((path) =>
        /from '\.\.\/x-herdr-[\w-]+\//.test(readFileSync(path, 'utf8')),
    );
    expect(reaching).toEqual([]);
});
