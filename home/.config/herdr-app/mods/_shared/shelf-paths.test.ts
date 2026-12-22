/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const MODS = fileURLToPath(new URL('..', import.meta.url));

test('a shared file’s path is spelled in shelf-paths.js alone', () => {
    const spelled = readdirSync(MODS, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name.endsWith('.js'))
        .filter((f) => f.name !== 'shelf-paths.js')
        .map((f) => `${f.parentPath}/${f.name}`)
        .filter((path) =>
            readFileSync(path, 'utf8')
                .split('\n')
                .filter((line) => !/^\s*(?:\/\/|\/?\*)/.test(line))
                .some((line) => /\.claude\/(?:shelf|sessions)/.test(line)),
        );
    expect(spelled).toEqual([]);
});
